"""Each reader against a trimmed copy of the real page saved on 29 Dec 2026."""

import json
from datetime import date, datetime
from pathlib import Path

import pytest

from collector.checks import check
from collector.models import IST, SourceError
from collector.sources import (
    abharan, bhima, grt, ibja, jos_alukkas, kalyan, khazana, malabar, manubhai, png_jewellers,
    ranka, tanishq, thangamayil, world,
)
from collector.store import Store

NOW = datetime(2026, 12, 29, 21, 0, tzinfo=IST)
TODAY = NOW.date()


def page(name):
    return (Path(__file__).parent / "fixtures" / f"{name}.html").read_text()


def prices(rates, day=TODAY, origin="live"):
    return {
        (r.metal, r.purity, r.session): r.inr_per_gram
        for r in rates
        if r.rate_date == day and r.origin == origin
    }


def test_jos_alukkas(tmp_path):
    rates = jos_alukkas.parse(page("jos_alukkas"))
    check(rates, Store(tmp_path / "x.csv"), TODAY)
    assert prices(rates) == {
        ("gold", "24K", ""): 12720, ("gold", "22K", ""): 11655, ("gold", "18K", ""): 9540,
    }
    assert prices(rates, date(2026, 1, 1), "history") == {("gold", "22K", ""): 12380}


def test_png_jewellers(tmp_path):
    rates = png_jewellers.parse(page("png_jewellers"))
    check(rates, Store(tmp_path / "x.csv"), TODAY)
    assert prices(rates) == {
        ("gold", "24K", ""): 12567, ("gold", "22K", ""): 11632, ("gold", "18K", ""): 9836,
        ("gold", "14K", ""): 7523, ("gold", "9K", ""): 4868,
        ("platinum", "unstated", ""): 5960, ("silver", "unstated", ""): 152,
    }
    assert rates[0].published_at == "2026-12-29T10:07:00+05:30"


def test_ibja_units_sessions_and_history(tmp_path):
    rates = ibja.parse(page("ibja"), NOW)
    check(rates, Store(tmp_path / "x.csv"), TODAY)
    live = prices(rates)
    assert len(live) == 14
    assert live["gold", "999", "am"] == 12534.5
    assert live["gold", "999", "pm"] == 12450.5
    assert live["silver", "999", "pm"] == 148.028
    assert live["platinum", "999", "pm"] == 5273.8
    past = prices(rates, date(2026, 12, 28), "history")
    assert past["gold", "999", "am"] == 12472.8
    assert past["gold", "999", "pm"] == 12474.5
    assert prices(rates, date(2026, 8, 31), "history")["gold", "999", "pm"] == 15583.5


def test_ibja_morning_before_the_pm_rate():
    html = page("ibja")
    for value in ("124505", "124006", "114047", "93379", "72835", "148028", "52738"):
        html = html.replace(f">{value}<", "><")
    html = html.replace(',"29/12/2026"', "").replace(",&quot;29/12/2026&quot;", "")
    live = prices(ibja.parse(html, NOW))
    assert live["gold", "999", "am"] == 12534.5
    assert not any(session == "pm" for _, _, session in live)


def test_ibja_before_the_morning_rate_keeps_the_past_days():
    html = page("ibja")
    start, end = html.index("<table"), html.index("</table>")
    html = html[:start] + '<table id="TodayRatesTableDataNo">' + html[end:]
    rates = ibja.parse(html, NOW)
    assert not prices(rates)
    assert prices(rates, date(2026, 12, 28), "history")["gold", "999", "am"] == 12472.8


@pytest.mark.parametrize("parse", [
    jos_alukkas.parse, png_jewellers.parse, ranka.parse,
    *(lambda html, m=m: m.parse(html, NOW) for m in (ibja, kalyan, grt, khazana, thangamayil, bhima)),
])
def test_a_changed_page_is_an_error_not_a_guess(parse):
    with pytest.raises(SourceError):
        parse("<html><body>Just a moment...</body></html>")


GOLD = "gold"


@pytest.mark.parametrize("name, rates, expected", [
    ("kalyan", lambda: kalyan.parse(page("kalyan"), NOW),
     {"24K": 12715, "22K": 11655, "18K": 9536, "14K": 7417}),
    ("grt", lambda: grt.parse(page("grt"), NOW),
     {"24K": 12724, "22K": 11655, "18K": 9543, "14K": 7422, "9K": 4771, "silver": 165, "platinum": 5417}),
    ("khazana", lambda: khazana.parse(page("khazana"), NOW),
     {"24K": 12715, "22K": 11655, "18K": 9536, "silver": 154.5}),
    ("thangamayil", lambda: thangamayil.parse(page("thangamayil"), NOW),
     {"24K": 12715, "22K": 11655, "18K": 9536, "silver": 165, "platinum": 5417}),
    ("bhima", lambda: bhima.parse(page("bhima"), NOW),
     {"24K": 12715, "22K": 11655, "18K": 9135, "silver": 153}),
    ("ranka", lambda: ranka.parse(page("ranka")),
     {"24K": 12980, "22K": 11890, "18K": 9735, "14K": 7593, "silver": 153, "platinum": 5800}),
    ("manubhai", lambda: manubhai.parse("2026-12-29 22K=11538.05 18K=9467.70", NOW), {"22K": 11538.05, "18K": 9467.7}),
    ("abharan", lambda: abharan.parse(
        {"data": {"gold22": 11655, "gold24": 12714, "gold14": 7416, "gold18": 9536, "silver": 154}}, NOW),
     {"24K": 12714, "22K": 11655, "18K": 9536, "14K": 7416, "silver": 154}),
])
def test_brand(name, rates, expected, tmp_path):
    rates = rates()
    check(rates, Store(tmp_path / "x.csv"), TODAY)
    live = prices(rates)
    assert {p if m == GOLD else m: v for (m, p, _), v in live.items()} == expected


def test_past_days():
    kal = prices(kalyan.parse(page("kalyan"), NOW), date(2026, 12, 28), "history")
    assert kal[GOLD, "22K", ""] == 11545
    past = prices(thangamayil.parse(page("thangamayil"), NOW), date(2026, 12, 22), "history")
    assert past[GOLD, "22K", ""] == 11540
    assert past["silver", "unstated", ""] == 160


def test_malabar_keeps_only_everyday_purities():
    feed = json.loads((Path(__file__).parent / "fixtures" / "malabar.json").read_text())
    live = prices([r for metal in feed for r in malabar.parse(metal, feed[metal])])
    assert live[GOLD, "22K", ""] == 11655
    assert live["silver", "925", ""] == 153
    assert live["platinum", "950", ""] == 5735
    assert len(live) == 9


def test_world_price_per_gram():
    rates = world.parse({"date": "2026-12-29", "inr": {"xau": 1 / 311034.768, "xag": 1 / 3110.34768}})
    assert prices(rates) == {(GOLD, "999", ""): 10000, ("silver", "999", ""): 100}


FIGURES = "2026-12-25=11715 2026-12-26=11715 2026-12-27=11715 2026-12-28=11595 2026-12-29=11705"


def test_tanishq_typed_figures(tmp_path):
    store = Store(tmp_path / "x.csv")
    rates = tanishq.parse(FIGURES, NOW)
    store.add(rates, "t1")
    tanishq.check_against_saved(rates, store)
    assert store.latest(rates[0].key).inr_per_gram == 11705
    misread = tanishq.parse(FIGURES.replace("11715", "11751"), NOW)
    with pytest.raises(SourceError, match="differ"):
        tanishq.check_against_saved(misread, store)


@pytest.mark.parametrize("bad", ["2026-12-29=11705", FIGURES.replace("11595", "17595"), "rm -rf"])
def test_tanishq_rejects_bad_figures(bad):
    with pytest.raises(SourceError):
        tanishq.parse(bad, NOW)


@pytest.mark.parametrize("bad", ["22K=11538", "2026-12-01 22K=11538.05 18K=9467.70"])
def test_manubhai_rejects_bad_figures(bad):
    with pytest.raises(SourceError):
        manubhai.parse(bad, NOW)


def test_undated_rates_read_overnight_belong_to_the_day_before():
    night = datetime(2026, 12, 30, 4, 0, tzinfo=IST)
    assert {r.rate_date for r in khazana.parse(page("khazana"), night)} == {TODAY}
    morning = datetime(2026, 12, 29, 4, 0, tzinfo=IST)
    live = [r for r in kalyan.parse(page("kalyan"), morning) if r.origin == "live"]
    assert {r.rate_date for r in live} == {date(2026, 12, 28)}
