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
