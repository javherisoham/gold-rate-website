"""The shape of one rate, shared by every source."""

from dataclasses import dataclass
from datetime import date, timedelta, timezone

IST = timezone(timedelta(hours=5, minutes=30))
METALS = ("gold", "silver", "platinum")


@dataclass(frozen=True)
class Rate:
    """One price, always in rupees per gram.

    city is "all" when the source publishes one rate for the whole country.
    purity is karats for jewellers' gold ("22K") and fineness otherwise ("999").
    session is "am" or "pm" for sources that publish twice a day, else "".
    """

    rate_date: date
    city: str
    metal: str
    purity: str
    inr_per_gram: float
    session: str = ""
    published_at: str = ""
    origin: str = "live"  # "live", or "history" when read from a past-rates table

    @property
    def key(self):
        return (self.city, self.metal, self.purity, self.session)


class SourceError(Exception):
    """A source could not be read, or returned something we do not trust."""
