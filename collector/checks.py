"""Refuse prices that are probably a misread page rather than a real rate."""

from datetime import timedelta

from .models import METALS, SourceError

# Deliberately wide, in rupees per gram: these catch wrong units, not market moves.
LIMITS = {"gold": (2000, 60000), "silver": (30, 3000), "platinum": (1000, 60000)}
MAX_JUMP = 0.20
JUMP_WINDOW = timedelta(days=7)


def check(rates, store, today):
    if not rates:
        raise SourceError("no rates found on the page")
    for r in rates:
        if r.metal not in METALS:
            raise SourceError(f"unknown metal {r.metal!r}")
        low, high = LIMITS[r.metal]
        if not low <= r.inr_per_gram <= high:
            raise SourceError(f"{r.metal} {r.purity} at {r.inr_per_gram}/g is out of range")
        if r.rate_date > today + timedelta(days=1):
            raise SourceError(f"rate date {r.rate_date} is in the future")
        if r.origin == "live":
            last = store.latest(r.key, on_or_before=r.rate_date)
            if last and r.rate_date - last.rate_date <= JUMP_WINDOW:
                jump = abs(r.inr_per_gram / last.inr_per_gram - 1)
                if jump > MAX_JUMP:
                    raise SourceError(
                        f"{r.metal} {r.purity} in {r.city} moved {jump:.0%} "
                        f"since {last.rate_date}, which looks like a misread page"
                    )
    _check_karats(rates)


def _check_karats(rates):
    """More karats must cost more, for the same city, day and session."""
    groups = {}
    for r in rates:
        if r.metal == "gold" and r.purity.endswith("K"):
            groups.setdefault((r.rate_date, r.city, r.session), []).append(r)
    for (day, city, _), group in groups.items():
        ordered = sorted(group, key=lambda r: int(r.purity[:-1]))
        for a, b in zip(ordered, ordered[1:]):
            if a.purity != b.purity and a.inr_per_gram >= b.inr_per_gram:
                raise SourceError(f"{a.purity} is not cheaper than {b.purity} in {city} on {day}")
