"""Parser tests for the 2-year college stats collector (synthetic HTML, no real players)."""
import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "scripts"))
import collect_juco_soccer_stats as c  # noqa: E402

STATS = """<html><head><title>2026 Men's Soccer Cumulative Statistics - Example Community College Athletics</title></head><body>
<table><caption>Individual Overall Offensive Statistics</caption>
<tr><th>#</th><th>Player</th><th>GP</th></tr>
<tr><td class="hide-on-medium-down">9</td><td class="text-no-wrap" scope="row"><a data-player-id="11">Striker, Sam</a></td>
<td data-label="GP">10</td><td data-label="GS">9</td><td data-label='MIN'>812</td><td data-label="G">7</td><td data-label="A">3</td>
<td data-label="PTS">17</td><td data-label="SH">30</td><td data-label="SH%">0.233</td><td data-label="SOG">15</td><td data-label="SOG%">0.500</td>
<td data-label="YC-RC">2-1</td><td data-label="GW">2</td><td data-label="PG-PA">1-2</td>
<td data-label="BIO"><a href="/sports/mens-soccer/roster/sam-striker/11">View Bio</a></td></tr>
<tr><td></td><td scope="row">Total</td><td data-label="GP">10</td></tr>
</table>
<table><caption>Individual Overall Goalkeeping Statistics</caption>
<tr><td class="hide-on-medium-down">1</td><td class="text-no-wrap"><a data-player-id="12">Keeper, Kai</a></td>
<td data-label="GP">10</td><td data-label="GS">10</td><td data-label="MIN">900:00</td><td data-label="GA">8</td><td data-label="GAA">0.80</td>
<td data-label="SV">40</td><td data-label="SV%">0.833</td><td data-label="W">7</td><td data-label="L">2</td><td data-label="T">1</td>
<td data-label="SHO/CBO">4/1</td><td data-label="SF">48</td></tr>
</table></body></html>"""

ROSTER = """<ul><li class="sidearm-roster-player" data-player-id="11">
<span class="sidearm-roster-player-position-long-short hide-on-small-down"> Forward </span>
<span class="sidearm-roster-player-position-long-short hide-on-medium"> F </span>
<span class="sidearm-roster-player-height">5'10&quot;</span>
<span class="sidearm-roster-player-jersey-number"> 9 </span>
<div class="sidearm-roster-player-name"><h3><a href="#">Sam Striker</a></h3></div>
<span class="sidearm-roster-player-academic-year hide-on-large">So.</span>
<span class="sidearm-roster-player-academic-year">Sophomore</span>
<span class="sidearm-roster-player-hometown">Springfield</span>
<span class="sidearm-roster-player-highschool">Central HS</span>
</li></ul>"""


class CollectorParsing(unittest.TestCase):
    def test_field_player_and_goalkeeper_stats(self):
        st = c.parse_stats(STATS)
        self.assertEqual(set(st), {"11", "12"})          # totals row skipped
        s = st["11"]
        self.assertEqual((s["player"], s["jersey"], s["g"], s["a"], s["pts"]), ("Sam Striker", "9", 7, 3, 17))
        self.assertEqual((s["yc"], s["rc"], s["pg"], s["pa"], s["min"]), (2, 1, 1, 2, 812))
        k = st["12"]
        self.assertEqual((k["gk_min"], k["ga"], k["sv"], k["sv_pct"], k["sho"], k["w"]), (900, 8, 40, 0.833, 4, 7))

    def test_roster_details(self):
        r = c.parse_roster(ROSTER)["11"]
        self.assertEqual((r["position"], r["class"], r["hometown"], r["high_school"]), ("F", "Sophomore", "Springfield", "Central HS"))
        self.assertEqual(r["height"], "5'10\"")

    def test_school_name_check_rejects_other_school(self):
        self.assertTrue(c.looks_like_school(STATS, "Example Community College"))
        self.assertFalse(c.looks_like_school(STATS, "Sample Community College"))

    def test_candidate_hosts_start_with_known_site(self):
        h = c.candidate_hosts({"known": "known.example.com", "edu": "ex.edu", "nick": "owls", "abbr": "ecc"})
        self.assertEqual(h[0], "known.example.com")
        self.assertIn("athletics.ex.edu", h)


if __name__ == "__main__":
    unittest.main()
