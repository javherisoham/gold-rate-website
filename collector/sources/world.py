"""World spot price of pure gold and silver, converted to rupees.

From the public-domain fawazahmed0/currency-api, one snapshot a day since March 2024.
It leaves out Indian import duty and GST, so Indian rates sit above it. Its platinum
figures are erratic (sharp weekend drops, and an odd gap to IBJA), so we leave them out.
"""

from datetime import date

from ..models import Rate
from ._text import need

URL = "https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@{}/v1/currencies/inr.min.json"
TROY_OUNCE = 31.1034768
METALS = {"xau": "gold", "xag": "silver"}


def parse(payload, origin="live"):
    day = date.fromisoformat(payload["date"])
    per_rupee = payload["inr"]
    need(per_rupee.get("xau"), "gold")
    return [
        Rate(day, "all", metal, "999", round(1 / per_rupee[code] / TROY_OUNCE, 2), origin=origin)
        for code, metal in METALS.items()
        if per_rupee.get(code)
    ]


def snapshot(client, day, origin="history"):
    return parse(client.get(URL.format(f"{day.year}.{day.month}.{day.day}")).json(), origin)


def collect(client, now):
    return parse(client.get(URL.format("latest")).json())
