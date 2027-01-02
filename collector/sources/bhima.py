"""Bhima (bhimagold.com): online rates for gold and silver.

The page shows no update time, so the rate is dated to the day we read it.
"""

from bs4 import BeautifulSoup

from ..models import Rate
from ._text import day_in_force, metal_and_purity, need, number

URL = "https://www.bhimagold.com/gold-rates"


def parse(html, now):
    page = BeautifulSoup(html, "html.parser")
    titles = [h for h in page("h3") if h.get_text(strip=True).startswith("Online ")]
    rates = []
    for h in need(titles, "the online rates"):
        unit, price = h.find_next_siblings("p")[:2]
        need(unit.get_text(strip=True) == "per gram", "the per gram label")
        rates.append(Rate(day_in_force(now), "all", *metal_and_purity(h.get_text()), number(price.get_text())))
    return rates


def collect(client, now):
    return parse(client.get(URL).text, now)
