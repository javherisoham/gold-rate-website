"""Every source is a function: (client, now) -> list of Rate."""

from . import ibja, jos_alukkas, png_jewellers

SOURCES = {
    "ibja": ibja.collect,
    "jos_alukkas": jos_alukkas.collect,
    "png_jewellers": png_jewellers.collect,
}
