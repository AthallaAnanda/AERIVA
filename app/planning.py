"""Published input for the device's Activity Planning context, independent of partner assessment."""
from dataclasses import dataclass
from datetime import datetime
from typing import Literal

from .environment import ForecastSlot, GeoPoint, INDICATORS

RAIN_THRESHOLDS_MM_PER_HOUR = (1, 5, 10)  # SE.3/DM/XII/2024; 10+ combined in level 3
LEVEL_INPUTS = {"air": "us_aqi", "heat": "apparent_temperature", "uv": "uv_index", "rain": "rain_amount"}


@dataclass(frozen=True)
class OfficialWarning:
    id: str
    event: str
    headline: str
    description: str
    issued_at: datetime
    effective: datetime
    expires: datetime
    source_url: str
    source: Literal["BMKG"] = "BMKG"


@dataclass(frozen=True)
class PlanningSlot(ForecastSlot):
    levels: dict[str, int | None]


@dataclass(frozen=True)
class PlanningData:
    location: GeoPoint
    generated_at: datetime
    timezone: Literal["UTC"]
    rain_mode: Literal["B"] | None
    resolution_minutes: Literal[60]
    warning_status: Literal["available", "unavailable"]
    warnings: list[OfficialWarning]
    periods: list[PlanningSlot]


def to_planning_slot(slot):
    values = {reading.type: reading.value for reading in slot.indicators}
    levels = {}
    for name, indicator in LEVEL_INPUTS.items():
        value = values.get(indicator)
        thresholds = RAIN_THRESHOLDS_MM_PER_HOUR if name == "rain" else INDICATORS[indicator][1]
        levels[name] = None if value is None else sum(value >= cutoff for cutoff in thresholds)
    return PlanningSlot(slot.start, slot.end, slot.indicators, levels)
