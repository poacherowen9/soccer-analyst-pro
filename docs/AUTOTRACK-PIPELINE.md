# One-click auto-tracking (offline, Kaggle or local GPU)

Turns match video into a tracking CSV for **Video analysis → Provider tracking-data import**. It runs outside the website (free Kaggle GPU or your own machine), because full-match detection is too heavy for a browser.

## What it does

| Stage | Method | Licence |
|---|---|---|
| Detection | RF-DETR Nano–Large (`rfdetr`), on two overlapping tiles so distant players are found. Fallback: RT-DETR R50 via Hugging Face Transformers | Apache-2.0 / Apache-2.0 |
| Tracking | ByteTrack from `supervision` | MIT |
| Pitch calibration | **Automatic**, from the pitch markings (`scripts/auto_pitch_calibration.py`). Between checks the camera's pan/zoom is followed with ORB features. Optional manual landmarks | project code (OpenCV Apache-2.0, SciPy BSD) |
| Teams | k-means on each track's shirt colour; colour outliers near a goal → goalkeeper, elsewhere → referee | scikit-learn BSD |
| Export | website tracking CSV, raw metres JSON, `report.json`, `debug.mp4` | project code |

Ultralytics/YOLO is **not** used, in line with [the detector licensing decision](VIDEO-DETECTOR-LICENSING-DECISION.md).

### Automatic pitch calibration

1. Thin white line pixels are extracted inside the grass area. Detected players and configured TV-graphic areas are removed, and blobs that aren't line-shaped are discarded.
2. They are compared (chamfer distance) with ~19,000 synthetic views of a 105 × 68 m pitch, rendered from cameras behind the near touchline at different heights, pans, tilts and zooms.
3. The best candidates are refined as a *physical camera* (position, pan, tilt, field of view, roll). Pitch lines must land on image lines, and image lines must land on pitch lines. A final free-homography polish is kept only if it fits better.
4. Fits are rejected rather than guessed when the score is low or only one line direction is visible (a lone touchline can't be placed).
5. While following the camera, the fit is re-checked against the markings twice a second. This catches drift and static screen content (borders, frozen graphics) that would otherwise fool feature matching.

## Output format

`tracking.csv` follows the importer contract: `timestamp, player_id, team, x, y` plus optional `jersey, role, source_tracklet_id`.

- `team` is `home` / `away` / `ball`. Referees and unclassified tracks are excluded, because the importer rejects other values. They are counted in `report.json`.
- `x, y` are 0–1 on a portrait pitch (x across the width, y along the length). Rows are rotated so **`home` always attacks toward y = 0** in both halves (the direction comes from goalkeepers, or from team centroids when there are no keepers). In the analyser, choose *Our attacking direction: Toward top* if your team is `home`.
- `role` is `goalkeeper` for flagged keepers, so formation inference can identify the keeper.
- Rows are sampled every 2 s by default (`--export-interval`) to keep browser storage small. `tracking_raw.json` keeps every analysed frame in metres.

## Running it

Kaggle (no install): open `notebooks/autotrack_kaggle.ipynb`, turn on GPU + Internet, set `VIDEO_PATH`, then Run All. The notebook defaults to RT-DETR because that path has been run on a Kaggle T4; set `DETECTOR = "rfdetr"` to try RF-DETR (the script smoke-tests it and falls back to RT-DETR if the package or API is unavailable).

**Speed on long videos:** each automatic pitch search is capped at about 3 s of CPU time, and while the pitch can't be found (replays, close-ups) the search backs off from twice a second to once every 5 s. Progress, time left and the share of frames mapped so far are printed every 15 s of video.

Local:

```bash
pip install numpy opencv-python scipy scikit-learn supervision rfdetr
python scripts/autotrack_video.py --video match.mp4 --out-dir out --max-seconds 180
python scripts/autotrack_video.py --video match.mp4 --out-dir out --half2-start 3215   # full match
```

Useful options: `--camera fixed` (tripod/Veo: calibrate once), `--swap-teams`, `--overlay "0,0,0.4,0.14"` (TV graphics to ignore), `--calibration landmarks.json` (manual backup: `[[seconds, {"halfway_top": [x, y], ...}], ...]`), `--home-attacks-right-first-half yes|no`.

## Lessons from the first real broadcast frame

The first Kaggle run on a real Bundesliga broadcast clip mapped the pitch in **0%** of frames. Checking one frame showed two faults:

- **Metre-based fit scoring was gamed:** wrong fits that zoomed in until only the halfway line was visible scored higher than the true wide view. Scoring is now done in image pixels: the share of detected line pixels within 3 px of the projected model, and the share of the projected model within 3 px of a detected line.
- **The acceptance bar was set on synthetic frames:** on clean synthetic frames, correct fits scored 0.8–1.0 and wrong ones 0.4–0.77. A visually exact fit on the real frame scored only about 0.4, because of the faint far touchline, advertising boards and the watermark. So fits of 0.65 or more are trusted alone, while fits between 0.30 and 0.65 are accepted only when a second frame independently agrees within 3 m (directly, or carried over by feature matching).

Text, logos and player fragments are also filtered out of the line mask (components shorter than 18 px at 640 px width). On a 25-frame simulated pan of that real frame, the pitch was mapped in 23 frames (2 frames waiting for confirmation), and the centre circle landed within about 1.5 m of the centre spot. That is one frame from one broadcast, so it isn't a benchmark. The frame itself isn't committed, because it's broadcast footage.

## Measuring accuracy (not guessing)

`scripts/evaluate_autotrack_positions.py` scores `tracking_raw.json` against independently measured positions for the same footage (metres CSV `timestamp,player_id,team,x,y`, with `ball` rows optional). Pass `--truth` to `autotrack_video.py`, or set `REFERENCE_CSV` in the notebook, and it writes `accuracy.json` with:

- **coverage**: share of reference frames where the pitch was mapped at all.
- **recall@2m / precision@2m**: players matched one-to-one (minimum total distance, 5 m gate).
- **position error**: median, mean and 90th percentile, in metres.
- **team accuracy**: measured after learning the best mapping of predicted to reference team labels.
- **identity**: purity, fragments and ID switches per reference player.
- **ball**: median error and share within 3 m.

Use `--truth-centre-origin` for centre-spot-origin data (for example SoccerNet GSR / SoccerTrack v2 pitch annotations). Use `--truth-auto-orient` only when the axis convention is unknown; the chosen mirroring is recorded in the report. Suitable references with commercial-compatible licences are listed in [the dataset register](FOOTBALL-DATASET-REGISTER.md) (e.g. SoccerTrack v2, CC BY 4.0). Report these numbers, not visual impressions, when describing accuracy.

## Tests

- `tests/test_autotrack_export.py`: CSV contract, rotation and handedness, half-time direction swap, stitching, ball gap filling (standard library only; runs in CI).
- `tests/test_auto_pitch_calibration.py`: synthetic broadcast frames. Off-grid camera poses are recovered within 1 m median error, single-line and pitch-less frames are refused, the follower survives a cut and doesn't drift on static screen content, and keepers and referees are flagged.
- `tests/test_autotrack_pipeline_e2e.py`: a full `run()` on a synthetic panning clip, with stand-ins for the GPU detector and ByteTrack. It checks the median position error is under 1 m and the CSV can be imported.
- `tests/test_evaluate_autotrack_positions.py`: Hungarian matching, recall/precision, team-label mapping, coverage, ID switches, orientation handling and the CLI.
- `tests/test_autotrack_kaggle_notebook.py`: notebook structure, approved detectors only, no credentials.

The OpenCV tests are skipped when numpy/OpenCV/SciPy/scikit-learn aren't installed (the default CI runner). Run them locally with the `pip install` line above.

## Measured vs not yet measured

- **Measured (synthetic only):** calibration accuracy (typically 0.1–1 m median on generated broadcast frames), refusal of ambiguous views, and the end-to-end CSV path.
- **Not yet measured:** accuracy on real footage. Grass wear, shadows, rain, lens distortion, curved stitched panoramas and heavy graphics are all untested. Use `debug.mp4` (yellow lines should sit on the real markings) and `report.json` (`pitch_mapped_percent`) to judge each run, and benchmark against SoccerTrack/TeamTrack before quoting accuracy.

## Limitations

- Track labels (H1, A2 …) are anonymous. Players who leave the frame can come back under a new label after the 2.5 s stitching window.
- The team split is a colour estimate. Similar kits, shadows or bibs can confuse it.
- The detector is generic COCO (`person`, `sports ball`), not football-specific, so the ball is often missed.
- Positions are only measured while the pitch is mapped. Replays and close-ups are skipped.
- Only process footage you are authorised to use. Nothing is uploaded by the scripts.
