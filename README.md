# gold-rate-website

Tracks daily gold, silver and platinum rates from India's jewellery brands, with price
history, the IBJA market rate as a baseline, and the world price for the longer view.

## How it works

Four times a day, GitHub runs the collector: at about 10:37 AM, 1:37 PM, 4:07 PM and 7:07 PM
India time, though GitHub often starts late. It reads
each brand's website, checks that the numbers make sense, and saves any rate that changed
into the `data` folder. To run it yourself, open the **Actions** tab, choose **Collect
rates**, then **Run workflow**.

If a website is down or its layout changes, the other brands are still saved and the run is
marked as failed.

Tanishq's and Manubhai's sites turn away GitHub's servers. Claude reads their pages once a
day and starts the same workflow with the figures.

## The data

- `data/rates/<source>.csv`: one row each time a rate changed. If a day has no row, the
  last rate before it still applied.
- `data/benchmarks/world.csv`: the world price of gold and silver in rupees, in the same
  format. It leaves out import duty and GST.
- `data/status.json`: when each source was last read successfully, and any error.
- `data/sources.json`: names, links and notes to show beside the rates. `kind` is `brand`
  or `benchmark` (IBJA and the world price).
- `data/import_duty.json`: India's gold and silver import duty over time. It explains most
  of the gap between the world price and Indian rates.

| Column | Meaning |
| --- | --- |
| `rate_date` | The day the rate is for |
| `city` | City or state, or `all` when a source has one rate everywhere |
| `metal`, `purity` | For example `gold` and `22K`, or `silver` and `999`. `unstated` when a brand doesn't say |
| `inr_per_gram` | Always rupees per gram, whatever unit the source uses |
| `session` | `am` or `pm` for IBJA, empty for brands |
| `published_at` | The update time the source showed, if any |
| `origin` | `live`, or `history` when taken from a source's table of past rates |
| `collected_at` | When we read it |

## Running it on a computer

```
pip install -r requirements-dev.txt
python -m collector --dry-run    # read the sites, save nothing
python -m collector              # read and save
python -m pytest                 # run the tests
```

To add a brand, write a reader in `collector/sources/` that returns a list of `Rate`, and
add it to the list in `collector/sources/__init__.py`.
