"""Every source is a function: (client, now) -> list of Rate."""

from . import (
    abharan, bhima, grt, ibja, jos_alukkas, kalyan, khazana, malabar, manubhai, png_jewellers,
    ranka, tanishq, thangamayil, world,
)

SOURCES = {
    module.__name__.rpartition(".")[2]: module.collect
    for module in (
        ibja, world, abharan, bhima, grt, jos_alukkas, kalyan, khazana, malabar,
        png_jewellers, ranka, thangamayil,
    )
}

# Read by Claude once a day, because these sites turn GitHub's servers away.
TYPED = {"tanishq": tanishq.parse, "manubhai": manubhai.parse}
