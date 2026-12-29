from datetime import date, datetime

import pytest

from collector.__main__ import run
from collector.checks import check
from collector.models import IST, Rate, SourceError
from collector.store import Store

NOW = datetime(2026, 12, 29, 10, 30, tzinfo=IST)


def rate(price, day=29, **kw):
    base = dict(city="Mumbai", metal="gold", purity="22K")
    return Rate(rate_date=date(2026, 12, day), inr_per_gram=price, **{**base, **kw})


def test_saves_only_changes_and_survives_reload(tmp_path):
    s = Store(tmp_path / "x.csv")
    assert s.add([rate(12000, 27)], "t1") == 1
    assert s.add([rate(12000, 28)], "t2") == 0
    assert s.add([rate(12050.5, 29)], "t3") == 1
    s.save()
    again = Store(tmp_path / "x.csv")
    assert again.latest(rate(1).key) == rate(12050.5, 29)
    assert again.latest(rate(1).key, date(2026, 12, 28)).inr_per_gram == 12000


def test_same_day_change_is_kept(tmp_path):
    s = Store(tmp_path / "x.csv")
    s.add([rate(12000)], "2026-12-29T10:30")
    assert s.add([rate(12100)], "2026-12-29T16:00") == 1
    assert s.latest(rate(1).key).inr_per_gram == 12100


def test_history_fills_gaps_but_never_rewrites(tmp_path):
    s = Store(tmp_path / "x.csv")
    s.add([rate(12000, 28)], "t1")
    added = s.add([rate(11900, 27, origin="history"), rate(11000, 28, origin="history")], "t2")
    assert added == 1
    assert s.latest(rate(1).key).inr_per_gram == 12000


@pytest.mark.parametrize("bad", [
    [],
    [rate(120)],
    [rate(12000), rate(11000, purity="24K")],
    [rate(12000, metal="copper")],
])
def test_rejects_nonsense(tmp_path, bad):
    with pytest.raises(SourceError):
        check(bad, Store(tmp_path / "x.csv"), NOW.date())


def test_rejects_big_jump(tmp_path):
    s = Store(tmp_path / "x.csv")
    s.add([rate(12000, 28)], "t1")
    with pytest.raises(SourceError, match="misread"):
        check([rate(16000, 29)], s, NOW.date())


def test_one_broken_source_does_not_stop_the_others(tmp_path):
    def broken(client, now):
        raise ValueError("layout changed")

    sources = {"bad": broken, "good": lambda client, now: [rate(12000)]}
    assert run(["bad", "good"], tmp_path, None, NOW, sources=sources) == ["bad"]
    assert (tmp_path / "rates" / "good.csv").exists()
    assert not (tmp_path / "rates" / "bad.csv").exists()
    assert "layout changed" in (tmp_path / "status.json").read_text()


def test_live_reading_wins_over_history_for_the_same_day(tmp_path):
    s = Store(tmp_path / "x.csv")
    s.add([rate(12000, origin="history"), rate(12000, published_at="10:07")], "t1")
    assert s.latest(rate(1).key).published_at == "10:07"
