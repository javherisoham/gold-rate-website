"""Khazana Jewellery: 24K, 22K, 18K gold and silver, from the homepage.

The page shows no update time, so the rate is dated to the day we read it.
"""

from bs4 import BeautifulSoup

from ..models import Rate
from ._text import day_in_force, metal_and_purity, need, number

URL = "https://www.khazanajewellery.com/"


def parse(html, now):
    at = html.find('<ul class="metal-list-group">')
    need(at >= 0, "the Khazana rates box")
    box = BeautifulSoup(html[at : html.find("</ul>", at)], "html.parser")
    return [
        Rate(day_in_force(now), "all", *metal_and_purity(li.select_one(".metal").get_text()),
             number(li.select_one(".rate").get_text()))
        for li in box.select("li")[1:]  # the first row is the heading
    ]


def collect(client, now):
    return parse(client.get(URL).text, now)
