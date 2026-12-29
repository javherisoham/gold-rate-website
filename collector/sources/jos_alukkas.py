"""Jos Alukkas: 24K, 22K and 18K gold.

The site has a page per state and city, but on 29 Dec 2026 all 60 showed the same
rate record and the same history, so we read the India page and store city "all".
Each page also carries 30 days of history for each karat and a year for 22K.
"""

import json
import re
from datetime import date, datetime

from ..models import Rate, SourceError

URL = "https://www.josalukkasonline.com/gold-rate-today/india"
KARATS = ("24K", "22K", "18K")


def _object_after(text, name):
    at = text.find(f'"{name}":{{')
    if at < 0:
        raise SourceError(f"{name} is missing from the Jos Alukkas page")
    return json.JSONDecoder().raw_decode(text, at + len(name) + 3)[0]


def parse(html):
    text = html.replace('\\"', '"')  # the data sits inside a quoted script string
    today = _object_after(text, "initialGoldRateData")
    updated = datetime.fromisoformat(today["LastUpdated"])
    # "Show" is false for figures the site keeps but does not display, so skip those.
    rates = [
        Rate(updated.date(), "all", "gold", k, float(today[f"R{k}T"]), published_at=updated.isoformat())
        for k in KARATS
        if today.get(f"R{k}TShow") and today.get(f"R{k}T")
    ]
    stats = _object_after(text, "initialStats")
    past = {}
    for point in stats.get("Graph22KT", {}).get("Last365Days", []):
        past["22K", point["date"]] = point["rate"]
    for group in stats.get("List", []):
        for name, points in group.items():
            karat = re.sub(r"KT$", "K", name)
            if karat in KARATS:
                for point in points:
                    past[karat, point["Date"]] = point["Price"]
    rates += [
        Rate(date.fromisoformat(day[:10]), "all", "gold", karat, float(price), origin="history")
        for (karat, day), price in past.items()
        if price
    ]
    return rates


def collect(client, now):
    return parse(client.get(URL).text)
