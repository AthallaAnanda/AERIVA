// Pure device-side domain policy. Pass only forecasts and locally selected preferences.
export const POLICY_VERSION = "prd-0.4-pilot";

const factors = ["air", "heat", "uv", "rain"];
const weights = {
  walking: [2, 2, 2, 2],
  running: [3, 3, 2, 2],
  cycling: [3, 3, 2, 3],
  commuting: [2, 2, 1, 3],
  general: [2, 2, 2, 2],
};
const suitability = [100, 70, 40, 10];
const names = {air: "kualitas udara", heat: "panas", uv: "UV", rain: "hujan"};
const validLevel = (value) => Number.isInteger(value) && value >= 0 && value <= 3;
const overlaps = (aStart, aEnd, bStart, bEnd) => aStart < bEnd && bStart < aEnd;

export function planningLevels(period, warnings = []) {
  const levels = {...period.levels};
  const active = warnings.some((warning) => overlaps(
    Date.parse(period.start), Date.parse(period.end), Date.parse(warning.effective), Date.parse(warning.expires),
  ));
  return {...levels, rain: active ? 3 : levels.rain};
}

export function activityScore(levels, activity, sensitivities = []) {
  if (!Object.hasOwn(weights, activity)) throw new RangeError("Aktivitas tidak dikenal.");
  const missing = factors.filter((name) => !validLevel(levels[name]));
  if (missing.length >= 2) return {status: "insufficient_data", missing};
  const readings = factors.flatMap((name, index) => validLevel(levels[name]) ? [{
    name,
    level: levels[name],
    weight: Math.min(3, weights[activity][index] + Number(name !== "rain" && sensitivities.includes(name))),
  }] : []);
  const total = readings.reduce((sum, r) => sum + r.weight, 0);
  const raw = Math.round(readings.reduce((sum, r) => sum + suitability[r.level] * r.weight, 0) / total);
  const minimumLevel = Math.max(0, ...readings.filter((r) => r.level === 3).map((r) => r.weight === 3 ? 3 : 2));
  // Cap the displayed score as well, so a severe factor cannot display an apparent Good score.
  const score = Math.min(raw, [100, 74, 54, 34][minimumLevel]);
  const level = score >= 75 ? 0 : score >= 55 ? 1 : score >= 35 ? 2 : 3;
  const primary = [...readings].sort((a, b) => b.level - a.level || b.weight - a.weight)
    .filter((r) => r.level > 0).slice(0, 2).map((r) => r.name);
  return {status: missing.length ? "partial" : "available", score, raw, level, primary, missing, readings};
}

export function rainOutlook(data, now) {
  const periods = data.periods.filter((period) => Date.parse(period.end) > Date.parse(now)).map((period) => ({
    start: period.start, end: period.end,
    level: period.levels.rain ?? null,
    amount: period.indicators.find((item) => item.type === "rain_amount") ?? null,
    probability: period.indicators.find((item) => item.type === "precipitation_probability") ?? null,
  }));
  return {mode: data.rain_mode, resolutionMinutes: data.resolution_minutes, periods,
    warnings: data.warnings.filter((warning) => Date.parse(warning.expires) > Date.parse(now)),
    warningStatus: data.warning_status};
}

export function gearUp(period, {sensitivities = [], warnings = [], durationMinutes = 0} = {}) {
  const levels = planningLevels(period, warnings);
  const humid = period.indicators.find((r) => r.type === "relative_humidity")?.value;
  const items = [
    ["rain", "rain_protection", "Payung atau jas hujan", "Hujan diperkirakan atau ada peringatan BMKG pada waktu yang dipilih.", levels.rain >= 1],
    ["uv", "sunscreen", "Tabir surya", "Indeks UV meningkat pada waktu yang dipilih.", levels.uv >= 1],
    ["uv", "hat", "Topi atau kacamata hitam", "Indeks UV berada pada tingkat tinggi.", levels.uv >= 2],
    ["heat", "water", "Air minum", "Cuaca terasa panas atau durasi kegiatan relatif panjang.", levels.heat >= 1 || durationMinutes >= 60],
    ["air", "mask", "Pertimbangkan membawa masker", "Kualitas udara perlu diperhatikan pada waktu yang dipilih.", levels.air >= 2],
    ["heat", "light_clothing", "Pakaian ringan atau cepat kering", "Suhu terasa tinggi dan kelembapan tinggi.", levels.heat >= 1 && humid >= 70],
  ];
  return items.filter((item) => item[4]).sort((a, b) => Number(sensitivities.includes(b[0])) - Number(sensitivities.includes(a[0])))
    .map(([factor, id, label, reason]) => ({factor, id, label, reason}));
}

export function checklistState(items, saved, localDate) {
  const hidden = saved?.hidden ?? [];
  const checked = saved?.date === localDate ? saved.checked ?? [] : [];
  return items.filter((item) => !hidden.includes(item.id)).map((item) => ({...item, checked: checked.includes(item.id)}));
}

function comparePlan(data, window, {activity, sensitivities, now, commute, difference}) {
  const start = Math.max(Date.parse(window.start), Date.parse(now));
  const end = Date.parse(window.end);
  const resolution = data.resolution_minutes * 60000;
  const candidates = data.periods.flatMap((period) => {
    const instant = Date.parse(period.start);
    const until = Date.parse(period.end);
    if (!(instant >= start && until <= end && until - instant === resolution)) return [];
    const levels = planningLevels(period, data.warnings);
    const result = activityScore(levels, activity, sensitivities);
    // Partial scores can be displayed, but must not win by omitting an adverse factor.
    return result.status === "available" ? [{period, levels, result, instant, until}] : [];
  });
  if (candidates.length < 2) return {status: "insufficient_data"};
  const byRank = (a, b) => (commute ? a.levels.rain - b.levels.rain : a.result.level - b.result.level)
    || (commute ? a.result.level - b.result.level : 0)
    || b.result.score - a.result.score || a.instant - b.instant;
  const sorted = [...candidates].sort(byRank);
  const [best, alternate] = sorted;
  const usualTime = Date.parse(window.usual);
  const usual = candidates.find((p) => p.instant <= usualTime && p.until > usualTime);
  const baseline = usual ?? sorted.at(-1);
  const gains = factors.filter((name) => baseline.levels[name] > best.levels[name]).map((name) => names[name]);
  const allWet = candidates.every((p) => p.levels.rain >= 1);
  const clearImprovement = best.levels.rain < baseline.levels.rain || best.result.level < baseline.result.level
    || best.result.score - baseline.result.score >= difference;
  const summarize = ({period, result}) => ({start: period.start, end: period.end, score: result.score, level: result.level});
  if (commute && !clearImprovement && !allWet) {
    if (usual === best && candidates.some((candidate) => candidate.levels.rain > best.levels.rain ||
        candidate.result.level > best.result.level || best.result.score - candidate.result.score >= difference)) {
      return {status: "keep_usual", reasons: ["Jam biasa termasuk pilihan yang paling mendukung."]};
    }
    return {status: "similar", reasons: ["Kondisi relatif serupa sepanjang rentang."]};
  }
  const reasons = gains.length ? [`Lebih mendukung untuk ${gains.join(", ")} dibanding ${usual ? "jam biasa" : "periode pembanding"}.`]
    : [commute && allWet && !clearImprovement ? "Hujan diperkirakan sepanjang rentang dan tidak ada selisih yang berarti."
      : "Pilihan relatif terbaik dari periode lengkap dalam rentang yang dipilih."];
  if (best.result.level >= 2) reasons.push("Pilihan ini tetap memiliki tingkat kewaspadaan tinggi atau perlu perhatian.");
  return {
    status: commute && allWet ? "rain_throughout" : "available",
    recommended: summarize(best), alternative: best.result.level >= 2 ? summarize(alternate) : null,
    reasons, gearUp: gearUp(best.period, {sensitivities, warnings: data.warnings}),
  };
}

export function commuteWindow(data, window, {now, sensitivities = [], minimumScoreDifference = 10}) {
  if (!data.rain_mode) return {status: "insufficient_data"};
  return comparePlan(data, window, {activity: "commuting", sensitivities, now, commute: true, difference: minimumScoreDifference});
}

export function bestTime(data, window, {activity, now, sensitivities = []}) {
  return comparePlan(data, window, {activity, sensitivities, now, commute: false, difference: 0});
}
