"""Every source is a function: (client, now) -> list of Rate."""

from . import (
    abharan, bhima, grt, ibja, jos_alukkas, kalyan, khazana, malabar, manubhai, png_jewellers,
    ranka, thangamayil, world,
)

SOURCES = {
    module.__name__.rpartition(".")[2]: module.collect
    for module in (
        ibja, world, abharan, bhima, grt, jos_alukkas, kalyan, khazana, malabar, manubhai,
        png_jewellers, ranka, thangamayil,
    )
}
