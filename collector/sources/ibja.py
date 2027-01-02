"""IBJA: the national benchmark for gold, silver and platinum, before GST.

IBJA quotes gold and platinum per 10 g and silver per kg, in a morning (AM) and an
evening (PM) session, on working days. The page holds the current session, tables of
the last few days, and about four months of PM rates behind its chart.
"""

import json
import re
from datetime import datetime

from bs4 import BeautifulSoup

from ..models import Rate, SourceError

URL = "https://ibjarates.com/"
GRAMS = {"gold": 10, "platinum": 10, "silver": 1000}


def _day(text):
    return datetime.strptime(text.strip(), "%d/%m/%Y").date()


def _rate(day, metal, purity, quoted, session, origin):
    return Rate(day, "all", metal, purity, round(quoted / GRAMS[metal], 4), session, origin=origin)


def _current(page):
    found = {}
    for span in page.select("span[id^=lbl]"):
        m = re.fullmatch(r"lbl(Gold|Silver|Platinum)(\d+)_(AM|PM)", span["id"])
        value = re.sub(r"[^\d.]", "", span.get_text())
        if m and value and float(value):
            found[m[1].lower(), m[2], m[3].lower()] = float(value)
    return found


def _past_tables(page):
    found = {}
    for session in ("am", "pm"):
        table = page.select_one(f"#tab-{session} table")
        if not table:
            raise SourceError(f"the past {session.upper()} table is missing from the IBJA page")
        rows = [[c.get_text(strip=True) for c in tr(["th", "td"])] for tr in table("tr")]
        header = rows[0][-7:]
        for row in rows[1:]:
            for name, value in zip(header, row[-7:]):
                metal, _, purity = name.rpartition(" ")
                if value and float(value):
                    found[_day(row[0]), (metal or "gold").lower(), purity, session] = float(value)
    return found


def _chart(page):
    found = {}
    for box, series in (
        ("HdnGold", {"purity999": ("gold", "999"), "purity916": ("gold", "916")}),
        ("HdnSilver", {"silverRate": ("silver", "999")}),
    ):
        data = json.loads(page.find(id=box)["value"])
        for name, (metal, purity) in series.items():
            for label, value in zip(data["labels"], data[name]):
                if value:
                    found[_day(label), metal, purity, "pm"] = float(value)
    return found


def _current_day(current, past, chart, now):
    """The current table carries no date, so work it out, or return None if unsure."""
    newest_past = max(day for day, *_ in past)
    newest_chart = max(day for day, *_ in chart)
    pm = current.get(("gold", "999", "pm"))
    if pm and pm == chart.get((newest_chart, "gold", "999", "pm")):
        return newest_chart
    if pm:
        return None
    am = current.get(("gold", "999", "am"))
    if am == past.get((newest_past, "gold", "999", "am")):
        return newest_past  # nothing published yet today
    return now.date() if now.date() > newest_past else None


def parse(html, now):
    page = BeautifulSoup(html, "html.parser")
    current, past, chart = _current(page), _past_tables(page), _chart(page)
    waiting = page.find(id="TodayRatesTableDataNo")  # shown until the morning rate is out
    if not current and not waiting:
        raise SourceError("the current rates are missing from the IBJA page")
    day = _current_day(current, past, chart, now) if current else None
    rates = []
    if day:
        chart = {k: v for k, v in chart.items() if k[0] != day}
        rates = [_rate(day, m, p, v, s, "live") for (m, p, s), v in current.items()]
    # The tables and the chart overlap; the tables are the fuller record.
    for (d, metal, purity, session), value in {**chart, **past}.items():
        rates.append(_rate(d, metal, purity, value, session, "history"))
    return rates


def collect(client, now):
    return parse(client.get(URL).text, now)
