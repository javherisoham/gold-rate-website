"""Each reader against a trimmed copy of the real page saved on 29 Dec 2026."""

from datetime import date, datetime
from pathlib import Path

import pytest

from collector.checks import check
from collector.models import IST, SourceError
from collector.sources import ibja, jos_alukkas, png_jewellers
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


@pytest.mark.parametrize("parse", [
    jos_alukkas.parse, png_jewellers.parse, lambda html: ibja.parse(html, NOW),
])
def test_a_changed_page_is_an_error_not_a_guess(parse):
    with pytest.raises(SourceError):
        parse("<html><body>Just a moment...</body></html>")
