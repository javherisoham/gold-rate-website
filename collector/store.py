"""One CSV per source, with a row only when a rate changed."""

import csv
from dataclasses import astuple, fields
from datetime import date
from pathlib import Path

from .models import Rate

COLUMNS = [f.name for f in fields(Rate)] + ["collected_at"]


class Store:
    def __init__(self, path):
        self.path = Path(path)
        self.rows = []  # (Rate, collected_at)
        self._by_key = {}
        if self.path.exists():
            with self.path.open(newline="", encoding="utf-8") as f:
                for row in csv.DictReader(f):
                    collected_at = row.pop("collected_at")
                    row["rate_date"] = date.fromisoformat(row["rate_date"])
                    row["inr_per_gram"] = float(row["inr_per_gram"])
                    self._insert(Rate(**row), collected_at)

    def _insert(self, rate, collected_at):
        self.rows.append((rate, collected_at))
        self._by_key.setdefault(rate.key, []).append((rate.rate_date, collected_at, rate))
        self._by_key[rate.key].sort(key=lambda x: x[:2])

    def latest(self, key, on_or_before=None):
        """The rate in force for a key, optionally as of a past day."""
        for day, _, rate in reversed(self._by_key.get(key, [])):
            if on_or_before is None or day <= on_or_before:
                return rate
        return None

    def add(self, rates, collected_at):
        """Add rates that differ from the one already in force. Returns how many."""
        added = 0
        for r in sorted(rates, key=lambda r: (r.rate_date, r.origin == "history")):
            last = self.latest(r.key, on_or_before=r.rate_date)
            if last and last.inr_per_gram == r.inr_per_gram:
                continue
            # A past-rates table only fills gaps; it never rewrites what we saw that day.
            if r.origin == "history" and last and last.rate_date == r.rate_date:
                continue
            self._insert(r, collected_at)
            added += 1
        return added

    def save(self):
        self.path.parent.mkdir(parents=True, exist_ok=True)
        ordered = sorted(self.rows, key=lambda x: (x[0].rate_date, x[1], x[0].key))
        with self.path.open("w", newline="", encoding="utf-8") as f:
            out = csv.writer(f, lineterminator="\n")
            out.writerow(COLUMNS)
            for rate, collected_at in ordered:
                values = list(astuple(rate))
                values[0] = rate.rate_date.isoformat()
                values[4] = f"{rate.inr_per_gram:.4f}".rstrip("0").rstrip(".")
                out.writerow(values + [collected_at])
