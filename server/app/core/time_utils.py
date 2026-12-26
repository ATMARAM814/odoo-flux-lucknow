from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

IST = ZoneInfo("Asia/Kolkata")


def now_ist() -> datetime:
    return datetime.now(IST)


def ensure_ist(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=IST)
    return dt.astimezone(IST)


def parse_iso_ist(value: str) -> datetime:
    if value.endswith("Z"):
        value = value[:-1] + "+00:00"
    dt = datetime.fromisoformat(value)
    return ensure_ist(dt)


def to_iso_ist(dt: datetime) -> str:
    return ensure_ist(dt).isoformat()


def intervals_overlap(start_a: datetime, end_a: datetime, start_b: datetime, end_b: datetime) -> bool:
    """Half-open interval [start, end) overlap rule: existingStart < newEnd AND existingEnd > newStart."""
    sa, ea = ensure_ist(start_a), ensure_ist(end_a)
    sb, eb = ensure_ist(start_b), ensure_ist(end_b)
    return sa < eb and ea > sb


def to_utc_naive(dt: datetime) -> datetime:
    return ensure_ist(dt).astimezone(timezone.utc).replace(tzinfo=None)


def from_utc_naive_to_ist(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    if dt.tzinfo is not None:
        return dt.astimezone(IST)
    return dt.replace(tzinfo=timezone.utc).astimezone(IST)


def format_hhmm(dt: datetime) -> str:
    return ensure_ist(dt).strftime("%H:%M")


def parse_hhmm(date_str: str, hhmm: str) -> datetime:
    hour, minute = [int(x) for x in hhmm.split(":")]
    y, m, d = [int(x) for x in date_str.split("-")]
    return datetime(y, m, d, hour, minute, tzinfo=IST)


def demo_day_date_str(offset_days: int = 0) -> str:
    """Returns next demo morning date (D) + offset_days as YYYY-MM-DD in Asia/Kolkata."""
    base = (now_ist() + timedelta(days=1)).date()
    return (base + timedelta(days=offset_days)).isoformat()
