"""Core context: environmental assessment and activity-time recommendation."""
from dataclasses import dataclass
from datetime import datetime
from enum import StrEnum
from typing import Literal


class CautionLevel(StrEnum):
    GOOD = "good"
    MODERATE = "moderate"
    CAUTION = "caution"
    HIGH = "high_caution"


LEVELS = tuple(CautionLevel)
# Upper band entry thresholds; these are planning bands, not health guarantees.
INDICATORS = {
    "us_aqi": ("index", (51, 101, 151)),
    "apparent_temperature": ("°C", (27, 32, 39)),
    "precipitation_probability": ("%", (20, 50, 80)),
    "uv_index": ("index", (3, 6, 8)),
}


@dataclass(frozen=True)
class GeoPoint:
    lat: float
    lon: float


@dataclass(frozen=True)
class ForecastPeriod:
    start: datetime
    end: datetime


@dataclass(frozen=True)
class IndicatorReading:
    type: str
    value: float | None
    unit: str
    status: Literal["available", "unavailable"]
    source: str | None
    updated_at: datetime | None


@dataclass(frozen=True)
class ForecastSlot(ForecastPeriod):
    indicators: list[IndicatorReading]


@dataclass(frozen=True)
class PeriodAssessment(ForecastSlot):
    assessment_status: Literal["available", "insufficient_data"]
    caution_level: CautionLevel | None


@dataclass(frozen=True)
class Assessment:
    location: GeoPoint
    timezone: str
    generated_at: datetime
    data_status: Literal["available", "partial", "unavailable"]
    periods: list[PeriodAssessment]


@dataclass(frozen=True)
class RecommendedPeriod(ForecastPeriod):
    caution_level: CautionLevel


@dataclass(frozen=True)
class ActivityTimeRecommendation:
    location: GeoPoint
    window: ForecastPeriod
    status: Literal["available", "insufficient_data"]
    recommended_period: RecommendedPeriod | None
    reasons: list[str]
    message: str
    generated_at: datetime


def scores(slot):
    return [sum(reading.value >= threshold for threshold in INDICATORS[reading.type][1])
            for reading in slot.indicators if reading.type in INDICATORS and reading.value is not None]


def assess(location, slots, now):
    periods = []
    for slot in slots:
        grades = scores(slot)
        level = LEVELS[max(grades)] if len(grades) == len(INDICATORS) else None
        periods.append(PeriodAssessment(slot.start, slot.end, slot.indicators,
                                        "available" if level is not None else "insufficient_data", level))
    values = [reading.value for slot in slots for reading in slot.indicators]
    status = ("unavailable" if not any(v is not None for v in values) else
              "available" if all(v is not None for v in values) else "partial")
    return Assessment(location, "UTC", now, status, periods)


def recommend(assessment, period):
    eligible = [p for p in assessment.periods if p.caution_level is not None]
    choice, reasons = None, []
    if len(eligible) >= 2:
        def rank(p):
            grades = scores(p)
            return max(grades), sum(grades), p.start

        best = min(eligible, key=rank)
        choice = RecommendedPeriod(best.start, best.end, best.caution_level)
        reasons = [
            f"Dibandingkan dengan {len(eligible) - 1} periode lain yang datanya lengkap.",
            f"Tingkat tertinggi {best.caution_level.value}; jumlah tingkat indikator {sum(scores(best))}.",
            "Jika hasil setara, periode yang lebih awal dipilih.",
        ]
    return ActivityTimeRecommendation(
        assessment.location, period, "available" if choice else "insufficient_data", choice, reasons,
        "Perbandingan kondisi lingkungan, bukan jaminan keamanan." if choice else
        "Perlu minimal dua periode dengan keempat indikator untuk membandingkan waktu.",
        assessment.generated_at,
    )
