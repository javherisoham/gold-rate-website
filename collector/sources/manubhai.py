"""Manubhai Jewellers, Mumbai: 22K and 18K gold, typed in from its rate page.

The site shows GitHub's servers a bot check, so this is not in the scheduled run. Claude
reads https://manubhai.in/gold-rate/ once a day and starts the "Collect rates" workflow
with the figures, such as "2026-12-29 22K=11538.05 18K=9467.70".
"""

import re
from datetime import date, timedelta

from ..models import Rate, SourceError


def parse(text, now):
    m = re.fullmatch(r"(\d{4}-\d\d-\d\d) 22K=(\d{4,5}(?:\.\d+)?) 18K=(\d{4,5}(?:\.\d+)?)", text.strip())
    if not m:
        raise SourceError("expected figures such as 2026-12-29 22K=11538.05 18K=9467.70")
    day = date.fromisoformat(m[1])
    if not now.date() - timedelta(days=3) <= day <= now.date():
        raise SourceError(f"{day} is not recent")
    return [Rate(day, "Mumbai", "gold", k, float(p)) for k, p in (("22K", m[2]), ("18K", m[3]))]
