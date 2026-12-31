"""Kalyan Jewellers: gold in four karats, today and yesterday.

There is a page per city, but on 29 Dec 2026 the eight largest showed the same rates,
so we read the India page and store city "all".
"""

import re
from datetime import datetime, timedelta

from bs4 import BeautifulSoup

from ..models import Rate
from ._text import day_in_force, need, number

URL = "https://store.kalyanjewellers.net/gold-rate/india/en"


def parse(html, now):
    page = BeautifulSoup(html, "html.parser")
    title = need(page.find("h2", string=re.compile("Gold Rate in India for 24K")), "the rate table")
    d = need(re.search(r"(\d+)\w\w (\w+ \d{4})$", title.get_text(strip=True)), "the date")
    today = datetime.strptime(f"{d[1]} {d[2]}", "%d %B %Y").date()
    # Overnight the page takes the new date while still showing the old rates.
    today = min(today, day_in_force(now))
    rates = []
    for row in title.find_next("table").select("tbody tr"):
        karat, now, before = (c.get_text() for c in row("td"))
        purity = karat.strip().upper()
        # This table is per 10 g.
        rates.append(Rate(today, "all", "gold", purity, number(now) / 10))
        rates.append(
            Rate(today - timedelta(days=1), "all", "gold", purity, number(before) / 10, origin="history")
        )
    return rates


def collect(client, now):
    return parse(client.get(URL).text, now)
