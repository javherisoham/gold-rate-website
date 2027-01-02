"""GRT Jewellers: gold in five karats, platinum and silver, from the homepage data.

The page shows no update time, so the rate is dated to the day we read it.
"""

import json

from ..models import Rate, SourceError
from ._text import day_in_force, metal_and_purity

URL = "https://www.grtjewels.com/"


def parse(html, now):
    text = html.replace('\\"', '"')
    at = text.find('"gold_rate":[')
    if at < 0:
        raise SourceError("the rates are missing from the GRT page")
    items = json.JSONDecoder().raw_decode(text, at + len('"gold_rate":'))[0]
    return [
        Rate(day_in_force(now), "all", *metal_and_purity(f"{i['type']} {i['purity'] or ''}"), float(i["amount"]))
        for i in items
        if i["weight"] == 1 and i["unit"] == "G"
    ]


def collect(client, now):
    return parse(client.get(URL).text, now)
