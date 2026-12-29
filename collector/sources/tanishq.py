"""Tanishq: 22K gold, typed in from its rate page.

Tanishq's site turns away automated visits, so this is not in the scheduled run. Claude
reads https://www.tanishq.co.in/gold-rate.html once a day and starts the "Collect rates"
workflow with the figures, such as "2026-12-29=11705 2026-12-28=11595". The page always
lists the last 30 days, so a missed day fills itself in next time.
"""

import re
from datetime import date, timedelta

from ..models import Rate, SourceError


def parse(text, now):
    pairs = text.replace(",", " ").split()
    prices = {}
    for pair in pairs:
        m = re.fullmatch(r"(\d{4}-\d\d-\d\d)=(\d{4,5})", pair)
        if not m:
            raise SourceError(f"cannot read {pair[:40]!r}, expected 2026-12-29=11705")
        prices[date.fromisoformat(m[1])] = float(m[2])
    days = sorted(prices)
    if len(days) < 5:
        raise SourceError("give at least five days, so they can be checked against saved ones")
    if days[-1] > now.date() or days[-1] < now.date() - timedelta(days=3):
        raise SourceError(f"the newest day is {days[-1]}, which is not recent")
    for a, b in zip(days, days[1:]):
        if abs(prices[b] / prices[a] - 1) > 0.12:
            raise SourceError(f"the change from {a} to {b} looks like a typing error")
    return [
        Rate(d, "all", "gold", "22K", prices[d], origin="live" if d == days[-1] else "history")
        for d in days
    ]


def check_against_saved(rates, store):
    """Most overlapping days must match what we saved, or the page was misread."""
    if not store.rows:
        return
    last_saved = max(rate.rate_date for rate, _ in store.rows)
    overlap = [r for r in rates if r.origin == "history" and r.rate_date <= last_saved]
    wrong = []
    for r in overlap:
        saved = store.latest(r.key, on_or_before=r.rate_date)
        if saved and saved.inr_per_gram != r.inr_per_gram:
            wrong.append(str(r.rate_date))
    # A day can differ honestly if the rate moved after we read it, so allow a couple.
    if len(wrong) > 2:
        raise SourceError(f"figures differ from saved ones on {', '.join(wrong)}")
