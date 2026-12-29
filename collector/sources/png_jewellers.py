"""PNG Jewellers: gold in five karats, platinum and silver, from the homepage.

The site says these apply to online purchases only. It does not state the purity
of its platinum or silver, so neither do we.
"""

import re
from datetime import datetime

from bs4 import BeautifulSoup

from ..models import IST, Rate, SourceError

URL = "https://www.pngjewellers.com/"


def parse(html):
    # The page is over 2 MB, so cut out the rates box before parsing it.
    start = html.find('<ul class="mobile-metal-rates">')
    if start < 0:
        raise SourceError("the rates box is missing from the PNG Jewellers page")
    box = BeautifulSoup(html[start : start + 5000], "html.parser")
    stamp = box.select_one(".mobile-updated-time span")
    if not stamp:
        raise SourceError("the update time is missing from the PNG Jewellers page")
    updated = datetime.strptime(stamp.get_text(strip=True), "%A, %B %d, %Y at %I:%M %p")
    updated = updated.replace(tzinfo=IST)
    rates = []
    for item in box.select("ul.mobile-metal-rates li"):
        price = item.select_one(".price")
        value = re.sub(r"[^\d.]", "", price.get_text()) if price else ""
        if not value:
            continue
        price.extract()
        label = item.get_text(strip=True)
        karat = re.fullmatch(r"(\d+)K Gold", label)
        if karat:
            metal, purity = "gold", f"{karat[1]}K"
        elif label in ("Platinum", "Silver"):
            metal, purity = label.lower(), "unstated"
        else:
            raise SourceError(f"unknown item {label!r} in the PNG Jewellers rates box")
        rates.append(
            Rate(updated.date(), "all", metal, purity, float(value), published_at=updated.isoformat())
        )
    return rates


def collect(client, now):
    return parse(client.get(URL).text)
