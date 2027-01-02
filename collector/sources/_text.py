"""Small helpers shared by the readers."""

import re
from datetime import timedelta

from ..models import SourceError


def number(text):
    """The rupee figure in a piece of text, such as "₹11,655.00/gm"."""
    m = re.search(r"\d[\d,]*(?:\.\d+)?", text)
    if not m or not float(m[0].replace(",", "")):
        raise SourceError(f"no price in {text.strip()[:60]!r}")
    return float(m[0].replace(",", ""))


def metal_and_purity(label):
    """Read labels such as "GOLD - 22KT", "Gold 24K", "18K Gold", "Platinum"."""
    karat = re.search(r"(\d+)\s*k", label, re.I)
    if karat:
        return "gold", f"{karat[1]}K"
    for metal in ("silver", "platinum"):
        if metal in label.lower():
            return metal, "unstated"
    raise SourceError(f"unknown metal {label.strip()[:60]!r}")


def need(found, what):
    if not found:
        raise SourceError(f"{what} is missing from the page")
    return found


def day_in_force(now):
    """The day an undated rate belongs to. Brands post new rates after 9 AM or so."""
    return now.date() - timedelta(days=1) if now.hour < 9 else now.date()
