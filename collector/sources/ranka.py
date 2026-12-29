"""Ranka Jewellers: gold in four karats, platinum and silver, for online purchases."""

import re
from datetime import datetime

from bs4 import BeautifulSoup

from ..models import IST, Rate
from ._text import metal_and_purity, need, number

URL = "https://rankajewellers.com/pages/metal-rates"


def parse(html):
    page = BeautifulSoup(html, "html.parser")
    rows = need(page.select(".metal-rates-popover__row"), "the rates box")
    stamp = need(page.select_one(".metal-rates-popover__updated"), "the update time").get_text(strip=True)
    updated = datetime.strptime(re.sub(r"^Updated on ", "", stamp), "%d %b %Y %I:%M %p").replace(tzinfo=IST)
    found = {}
    for row in rows:
        price = number(row.select_one(".metal-rates-popover__value").get_text())
        found[metal_and_purity(row.select_one(".metal-rates-popover__label").get_text())] = price
    return [
        Rate(updated.date(), "all", metal, purity, price, published_at=updated.isoformat())
        for (metal, purity), price in found.items()
    ]


def collect(client, now):
    return parse(client.get(URL).text)
