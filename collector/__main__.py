"""Collect today's rates:  python -m collector [--dry-run] [source ...]"""

import argparse
import json
import sys
from datetime import datetime
from pathlib import Path

from .checks import check
from .http import Client
from .models import IST, SourceError
from .sources import SOURCES, TYPED, tanishq
from .store import Store


def run(names, data_dir, client, now, dry_run=False, sources=SOURCES):
    """Collect each source on its own, so one broken site never stops the rest."""
    data_dir = Path(data_dir)
    status_path = data_dir / "status.json"
    status = json.loads(status_path.read_text()) if status_path.exists() else {}
    stamp = now.isoformat(timespec="seconds")
    failed = []
    for name in names:
        entry = status.setdefault(name, {"last_success": None})
        entry["last_attempt"] = stamp
        try:
            # The world price is not something anyone sells at, so it stays out of "rates".
            folder = "benchmarks" if name == "world" else "rates"
            store = Store(data_dir / folder / f"{name}.csv")
            rates = sources[name](client, now)
            check(rates, store, now.date())
            if name == "tanishq":
                tanishq.check_against_saved(rates, store)
            added = store.add(rates, stamp)
            if not dry_run:
                store.save()
            entry.update(last_success=stamp, error=None)
            newest = max(r.rate_date for r in rates)
            print(f"ok      {name}: read {len(rates)}, saved {added}, newest rate date {newest}")
        except Exception as e:  # any surprise in one source must not lose the others
            message = str(e) if isinstance(e, SourceError) else f"{type(e).__name__}: {e}"
            entry["error"] = message
            failed.append(name)
            print(f"FAILED  {name}: {message}")
    if not dry_run:
        data_dir.mkdir(parents=True, exist_ok=True)
        status_path.write_text(json.dumps(status, indent=2, sort_keys=True) + "\n")
    return failed


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("sources", nargs="*", help=f"any of: {', '.join(SOURCES)}")
    parser.add_argument("--dry-run", action="store_true", help="read and check, save nothing")
    parser.add_argument("--data", default="data")
    for name in TYPED:
        parser.add_argument(f"--{name}", metavar="FIGURES", help="only save these figures")
    args = parser.parse_args()
    typed = {
        name: lambda client, now, parse=parse, text=getattr(args, name): parse(text, now)
        for name, parse in TYPED.items()
        if getattr(args, name)
    }
    if typed:
        sys.exit(1 if run(typed, args.data, None, datetime.now(IST), args.dry_run, typed) else 0)
    names = args.sources or list(SOURCES)
    unknown = set(names) - set(SOURCES)
    if unknown:
        parser.error(f"unknown source: {', '.join(sorted(unknown))}")
    failed = run(names, args.data, Client(), datetime.now(IST), args.dry_run)
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
