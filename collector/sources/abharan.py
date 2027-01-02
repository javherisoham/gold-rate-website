"""Abharan Jewellers (coastal Karnataka and Goa): gold in four karats and silver.

This is the feed behind abharan.com/gold-rate-today. It has no update time, so the
rate is dated to the day we read it.
"""

import re

from ..models import Rate
from ._text import day_in_force, need

URL = "https://services.abharan.com/api/v1/website/dailyrate"


def parse(payload, now):
    rates = []
    for name, price in need(payload.get("data"), "Abharan's rate list").items():
        gold = re.fullmatch(r"gold(\d+)", name)
        if gold:
            rates.append(Rate(day_in_force(now), "all", "gold", f"{gold[1]}K", float(price)))
        elif name == "silver":
            rates.append(Rate(day_in_force(now), "all", "silver", "unstated", float(price)))
    return rates


def collect(client, now):
    return parse(client.get(URL).json(), now)
