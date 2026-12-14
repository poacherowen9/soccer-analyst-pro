# Soccer Performance Lab

A free, browser-based football coaching workspace for match review, tactical planning, player development, training, and squad management.

**Live app:** https://poacherowen9.github.io/soccer-analyst-pro/

## Data import compatibility

The physical-data CSV importer accepts roster-matched player/athlete names and common summary headers used by generic GPS exports, Catapult OpenField CTR-style reports, and STATSports Sonra custom CSV reports. It handles quoted CSV fields, escaped quotes, embedded newlines and UTF-8 BOM headers. Common distance fields expressed in kilometres are converted to metres; maximum speed fields expressed in km/h are converted to m/s. High-speed-running distance is retained in metres. Invalid metric rows and names that do not match the local roster are skipped and counted. Export layouts are configurable, so users should include player, date (optional), total distance, maximum speed, HSR distance and RPE/sRPE columns. This is CSV compatibility, not a direct Catapult or STATSports account/API connection. Catapult 10 Hz sensor streams and ClearSky positional exports are not yet ingested by this summary importer.

## Experimental video benchmark

- A public Kaggle v6 TeamTrack pilot notebook is available for one 30-second soccer-side test sequence: [open in Google Colab](https://colab.research.google.com/github/poacherowen9/soccer-analyst-pro/blob/agent/soccertrack-colab-integration/notebooks/teamtrack_kaggle_v6_soccer_side_test_colab.ipynb). It downloads only the selected test sequence, without Kaggle credentials, preflights the video/GT pair, displays first/middle/last annotation overlays and requires explicit human confirmation of box semantics/alignment before scoring, then compares local greedy, motion, and ByteTrack association using the saved local detector checkpoint, records checkpoint hashes, and aligns ByteTrack's nominal missed-frame buffer with the motion tracker's setting.
- `scripts/validate_mot_sequence.py` checks video decoding, FPS, dimensions, frame count, MOT row consistency, identity uniqueness and frame ranges before scoring.
- The TeamTrack notebook is a one-sequence pilot, not a match-level generalisation benchmark. The author has not yet clarified licence scope and parent-match split grouping; do not redistribute source media or use it for training. No real-footage accuracy score is claimed until the notebook is successfully run, dataset provenance is reviewed, and the checkpoint is confirmed not to have been trained or tuned on the test sequence or an overlapping parent match.

## Main workflows

- **Video analysis:** organize match sources, tag match events, sample frames from browser-readable video, run experimental on-device person/ball detection, associate provisional short-gap tracklets on 1–4 second clips using high-confidence-first matching, lower-confidence recovery, globally optimal one-to-one assignment, and short-term motion prediction, review tracklet observation count, mean detector confidence, association ambiguity count/rate, duration, largest gap, sampled-frame coverage, missing sampled frames and a provisional evidence grade, optionally label a tracklet as our team, opponent, or official match our-team tracklets to a saved roster player, and enter manual opponent player labels after coach review, export those manual annotations with detections as JSON or CSV (JSON also includes per-frame camera-translation estimates when association has been run), use experimental kit-colour suggestions from coach-selected shirt colours, calibrate four pitch corners on a sampled frame (choosing whether the pitch length runs left–right or top–bottom in the video, so side-view exports are rotated into the analyser's top-to-bottom pitch-length convention), and export team-labelled player detections and detected ball positions as a standard tracking CSV or load them directly into the tracking-data analyzer with an explicit confirmation before replacing existing tracking frames; then import provider tracking data or paired Metrica Sports raw Home/Away tracking CSVs. Metrica files are sampled every five seconds and retain available ball positions, but do not supply official possession labels. Blank or NaN player/ball coordinate pairs are omitted rather than converted into false positions at (0, 0). When both teams and the ball are present, the app can add clearly marked possession estimates if the nearest tracked player is within 3 metres; these proximity estimates are not official possession data. Roster labels are coach-entered and do not turn provisional tracklets into verified automatic identities. Tracklet association uses one-to-one assignment, scale-aware box geometry, smoothed motion estimates and a low-weight direction-continuity penalty that discourages identity swaps when players cross paths, and records selected match cost, relative center distance and box-scale ratio for coach auditing, and displays transparent review prompts for sparse evidence, long gaps, weak detections, role conflicts and unusually large matching changes; JSON and CSV exports preserve review flags and per-observation association evidence for offline audit; they also flag two separately labelled tracklets assigned to the same roster player when their observations overlap in the same sampled frame, while allowing sequential non-overlapping tracklets to share a player assignment for coach review; short-gap re-identification prompts use the median of recent consecutive observed displacements (up to five observations), compensate those displacements for recorded frame-to-frame camera translation, and compare predicted endpoint movement, observation gap, bounding-box scale and compatible roles (giving coach-assigned roles priority over generic detector labels), exclude overlapping frames, zero-time gaps, missing timestamps, invalid or out-of-range bounding boxes, and conflicting known player/team labels, and never merge or assign identities automatically; it estimates and compensates for simple frame-to-frame camera translation when background detail is sufficient; when a detector supplies explicit football roles, incompatible role labels are prevented from merging into the same tracklet, while generic person labels remain compatible with a later specialized label; exported tracklet summaries retain observed-role counts and a consistency flag so coaches can audit detector evidence separately from manual role assignments; it does not correct zoom, rotation, or complex camera movement. Detection output is now validated before tracking: unsupported labels, non-finite/out-of-range confidence values, missing boxes, boxes outside the normalized frame, and zero/negative-area boxes are rejected. Per-run results report the rejected-output count so malformed model output is visible instead of silently entering tracklets. An optional overlapping-tile mode runs two overlapping crops across the long axis of each sampled frame, maps their boxes back to full-frame coordinates, and applies class-aware non-maximum suppression to merge duplicate detections. After reviewing detected boxes, coaches can run a separate conservative ball-candidate trace: it links sports-ball detections across positive gaps of up to four seconds using predicted center movement, one-to-one assignment and box-scale checks, records ambiguous nearby candidates for review, and exports ball-track IDs and observation evidence in JSON/CSV. It never bridges longer gaps or claims a verified continuous ball trajectory; sparse sampling, fast ball movement, occlusion and detector misses can fragment or mis-link candidate traces. This can make distant players occupy more pixels at inference time, at roughly twice the detector calls per frame; it is an experimental detail mode, not a claim of improved measured accuracy. Standard full-frame detection remains available. Tracking CSV can optionally include `possession_team` (`home`/`ours` or `away`/`opponent`) to separate estimated shapes with and without possession. The calibrated video handoff also carries coach-reviewed player, goalkeeper and referee roles into tracking imports; goalkeeper roles are used when identifying the keeper for formation inference. Imported tracking frames can be converted into an evenly spaced Tactical Sequence for playback.
- **Tracking-data match report:** summarizes explicit and estimated possession labels separately, detects possession-state changes only across adjacent labelled samples no more than 30 seconds apart, compares team width, length, centroid and nearest-teammate spacing across up to six match segments, surfaces descriptive coach briefing findings with evidence caveats, and exports per-frame team shape metrics as CSV. These outputs are coordinate-based summaries, not automatic tactical explanations; estimated possession transitions are clearly distinguished from explicit labels, and unlabelled frames break transition sequences. Formation prevalence in the phase report uses every sample assigned to that phase as its denominator, including samples where incomplete player coverage prevents a valid 11-player shape from being inferred.
- **Tactical board:** choose from 35 built-in formations or build and save custom formations, move roster-linked players and opponents, place and animate the ball through multi-step sequences, draw passes, runs, arrows, defensive lines, press triggers and translucent zones/overloads, and export portrait SVG or high-resolution PNG diagrams.
- **Opposition scouting:** record in-possession and out-of-possession shapes, build-up, pressing triggers, defensive block, transitions, key players, strengths, weaknesses, set pieces, game plans and video evidence. Export a standalone scouting report for printing or PDF. Report coverage indicates which sections contain entries; it does not score scouting accuracy.
- **Matchday Centre:** prepare lineups and substitutes, load selected starting players directly onto the Tactical Pad in the chosen formation, record match events, capture half-time adjustments, review player ratings, and export a standalone matchday report for printing or PDF.
- **Players and IDPs:** manage the roster, create four-corner individual development plans, compare player self-ratings with coach ratings, retain review history, build linked individual training sessions, and export a standalone coach-ready HTML report that can be printed or saved as PDF.
- **Player Performance Intelligence:** evaluate role-specific coach-observed indicators across six domains; a numeric rating is provisional and requires at least 6 of 12 indicators across at least 3 domains. Below that threshold, the app shows coverage and an incomplete radial profile without inventing a rating or treating missing evidence as zero. The calculation reports original and rescaled role weights; optional indicator-linked notes support review. Verified match statistics remain separate from coach ratings and can be entered or carried in validated record imports. Imported tagged-event summaries are read-only context and do not alter ratings. Coaches can identify strengths and development priorities, compare saved match ratings, link evaluations to local squad players, and import/export local history. Records remain in browser storage. Ratings are subjective coach assessments, not automated or video-derived scores.
- **Player self-assessment:** share the separate form at https://poacherowen9.github.io/soccer-analyst-pro/player-idp.html. Players export a JSON response which the coach imports into the matching development plan.
- **Training and physical performance:** build and save squad sessions, log attendance and session load, and review manually entered GPS or testing data. The professional inspiration library contains 25 independently written adaptations linked to public FIFA Training Centre concepts and coach features. Each concept has its own four-stage adult practice design with organization, task rules and coaching emphasis; source age groups and senior-coach methodology are labelled separately. Source links identify the public inspiration, not club endorsement or access to original club session sheets. The planner's pitch diagrams are conceptual coaching aids, not reproductions of source diagrams. Adaptations are editable and should be adjusted to squad numbers, facilities, player readiness and coaching context.
- **Analytics and coach packs:** generate summaries from information recorded in the workspace, including a coordinate-based shot heat map, tagged pass-completion and accuracy statistics (including unsuccessful attempts), and a successful-pass network when receiver/secondary-player links are supplied. Pass accuracy is only as complete as the pass attempts coaches tag.

## Video model licensing and dataset policy

The current browser detector uses RF-DETR Nano ONNX pinned to model revision `eae21cee0687a91bcf9fa071605c48d7705d2d91` for reproducible downloads and export provenance. The project has selected the Apache-2.0 RF-DETR Nano-to-Large detection family to preserve the option of future commercial distribution without requiring the whole application to become AGPL. Required upstream licence and NOTICE information must be retained, and exact model/runtime revisions must be audited before a commercial release. YOLO26 and the previously reviewed YOLO26-derived football checkpoint are not approved for integration under the current project licensing approach.

See [the detector licensing decision](docs/VIDEO-DETECTOR-LICENSING-DECISION.md) and [the football dataset register](docs/FOOTBALL-DATASET-REGISTER.md) for model boundaries, dataset screening, commercial-use safeguards, and evaluation requirements. The current detector is still generic COCO detection, not a football-specialized model.

### Offline video evaluation

The local Python standard-library evaluator compares a version 1 **frame detections JSON** export with independently reviewed reference boxes. No video or annotations are uploaded. Use only footage and annotations you are authorized to process; record licence, attribution, consent restrictions and provenance separately, and do not commit footage, personal identifiers or evaluation data. See the dataset register before using public data. SoccerTrack pitch-coordinate CSV is **not** image-box ground truth; its default five-second samples also exceed the four-second tracklet window.

1. Assign whole matches, never adjacent clips from the same match, to train, validation or test before inspection. Reserve test matches for final evaluation. Include different authorized camera types and review occlusion, distant objects, pans, zoom and cuts separately. The manifest accepts one clip/export per match; do not disguise the same match under multiple IDs. Record actual clip boundaries and sampling settings in your local evaluation records.
2. Sample the authorized video in the app, run detection and short-gap association, and export JSON **before manual tracklet merging or assignment**. Save model/runtime, backend, sampling interval and settings with the run. Label every exported timestamp independently, including genuinely empty frames. Reference `person` means every in-scope visible person, including officials and spectators, not just players; `sports ball` is separate. Use the same image, timestamp and 0–100 frame-percentage coordinate system as the export. Consistent reference IDs are anonymous identifiers within one clip, not roster names.
3. Prepare the annotation JSON. `objects` must be exhaustive for each sampled frame; person IDs must be unique within the frame. Optional `cameraMotion` contains independently measured background translations from the preceding sampled frame to the indexed frame, in percent of frame width/height; omit transitions where translation is not meaningfully measurable. The indices are zero-based and must match the export order. Missing camera references are not treated as zero motion.

```json
{
  "frames": [
    {"timestampSeconds": 0, "objects": [{"label": "person", "id": "p1", "boxPercent": {"xmin": 10, "ymin": 20, "xmax": 20, "ymax": 60}}]},
    {"timestampSeconds": 1, "objects": [{"label": "person", "id": "p1", "boxPercent": {"xmin": 12, "ymin": 20, "xmax": 22, "ymax": 60}}]}
  ],
  "cameraMotion": [{"frameIndex": 1, "dxPercent": 2, "dyPercent": 0}]
}
```

4. Create a manifest outside the repository. Each match has one entry and must use its actual consistent match ID. Paths resolve relative to the manifest. `video_sha256` is the hash of the authorized source file; the evaluator records it but does not open or verify the video. Rights and revision strings are coach-entered provenance, not verified legal conclusions.

```json
{
  "matches": [{
    "match_id": "match-001", "split": "test",
    "dataset": "authorized local footage", "dataset_revision": "source revision",
    "rights": "permission or licence reference", "annotation_revision": "reviewed-v1",
    "app_revision": "application commit", "video_sha256": "0000000000000000000000000000000000000000000000000000000000000000",
    "annotations": "reference.json", "predictions": "frame-detections.json"
  }]
}
```

5. Run `python3 scripts/evaluate_video_tracking.py /path/to/manifest.json > /path/to/report.json`. Run regression checks with `python3 -m unittest discover -s tests -p 'test_evaluate_video_tracking.py'`. Compare held-out reports per match and camera condition; keep synthetic test results separate from real evaluation.

The report includes per-match precision and recall at box IoU 0.5 by generic class, detection counts, excluded inference failures, person tracklet-ID coverage, identity switches and fragmentation, and camera-reference coverage and accepted-translation error. It records input hashes and export metadata. Box matching maximizes one-to-one match count, then total IoU; `--iou` changes the declared threshold. Ratios without a denominator are `null`. Failed inference frames are excluded from detection scores and break tracking continuity, so always review their count. A switch is a changed tracklet ID for the same reference person in adjacent successfully evaluated frames. Fragmentation is a matched–unmatched–matched interruption while that person is continuously annotated; leaving the view or an inference failure breaks the comparison. Track IDs are provisional and these counts are not standard IDF1/HOTA. Camera errors compare only accepted estimates with supplied references and describe image translation, not pitch movement. Report coverage alongside error; zoom and rotation are not measured. This evaluator does not calculate AP, identify players or roles, determine statistical confidence, or measure latency.

Use the observed error counts and camera conditions to choose the next experiment; do not infer a winning approach from synthetic fixtures or one match. Independently validate the annotation quality and compare on held-out matches before claiming improvement. No permitted match footage has yet been evaluated with this tool.

## Defending & pressing studio

The Training planner includes a formation-specific defending studio. Choose a formation (4-4-2, 4-3-3, 4-2-3-1, 4-1-4-1, 4-3-1-2, 3-5-2 or 3-4-3), an approach (high press, mid block or low block) and the opponent's build-up (back four with one or two pivots, or a back three).

- **Animated pitch:** shows all 22 players step by step: ball-side shift, who presses, who covers, the cover shadow, team length and width, and the defensive line height.
- **Who presses whom:** works out the first-line numbers (for example, 2v3 against a back three) and gives a starting plan for that matchup.
- **Session:** builds a four-practice session (warm-up, unit press, phase of play, conditioned game) adapted to the available players, and saves it to the library.
- **Sources:** links 33 public sessions from FIFA Training Centre (national-team, academy and elite coaches) and The FA, with independently written summaries.

The shapes come from a transparent rule-based model (`defending-shape-engine.js`, tested in `tests/defending-shape-engine.test.cjs`), not from tracking data.

## One-click auto-tracking (offline)

`notebooks/autotrack_kaggle.ipynb` (free Kaggle GPU) or `scripts/autotrack_video.py` turns match video into a tracking CSV for **Provider tracking-data import**: detection with RF-DETR (Apache-2.0), ByteTrack tracking, **automatic pitch calibration from the pitch markings** (no corner clicking), shirt-colour team split with keeper/referee flags, and a debug video for checking. Accuracy has only been measured on synthetic frames so far; review `debug.mp4` and `report.json` for every run. See [docs/AUTOTRACK-PIPELINE.md](docs/AUTOTRACK-PIPELINE.md).

## Video and tracking limitations

The app can recognize several video-provider links, but recognizing a link does **not** grant access to its underlying stream. Embedded YouTube, Hudl, Veo, Spiideo, and Vimeo players do not automatically expose their video frames to this app.

Frame sampling is available for a local video file or a direct media URL only when the browser can read it. Browser security (including CORS), codec support, and provider permissions may prevent sampling. The app does not bypass logins, signed URLs, geo-restrictions, paywalls, or provider access controls.

An experimental on-device detector can label generic COCO `person` and `sports ball` objects on sampled frames. It uses a quantized RF-DETR Nano ONNX model in the browser, with WebGPU or CPU/WASM fallback. It is not trained specifically for football and does not automatically identify teams, jersey numbers, or persistent player identities. Short-gap tracklets can be manually classified by a coach as our team, opponent, or official, and optionally linked to a roster player. An experimental kit-colour assist samples the central person-box region and suggests our-team/opponent labels against coach-selected shirt colours; it preserves coach-entered labels, marks its own suggestions separately, and must be reviewed because lighting, shadows, goalkeeper kits and imperfect boxes can mislead it. Four-corner calibration maps the bottom-centre of person boxes (an approximate foot-contact point) into pitch coordinates and carries them across frames using the available translation-only camera estimates; calibration depends on correctly selected pitch corners and does not correct zoom or rotation. The exported CSV can be imported into the tracking-data analyzer, but short-gap tracklet breaks and missing detections remain visible limitations. It does not infer formations directly from uncalibrated full-match footage. The tactical shape analyzer still works from markers a coach places on the board. The tracking-data analyzer reports data coverage by team, including frames with exactly 11 positions, incomplete/overfull frames, ball-position coverage, and explicit, estimated or unlabelled possession. Ball-proximity possession estimates require both teams, a nearest player within 3 m of the ball, and at least 0.75 m separation between the nearest player on each team; contested near-ball frames remain unlabelled and are counted separately. This separation threshold is a conservative geometric heuristic, not a calibrated probability or official possession label. It can estimate formations from frames containing exactly 11 positions per side and group them by possession phase only when an explicit `possession_team` value is supplied or a clearly marked ball-proximity estimate is available. It also renders team positional-occupancy heat maps, team width/depth/spread summaries, and mean nearest-teammate distance as a compactness/spacing indicator, plus player movement summaries. The nearest-teammate metric is a frame-by-frame geometric average, not a tactical judgement or GPS load metric. These are geometric summaries from provider tracking data, not video inference. Detection results can be exported as JSON or CSV for further review. Both exports preserve normalized football role metadata (`person`, `player`, `goalkeeper`, `referee`, or `ball`) separately from the detector class, so future football-specialized checkpoints can retain their role labels through review and downstream processing. The CSV contains one row per detected object with timestamp, frame dimensions, class, role, confidence, and normalized bounding-box coordinates. The current generic COCO model only supplies generic person and sports-ball roles. Coaches can now assign a reviewed Player, Goalkeeper, or Referee role to each provisional tracklet; this is a manual review label, not automatic recognition. Role labels are retained in JSON and CSV detection exports. The detector's browser workflow is covered by mocked tests, but its real-world accuracy and speed have not yet been validated on a permitted match video.

### Tracking data import

The tracking importer accepts CSV with these required columns:

`timestamp,player_id,team,x,y`

An optional jersey or number column can also be included. Coordinates should be normalized to 0–1 or 0–100. Team labels should identify the sides as `home`/`ours`/`team 1`/`team A` and `away`/`opponent`/`team 2`/`team B`; unknown or ambiguous labels are rejected instead of silently assigned to a side. JSON imports can contain player-coordinate records or timestamped frames. Check provider permissions and export documentation before importing third-party data.

For a free, open pitch-space reference dataset, the IDSSE Sportec exporter can download one of seven CC BY 4.0 matches through Kloppy and write the same CSV format. This data contains player/ball coordinates and synchronized match events, but **no video**; it validates tactical tracking-data analysis only, not the camera detector or visual player tracking.

```bash
pip install kloppy
python scripts/export_idsse_tracking_csv.py \\
  --match-id J03WMX --target-fps 5 \\
  --out data/idsse-J03WMX-tracking.csv
```

The CSV can be imported using the existing tracking-data importer. A matching `.metadata.json` sidecar records source, licence, match, teams, sampling rate and export counts. The exporter deliberately leaves `possession_team` blank: Kloppy's current Sportec deserializer maps every raw possession value other than `1` to away, which can mislabel unknown values. The website may add separately marked nearest-player proximity estimates when the ball and both teams are present. Use `--start-seconds` and `--end-seconds` to export a smaller window. The upstream dataset is 25 Hz; the exporter defaults to 5 Hz to keep browser imports manageable. See `docs/SOCCERTRACK-BENCHMARK.md` for the scope and provenance notes.


### Training session planner

The free browser-based session builder creates four editable practice blocks around a selected coaching focus. Source-inspired sessions include four-stage source-specific practice sequences with editable player counts, player locations, movement arrows and detailed coach-editable practice instructions. Changes feed the saved session plan and printable coach copy. It uses local structured templates, not a paid AI service. Coaches can set squad size, goalkeeper numbers, age group, duration, focus, space, intensity, equipment, match-week context and a session outcome. Generated plans include group organization, goalkeeper involvement, area guidance, rules, progressions, regressions, success criteria, work/recovery guidance, coaching questions and age adaptations. The plan includes a schematic step-by-step pitch walkthrough and a print-focused coach plan. Templates are starting points: coaches must adapt dimensions, workload, contact, player readiness and practice design before delivery.

## Data storage and privacy

- The app is a static GitHub Pages site. It has no hosted application database or automatic cross-device synchronization.
- Workspace data is stored in the current browser's local storage. It does not automatically appear on another device or browser profile.
- Export regular workspace backups from **Import & backup**. Keep backup files somewhere secure.
- Player self-assessment answers stay in the player's browser until the player chooses to download and share the response file.
- Imported player responses are stored in the coach's local workspace after import.
- Do not put passwords, access tokens, signed video URLs, or other secrets into notes or exported reports.

## Free deployment and local development

The project is designed to run without paid APIs, paid AI services, subscriptions, or hosted backend services.

To run locally:

```bash
python3 -m http.server 4173
```

Then open http://127.0.0.1:4173/.

The browser smoke tests use Playwright:

```bash
npm install --no-save playwright
npx playwright install --with-deps chromium
node tests/smoke.cjs
```

GitHub Actions validates the application JavaScript, runs the browser workflow tests, and deploys the static site to GitHub Pages when changes are pushed to `main`.

## Project principles

- Keep the platform free to operate.
- Use evidence supplied by coaches or authorized data exports. Do not invent player ratings, opponent tendencies, or video observations.
- Make uncertainty and data limitations visible.
- Keep player, team, and video data under the coach's control.


Video sampling: the browser can extract up to 40 frames per run from a selected clip window. Use 1–4 second intervals on a focused segment for short-gap player tracking; whole-match overview samples remain sparse and are not suitable for continuous identity tracking.


Detection evidence coverage: the video detector reports how many sampled frames contained people and/or a ball, and records per-frame inference failures separately from frames where no target was detected. JSON exports include the same coverage summary and frame-level error details.

Passing-pattern analytics summarize successful player-linked pass tags: most frequent passers and receivers, repeated player connections, phase-of-play and pitch-zone labels, and coach-confirmed versus manually tagged records. A possible short combination is reported only when a later successful pass is tagged within eight seconds, for the same team, and its passer matches the previous receiver. This is a review cue based on event tags, not proof of uninterrupted possession or an automatically detected attacking pattern. Sparse or incomplete tagging can change these summaries.

## Provisional ball movement and pass review
Coach review controls let a reviewer correct the suggested passer and receiver, save that correction, confirm the pass, or reject the suggestion. Only an explicit confirmation creates a `Pass` event in the workspace timeline, with the selected players, timestamp, match selection, and a source marker identifying coach confirmation. Rejected suggestions do not create match events. Review actions are retained in the workspace and included in the JSON detection export. A confirmed event is still only as accurate as the coach's review of the source footage.


After running ball tracing, each provisional ball track includes sampled screen-space movement summaries: cumulative path length, net displacement, observed duration, average speed, largest gap between observations, and a coarse compass direction. Units are percentages of the video frame, not metres, pitch distance, or physical speed. The measurements do not correct for camera zoom, pan, perspective, or changes in frame sampling rate. Gaps and ambiguous detections remain review limitations.

The possible-pass review is deliberately conservative. It only suggests a sequence when adjacent ball observations are close in time, sufficiently confident and unambiguous, and near two different coach-identified players assigned to the same team. Proximity at two sampled instants cannot prove possession, a pass, or the absence of intervening touches. Suggestions are not added to match statistics as confirmed events. Coaches must verify the footage. Sparse samples can miss passes entirely.

## SoccerTrack v2 evaluation data

The project includes a streaming converter for the released SoccerTrack v2 GSR annotations. The source JSON files can be multi-gigabyte COCO-style objects, so do not open them in a text editor or load them into memory as one JSON object. Install the free `ijson` Python package, obtain one match-half GSR JSON file from the official dataset, and convert a short validation window:

```bash
python -m pip install ijson
python scripts/export_soccertrack_gsr_csv.py \
  --input /path/to/128057_1st.json \
  --out ./soccertrack-128057-first-half.csv \
  --fps 25 --stride-frames 5 --max-seconds 30 --left-team home
```

The exporter samples every 5 frames (5 Hz from 25 Hz source data) and defaults to the first 30 seconds. `--left-team` specifies which website side receives source team_side=left; set it separately for each half because left/right can swap at halftime. Import the generated CSV through Video analysis → Provider tracking-data import. Coordinates are normalized to the app's 0–1 pitch map. This validates tracking-data analytics against annotated pitch positions; it does **not** validate the computer-vision detector or image-space tracker.

**Access status:** the public Google Drive mirror used by the held-out MOT notebook did not contain the required MOT annotations for match 128057 when checked on 2026-12-13. The notebook stops rather than substituting GSR image boxes or training labels for held-out MOT ground truth. Use the GSR exporter only when you already have the appropriate GSR file. The canonical Hugging Face route is access-gated; do not share credentials or accept access conditions on the user's behalf.

Dataset attribution: SoccerTrack v2 by Atom Scott, Ikuma Uchida, Kento Kuroda, Yufi Kim, and Keisuke Fujii, licensed CC BY 4.0. Include the dataset link and licence link in any redistributed results or materials, and indicate modifications. The canonical [Hugging Face dataset](https://huggingface.co/datasets/atomscott/soccertrack-v2) is access-gated. Do not proceed through that gate if you do not agree with its conditions; no credentials or acceptance are requested by this project. The full dataset is large, so use only the specific files needed when a permitted public route is available. Do not add dataset videos or annotations to this public application repository.

Build-up and defensive-action analytics separate events explicitly tagged in a Build-up phase from tagged defensive actions such as tackles, interceptions, clearances, blocks, pressures, duels and recoveries. The panel reports build-up pass attempts/completions, tagged zones, defensive action outcomes/types/players, and possible adjacent successful pass pairs where the receiver becomes the next passer within eight seconds in the same team, match and period. These are summaries of coach-entered events, not automatic tactical recognition; missing or inconsistent tags can distort the picture, and the panel does not establish possession continuity or defensive effectiveness on its own.


## Professional session inspiration library

The Training Planner includes a curated library of 25 concepts publicly described by the FIFA Training Centre's Elite practice collection and associated professional-club / national-team features. Each item records its published source and level, a coaching outcome, tags, and an independently authored adult adaptation. Coaches can search and filter the concepts, then adapt one into the local session builder. Each source-inspired session includes four independently authored practice stages and original conceptual pitch diagrams. Coaches can drag players and the ball, edit movement-arrow endpoints, add custom pass/run arrows, add or remove players for either side, and reset each stage's diagram independently. Each practice card shows its stage number and time allocation, with responsive controls and clear editing instructions. Coaches can also customize each stage's title, dimensions, equipment, organization, rules, coaching points, progression, regression and success criteria. Edits are explicitly saved, retained when the session is regenerated, included in the printable coach copy, and stored with the session. A stage reset restores its original conceptual layout. The coach workspace also includes a live pre-session readiness checklist, practice-by-practice completion tracking, observation notes, attendance and actual duration fields, a post-session reflection and next-session priority. The delivery record is saved with the session and can be updated after training. The generated session retains source metadata and a visible provenance note. These are not copies of club session sheets, original diagrams, or downloadable PDFs, and source clubs are not represented as endorsing the adaptations. The source collection is available at [FIFA Training Centre: Elite practices](https://www.fifatrainingcentre.com/en/practice/elite.php). Verify the source page and its terms before reusing any original FIFA or club media. The app stores sessions in the user's browser workspace; export a backup to preserve them.


### Expanded source catalogue (December 2026)

The professional inspiration catalogue now includes 25 independently authored adaptation records, including source-specific examples from Roger Schmidt, Borussia Dortmund U17, Spain U23 Women, Newcastle United U18, NEC Nijmegen U21/U19, Schalke 04 goalkeeper/corner-transition work, and Sydney FC U13, plus a documented Mamelodi Sundowns first-team session adaptation and three further FIFA elite session-plan adaptations covering high regains, team defending and 4-3-3 build-up. These are FIFA-published elite session plans, not claims that each example is an adult club first-team session. Age labels distinguish first-team methodology from academy and national-team examples; no youth source is presented as an adult first-team session. Session durations in the planner are suggested adaptation durations, not claims about the source sessions. Original source pages remain linked. FIFA's downloadable session plans include organisation, explanations, variations and coaching points; do not copy their protected diagrams or PDFs into the app without permission.

## Practice delivery guides and review history

Every generated practice now includes a five-part on-pitch coaching sequence: set the picture, brief the players, observe the first repetitions, coach the key detail, and challenge/transfer the behaviour. Each stage also presents focus-specific non-negotiable coaching points and a clear bridge into the next practice (or a reflection prompt after the final game). The delivery workspace tracks setup readiness and practice completion live, captures stage observations, and records attendance, actual duration, what went well, what needs improving and the next-session priority. Each saved delivery review is retained as a dated history entry on the saved session, so coaches can compare completion, attendance, session duration and reflection notes over repeated deliveries. No countdown timer or session clock is included.

### Player tracking ambiguity review

- Player association now checks the selected one-to-one match against plausible alternative detections for the same track and alternative tracks for the same detection. Close competing costs are recorded as ambiguous rather than treated as clean identity evidence.
- Tracklet quality summaries count ambiguous associations and expose an ambiguity rate; coach review flags identify affected tracklets. This is a review safeguard, not a claim that the correct identity has been recovered. The matching remains provisional and should be checked against source footage, especially during crossings, crowded phases, occlusion, and camera movement.

### Ball tracking ambiguity safeguards

- Ball-track association now checks close alternatives both within the same track's candidate detections and across competing tracks for the same detection. Ambiguous observations are retained with competing-cost evidence and flagged for coach review.
- Ball movement summaries report ambiguous observation counts and rates. Pass-candidate generation already excludes ambiguous ball observations, reducing the chance that uncertain ball identity is presented as a possible pass sequence.

### Tracking-derived tactical sequence shapes

- Tactical sequences built from imported position data now estimate our team's and the opponent's formations independently for each frame when exactly 11 valid positions are available. Each frame records the formation source; if a side lacks sufficient positions, the selected manual formation remains a fallback for our team and the opponent is marked unavailable. Estimates remain coordinate-based and depend on correct team labels and attacking direction.
