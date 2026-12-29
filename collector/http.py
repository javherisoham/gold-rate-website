"""Fetching pages, politely: one request at a time, with a couple of retries."""

import time

import requests

from .models import SourceError

HEADERS = {
    "User-Agent": "Mozilla/5.0 (compatible; gold-rate-website/1.0)",
    "Accept-Language": "en-IN,en;q=0.9",
}


class Client:
    def __init__(self, pause=1.0, timeout=30, tries=3):
        self.session = requests.Session()
        self.session.headers.update(HEADERS)
        self.pause, self.timeout, self.tries = pause, timeout, tries

    def request(self, method, url, **kwargs):
        error = None
        for attempt in range(self.tries):
            time.sleep(self.pause * (1 + 3 * attempt))
            try:
                response = self.session.request(method, url, timeout=self.timeout, **kwargs)
            except requests.RequestException as e:
                error = f"{type(e).__name__} for {url}"
                continue
            if response.ok:
                return response
            error = f"HTTP {response.status_code} for {url}"
            if response.status_code < 500 and response.status_code != 429:
                break
        raise SourceError(error)

    def get(self, url, **kwargs):
        return self.request("GET", url, **kwargs)

    def post(self, url, **kwargs):
        return self.request("POST", url, **kwargs)
