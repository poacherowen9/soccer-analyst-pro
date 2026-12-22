import os, sys
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "scripts"))
import collect_juco_destinations as d

def test_signing_headlines():
    assert d.is_signing_headline("Smith signs with Tulsa")
    assert d.is_signing_headline("Two sophomores commit to four-year programs")
    assert d.is_signing_headline("Where Are They Now")
    assert not d.is_signing_headline("Men's soccer falls 2-1 at Blinn")

def test_links_reads_rss_items():
    rss = "<item><title><![CDATA[Garcia Signs With Ottawa]]></title><link>https://x.edu/news/2026/1/1/a.aspx</link></item>"
    assert ("Garcia Signs With Ottawa", "https://x.edu/news/2026/1/1/a.aspx") in d.links(rss, "x.edu")

import collect_four_year_transfers as four

class FakeSite:
    def __init__(self, pages): self.pages = pages
    def get(self, path): return (200, path, self.pages.get(path, "")) if path in self.pages else (404, path, "")

def test_bio_two_year_finds_profile_text():
    four.TWO_YEAR = ["Iowa Western Community College"]
    site = FakeSite({"/p/1": "<div class='s-person-bio'><p>Spent two seasons at Iowa Western Community College, scoring 12 goals.</p></div></div>"})
    school, ev = four.bio_two_year(site, "/p/1")
    assert school and "Iowa Western" in school and ev.startswith("profile text")

def test_select_two_year_only_checks_upperclassmen():
    four.TWO_YEAR = ["Iowa Western Community College"]
    site = FakeSite({"/p/1": "Previous School: Iowa Western Community College"})
    players = [{"name": "A", "class": "Fr.", "bio": "/p/1"}, {"name": "B", "class": "Jr.", "bio": "/p/1"}]
    out, checked = four.select_two_year(site, players)
    assert [p["name"] for p in out] == ["B"] and checked == 1
