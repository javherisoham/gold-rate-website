"""Manubhai Jewellers, Mumbai: 22K and 18K gold."""

from datetime import datetime

from bs4 import BeautifulSoup

from ..models import Rate
from ._text import metal_and_purity, need, number

URL = "https://manubhai.in/gold-rate/"


def parse(html):
    box = need(BeautifulSoup(html, "html.parser").select_one(".gold-rate-box"), "the rates box")
    day = datetime.strptime(box.find("p").get_text(strip=True), "%B %d, %Y").date()
    rates = []
    for li in box.select("ul.gold-rate-holder li"):
        label, price = li("span")
        rates.append(Rate(day, "Mumbai", *metal_and_purity(label.get_text()), number(price.get_text())))
    return rates


def collect(client, now):
    return parse(client.get(URL).text)
