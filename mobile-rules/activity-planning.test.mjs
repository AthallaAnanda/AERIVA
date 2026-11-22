import assert from "node:assert/strict";
import {test} from "node:test";
import {activityScore, bestTime, checklistState, commuteWindow, gearUp, rainOutlook} from "./activity-planning.mjs";

const time = (hour) => `2026-11-22T${String(hour).padStart(2, "0")}:00:00Z`;
const slot = (hour, levels) => ({start: time(hour), end: time(hour + 1), levels,
  indicators: [{type: "relative_humidity", value: 80}]});
const good = {air: 0, heat: 0, uv: 0, rain: 0};
const data = (periods, warnings = []) => ({resolution_minutes: 60, rain_mode: "B",
  warning_status: "available", periods, warnings});
const window = {start: time(6), end: time(9), usual: time(6)};
const options = {now: time(5)};

test("level terburuk membatasi skor dan label, dua data hilang menahan skor", () => {
  const severe = activityScore({...good, air: 3}, "running", ["air"]);
  assert.equal(severe.level, 3);
  assert.equal(severe.score, 34);
  assert.equal(severe.readings[0].weight, 3);
  assert.equal(activityScore({...good, uv: null}, "walking").status, "partial");
  assert.equal(activityScore({...good, uv: null, air: null}, "walking").status, "insufficient_data");
});

test("commute mengutamakan Rain Level, menghindari resolusi palsu dan mengabaikan kandidat parsial", () => {
  const result = commuteWindow(data([slot(6, {...good, rain: 2}), slot(7, {...good, heat: 2}),
    slot(8, {...good, heat: null})]), window, options);
  assert.equal(result.recommended.start, time(7));
  assert.match(result.reasons[0], /hujan.*jam biasa/);
  assert.equal(commuteWindow(data([slot(6, good), slot(7, good)]), window, options).status, "similar");
  assert.equal(commuteWindow(data([slot(6, good), slot(7, {...good, rain: 3})]), window, options).status, "keep_usual");
  assert.equal(commuteWindow(data([slot(6, good), slot(7, good)]), window,
    {now: "2026-11-22T06:15:00Z"}).status, "insufficient_data");
});

test("CAP terpisah dari rain strip tetapi memengaruhi perencanaan hanya pada interval yang beririsan", () => {
  const warnings = [{effective: time(6), expires: time(7)}];
  const forecast = data([slot(6, good), slot(7, good)], warnings);
  assert.equal(rainOutlook(forecast, time(5)).periods[0].level, 0);
  assert.equal(rainOutlook(forecast, time(5)).warnings.length, 1);
  assert.equal(rainOutlook(forecast, time(7)).warnings.length, 0);
  assert.equal(commuteWindow(forecast, window, options).recommended.start, time(7));
});

test("hujan sepanjang rentang memberi alternatif perlengkapan; checklist reset tanpa menghapus preferensi", () => {
  const forecast = data([slot(6, {...good, heat: 2, rain: 3}), slot(7, {...good, heat: 2, rain: 1})]);
  const result = commuteWindow(forecast, window, options);
  assert.equal(result.status, "rain_throughout");
  assert.equal(result.recommended.start, time(7));
  assert.ok(result.gearUp.some((item) => item.id === "rain_protection"));
  const items = gearUp(forecast.periods[1], {sensitivities: ["heat"]});
  assert.equal(items[0].factor, "heat");
  const saved = {date: "2026-11-22", checked: ["water"], hidden: ["rain_protection"]};
  assert.ok(checklistState(items, saved, "2026-11-22").find((item) => item.id === "water").checked);
  const tomorrow = checklistState(items, saved, "2026-11-23");
  assert.ok(tomorrow.every((item) => !item.checked && item.id !== "rain_protection"));
});

test("Best Time memberi alasan dan alternatif saat semua kandidat tetap waspada", () => {
  const forecast = data([slot(6, {air: 2, heat: 2, uv: 2, rain: 2}),
    slot(7, {air: 1, heat: 2, uv: 2, rain: 2})]);
  const result = bestTime(forecast, window, {...options, activity: "running"});
  assert.equal(result.recommended.start, time(7));
  assert.equal(result.alternative.start, time(6));
  assert.match(result.reasons[0], /kualitas udara/);
});
