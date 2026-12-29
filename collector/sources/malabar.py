"""Malabar Gold & Diamonds: one India rate, from the feed behind its live rate page."""

import json
from datetime import date

from ..models import Rate, SourceError

URL = "https://www.malabargoldanddiamonds.com/graphql-magento"
QUERY = (
    "query getMetalRate($filter: MetalRateFilterInput) { getMetalRate(filter: $filter) "
    "{ items { entry_date entry_time purity unit rate country state } } }"
)
# The feed lists many scrap-silver grades; keep the ones people buy.
PURITIES = {
    "gold": {f"{k}k": f"{k}K" for k in (24, 22, 21, 18, 14)},
    "silver": {"999": "999", "925": "925"},
    "platinum": {"999": "999", "950": "950"},
}


def parse(metal, payload):
    try:
        items = payload["data"]["getMetalRate"]["items"]
    except (KeyError, TypeError):
        raise SourceError(f"Malabar's feed has no {metal} rates") from None
    return [
        Rate(
            date.fromisoformat(i["entry_date"]), "all", metal, PURITIES[metal][i["purity"]],
            float(i["rate"]), published_at=f"{i['entry_date']}T{i['entry_time']}+05:30",
        )
        for i in items
        if i["purity"] in PURITIES[metal] and i["unit"] == "G" and i["country"] == "India" and not i["state"]
    ]


def collect(client, now):
    rates = []
    for metal in PURITIES:
        variables = json.dumps({"filter": {"metal_type": metal, "country": "India"}})
        rates += parse(metal, client.get(URL, params={"query": QUERY, "variables": variables}).json())
    return rates
