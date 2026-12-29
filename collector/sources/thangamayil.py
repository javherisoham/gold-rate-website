"""Thangamayil: gold, silver and platinum, plus the last ten or so rate changes."""

import re
from datetime import datetime

from ..models import IST, Rate
from ._text import metal_and_purity, need, number

URL = "https://www.thangamayil.com/scheme/index/rateshistory/"
CHARTS = {"goldData": ("gold", "22K"), "silverdata": ("silver", "unstated"), "platinumdata": ("platinum", "unstated")}


def _chart_day(label, now):
    # Labels have no year, such as "22 Dec".
    day = datetime.strptime(f"{label} {now.year}", "%d %b %Y").date()
    return day if day <= now.date() else day.replace(year=now.year - 1)


def parse(html, now):
    stamp = need(re.search(r"Last updated on : (\d+/\d+/\d+ \d+:\d+ [AP]M)", html), "the update time")
    updated = datetime.strptime(stamp[1], "%d/%m/%y %I:%M %p").replace(tzinfo=IST)
    rows = re.findall(r'<span class="left">([^<]+)</span><span><span class="price">([^<]+)</span>', html)
    rates = [
        Rate(updated.date(), "all", *metal_and_purity(label), number(price), published_at=updated.isoformat())
        for label, price in need(rows, "the rates")
    ]
    for name, (metal, purity) in CHARTS.items():
        chart = need(re.search(rf"var {name} = (.*?)\n    \}};", html, re.S), f"the {metal} chart")[1]
        labels = re.findall(r'"([^"]+)"', re.search(r"labels: \[(.*?)\]", chart)[1])
        values = re.findall(r"[\d.]+", re.findall(r"data: \[(.*?)\]", chart)[-1])
        by_day = {_chart_day(l, now): float(v) for l, v in zip(labels, values)}  # last one of a day wins
        rates += [Rate(d, "all", metal, purity, v, origin="history") for d, v in by_day.items() if v]
    return rates


def collect(client, now):
    return parse(client.get(URL).text, now)
