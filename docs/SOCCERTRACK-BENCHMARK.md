# SoccerTrack v2 benchmark setup

This document describes the prepared evaluation pipeline. **A real-video MOT benchmark has not yet been completed.** Do not interpret synthetic tests, pitch-space GSR imports, or successful CI as measured detector/tracker accuracy.

## Access, licence and current blocker

- Dataset and official documentation: https://atomscott.github.io/SoccerTrack-v2/
- Canonical dataset card: https://huggingface.co/datasets/atomscott/soccertrack-v2
- The publisher identifies the videos and annotations as CC BY 4.0. Preserve attribution and note modifications when reusing them.
- The canonical Hugging Face file browser is access-gated and asks a signed-in user to agree to share account information. This project does not ask the user to accept that gate, provide credentials, or share a token.
- The public Google Drive mirror was tested from the user's Colab run on 2026-12-13. It returned the raw calibration files for match 128057 but did not contain the required `mot/` annotations. The notebook correctly stops rather than substituting GSR image boxes or training labels for held-out MOT ground truth.
- A secondary public SoccerTrack Challenge folder is inventoried only. The published challenge rules identify its bounding-box files as training-set data, so they are not treated as held-out 128057 ground truth.
- Therefore the current benchmark status is **blocked on a publicly accessible, correctly paired video and MOT annotation set**. The code is prepared, but no visual MOT score is claimed.

The remaining sections are reproducible pipeline instructions for a future copy of a sequence whose access and licence have already been independently confirmed. They are not a request to enter an access gate or download restricted material.

## Make a short, aligned clip

The converter reads the MOT sequence's frame rate and dimensions from `seqinfo.ini`. SoccerTrack v2 M1 annotations are zero-based. For a 25 fps sequence, a 10-second sample at five samples per second uses source frames 0, 5, 10, ... 245. This gives timestamps 0 through 9.8 seconds relative to the start of the paired MOT clip.

Set `MOT_CLIP` to the paired four-minute MP4 found above, then create a ten-second video sample and its ground truth:

```bash
MOT_CLIP="/path/to/the/paired/117092/MOT/clip.mp4"
ffmpeg -i "$MOT_CLIP" -ss 0 -t 10 -an -c:v libx264 -preset veryfast -crf 23 data/benchmark/clip.mp4
python /path/to/soccer-analyst-pro/scripts/prepare_soccertrack_benchmark.py \
  --gt data/mot/117092/gt/gt.txt \
  --seqinfo data/mot/117092/seqinfo.ini \
  --start-frame 0 --end-frame 249 --stride 5 \
  --source-name "SoccerTrack v2 MOTChallenge annotations" --license "CC BY 4.0" \
  --out data/benchmark/reference.json
```

Adjust the sequence paths to match the downloaded directory layout. The video sample must begin at the time represented by `--start-frame`. For a later start frame, trim with `-ss start-frame / fps` and use the same start frame in the converter. Confirm the decoded clip frame rate and first-frame alignment before comparing results.

The converter:
- reads the official MOTChallenge `gt.txt` and `seqinfo.ini`;
- selects class-1 player boxes by default, with `--class-id` to target a different class or `--class-id -1` to retain all classes;
- converts pixel boxes to 0–100 percentage coordinates;
- preserves ground-truth player track IDs;
- emits relative timestamps and empty frames where no player box is annotated;
- clips boxes to image boundaries and rejects malformed input.

Run it with `python scripts/prepare_soccertrack_benchmark.py --help` for all options.

## Evaluate

1. Open the short clip in Soccer Performance Lab and run the browser detector/tracker.
2. Use the exact same sampling timestamps as the generated reference. At 25 fps with stride 5, the reference timestamps are 0, 0.2, 0.4, ... 9.8 seconds.
3. Export the app's frame-detection JSON.
4. Put the reference and prediction JSON files beside a local evaluation manifest. Follow the manifest schema in `scripts/evaluate_video_tracking.py`; set the match split to `train`, record the video SHA-256, app/model/runtime revisions and dataset revision, and keep the manifest local.
5. Run `python scripts/evaluate_video_tracking.py path/to/manifest.json`.

The report includes person/ball precision and recall, IDF1, ID switches, fragmentations, and tracklet-ID coverage. A valid comparison requires identical ordered timestamps and the same video frames. Do not compare a tracker run on a different crop, resize, or sample schedule.

The MOTChallenge converter is format-generic despite its historical SoccerTrack filename. It accepts any sequence with a standard `gt.txt` and `seqinfo.ini`. Its defaults are deliberately neutral (`MOTChallenge annotations`, license `Unspecified`) so it never assigns an unverified license to an unfamiliar dataset. For SoccerTrack v2, explicitly pass `--source-name "SoccerTrack v2 MOTChallenge annotations" --license "CC BY 4.0"`; the 128057 Colab notebook already records those verified values in its output. For a future dataset whose rights are not verified, leave the license as `Unspecified` and do not treat technical compatibility or public download access as permission to use the data.



## Confidence-threshold calibration

After exporting a browser detection JSON, compare confidence cutoffs against the same labeled reference without rerunning inference:

```bash
python scripts/sweep_detection_thresholds.py \
  path/to/reference.json path/to/predictions.json \
  --thresholds 0.10,0.20,0.30,0.35,0.40,0.50,0.60,0.70,0.80,0.90 \
  --iou 0.5 --out path/to/threshold-sweep.json
```

The sweep reports person and sports-ball precision, recall and F1 alongside IDF1, identity switches, fragmentations and tracklet-ID coverage. It filters the saved detections by their recorded confidence; it does not rerun the model or repair missed detections and identity switches. Use it to inspect the precision/recall trade-off on a development/validation match, then rerun inference at a selected threshold before producing a final benchmark export. Do not tune against held-out test matches. Keep the original export unchanged.


## Per-player tracking diagnostics

To inspect which annotated players are missed or assigned inconsistent tracklets, run the per-player diagnostic on the same aligned reference and browser prediction export:

```bash
python scripts/diagnose_player_tracking.py \
  path/to/reference.json path/to/predictions.json \
  --iou 0.5 --out path/to/player-diagnostics.json
```

The output reports, for each reference player ID, total annotated observations, successfully evaluated reference observations, detection recall over successfully evaluated frames, the share of matched detections that carry a tracklet ID, the number of distinct tracklet IDs, dominant-tracklet purity, identity switches between adjacent successfully evaluated frames, and fragmentation after a missed visible observation. Players are only counted as missed on timestamps where they appear in the reference annotations. This avoids treating a player who is legitimately outside the annotated frame as a tracking failure. A failed inference frame is excluded from detection-recall denominators, resets tracking continuity to match the main evaluator, and is not counted as a fragmentation.

Use this as a diagnostic, not as proof of a real player's identity. The reference IDs are ground-truth annotation labels; they are never supplied to the detector or tracker. Results are only comparable when the reference and prediction exports have identical ordered timestamps and use the same frames. The tool requires the version 1 Soccer Performance Lab frame-detection export.



## Browser track-assignment safeguard

The browser tracklet matcher uses a global one-to-one assignment with explicit dummy rows and columns for unmatched detections and tracks. This matters when players overlap or several detections are plausible: the solver must be able to leave a track unmatched rather than force a weak match that steals a better detection from another track. A browser smoke regression test covers a case where the optimal decision is one strong match plus one unmatched track.

This is a correctness safeguard, not a measured accuracy gain. Its effect on identity switches and fragmentation must still be measured on held-out annotated match footage.

## Experimental motion-predictive tracker

The local baseline can now run either the original greedy one-frame association or an opt-in motion-predictive global-assignment tracker:

```bash
python scripts/run_local_detection_baseline.py \
  --video path/to/clip.mp4 \
  --reference path/to/reference.json \
  --out path/to/motion-predictions.json \
  --tracker motion --max-age 2
```

The experimental tracker predicts each track's next box using its recent centre velocity, scores all detection-to-track candidates, and uses one-to-one global assignment. Candidate edges below the configured acceptance threshold are removed before global assignment, so multiple weak candidates cannot displace a valid match and then be rejected afterward. Zero-score edges always remain unmatched, even when the minimum threshold is configured as zero. It can retain unmatched tracks briefly to bridge short occlusions. The default remains `--tracker greedy` so existing baseline results are reproducible.

This is an algorithm experiment, not a verified accuracy improvement. Compare both exports against the exact same annotated timestamps with the evaluator, record all settings, and repeat across multiple matches before selecting a default. Motion prediction can still fail during abrupt direction changes, camera motion, dense overlaps, or long occlusions. Do not interpret tracklet IDs as player identities.

## Public supplementary footage: MUVY

SoccerTrack v2 is the primary full-pitch tracking benchmark. Its Hugging Face release is gated, but the official project page also provides a public Google Drive mirror under the dataset's CC BY 4.0 license. No Hugging Face login, NDA, or access application is needed for the public mirror. Download only the held-out match and its annotations instead of the full dataset:

- Official project page and public Google Drive mirror: https://atomscott.github.io/SoccerTrack-v2/
- Direct public Google Drive folder: https://drive.google.com/drive/folders/1N2Qx2qkFgRtpbHitl2Vh6sLVYGgqkWwn?usp=sharing
- Dataset license: CC BY 4.0, with attribution required.
- The downloader lists the public folder and selects only the requested match files:

```bash
python scripts/download_soccertrack_drive_match.py \
  --match 117093 --out data/soccertrack-v2 \
  --assets video mot gsr bas --dry-run
```

Remove `--dry-run` to download those selected files. The default match is 128057, the validated held-out MOT test match used by the Colab notebook. The helper uses the public Drive folder and does not request credentials. The notebook downloads raw calibration inputs and only the first-half MOT sequence. Match 117093 is in the GSR/BAS development population, not the MOT test split. The official project page notes that the Drive mirror can lag behind the canonical Hugging Face release. If the mirror does not list `raw/128057` or `mot/128057_1st`, the downloader reports the missing asset categories and selected paths, then stops before claiming a benchmark is available. This is a dataset-mirror limitation, not a Colab configuration problem. Do not replace the missing MOT reference with GSR `bbox_image` boxes: the SoccerTrack v2 maintainers explicitly state that image-space MOT scoring must use the MOT annotations.

MUVY remains a supplementary detection-only stress test for varied spectator camera angles:

- Dataset record: https://zenodo.org/records/13883315
- Project page and download instructions: https://swperfi-project.github.io/Pages-dev/MuvyDataset-page/
- Dataset article and data description: https://doi.org/10.1016/j.dib.2026.113003
- License: the dataset article is CC BY 4.0; the videos originate from Creative Commons-licensed YouTube recordings. Preserve each recording's source metadata and follow the applicable source-video license and YouTube terms. Do not redistribute recordings independently of their terms.
- The 2026 dataset description reports 35 soccer recordings across 8 events, approximately 39 minutes 48 seconds of soccer footage, and frame-level player, goalkeeper, referee and sports-ball boxes. The full multi-sport archive is about 7.2 GB.
- MUVY is spectator-shot, multi-view footage with camera movement, zoom, occlusion and variable resolution. It is useful as a supplementary robustness test for detection across different camera angles, not as a full-match tactical benchmark.
- Important annotation limitation: MUVY boxes were generated by YOLO-World and then manually reviewed. The authors did not report inter-annotator agreement or correction rates. Treat its labels as silver-standard references, not independent gold ground truth. It does not provide persistent player identities, so do not report IDF1, identity switches, or player re-identification from MUVY.

After downloading and extracting the soccer subset from Zenodo, each camera directory should contain `video_info.txt`, `detections_info.txt`, and an `img/` directory of six-digit JPG frame names. MUVY's annotation format uses multiword labels such as `person playing` and `sports ball`; the parser normalizes these along with `player`, `goalkeeper`, and `referee`.

For a sampled-frame inference run using the local, generic COCO Faster R-CNN baseline:

```bash
python scripts/run_muvy_detection_baseline.py \
  --video-info /path/to/cam_01/video_info.txt \
  --annotations /path/to/cam_01/detections_info.txt \
  --images /path/to/cam_01/img \
  --out /path/to/cam_01/predictions.json \
  --stride 5 --confidence 0.35
```

Then score those predictions against the same MUVY camera annotations:

```bash
python scripts/evaluate_muvy_detections.py \
  --video-info /path/to/cam_01/video_info.txt \
  --annotations /path/to/cam_01/detections_info.txt \
  --predictions /path/to/cam_01/predictions.json \
  --stride 5 --iou 0.5
```

The inference script reads extracted frames directly, so the MP4 does not need to be opened for this detection-only test. It downloads the standard torchvision COCO weights on first run and performs inference locally. It does not assign or evaluate persistent identities.

For the SoccerTrack held-out MOT test, the user's locally trained YOLO checkpoint can also be evaluated without uploading it:

```bash
pip install ultralytics
python scripts/run_ultralytics_detection_baseline.py \
  --weights /path/to/player_detector_v1/weights/best.pt \
  --video /path/to/117093.mp4 \
  --reference /path/to/117093_reference.json \
  --out /path/to/117093_yolo_predictions.json \
  --confidence 0.25 --imgsz 1280 --tracker motion --max-age 2
```

The runner maps YOLO class names such as `player`, `goalkeeper`, `referee`, and `sports ball` to the evaluator's person/ball labels, and records a SHA-256 digest of the local checkpoint. Unmapped classes are omitted. A player-only checkpoint cannot produce ball detections; its ball metrics will correctly reflect that limitation.

The evaluator checks frame timing and reports detection-only person-like (person playing/player + goalkeeper + referee) and ball precision/recall/F1:

```bash
python scripts/evaluate_muvy_detections.py \
  --video-info /path/to/cam_01/video_info.txt \
  --annotations /path/to/cam_01/detections_info.txt \
  --predictions /path/to/cam_01/app-predictions.json \
  --stride 5 --iou 0.5
```

The prediction export must use the same video and sampled timestamps. `--stride 5` evaluates every fifth source frame, starting with frame 1. MUVY evaluation is separate from the SoccerTrack MOT evaluator and intentionally omits all identity metrics.

For the SoccerTrack MOT converter, MOT frame IDs are normally 1-indexed while OpenCV video frame indexes are 0-indexed. The converter detects a zero-based sequence when the first annotated frame is frame 0, maps annotation frame IDs to zero-based `sourceFrame` values, and supports `--frame-index-base 0|1` when a sequence begins after frame 0 and automatic inference is ambiguous. MOT rows with `conf=0` are preserved as ignore regions; unmatched predictions substantially covered by those regions are excluded from false-positive and ID-false-positive counts, while ignored boxes do not count as missed players.

## What this benchmark does and does not prove

SoccerTrack v2 uses fixed panoramic full-pitch footage. It is suitable for measuring detection and identity continuity in that camera setup. It does not establish performance on broadcast footage with zooms, pans, replays or cuts. We will need a separate broadcast benchmark before making those claims.

Ground truth is for evaluation only. Do not feed annotation boxes or IDs into the detector/tracker. Keep the benchmark split and model settings in the manifest, and report failures rather than silently dropping difficult frames.


## One-click held-out match preparation in Google Colab

A no-login notebook for the official held-out sequence `128057_1st` is available at
`notebooks/soccertrack_v2_heldout_128057_colab.ipynb`. It downloads raw calibration inputs + the first-half MOT annotations, trims the raw panorama with the official padding metadata, regenerates the official fisheye remap, validates FPS/dimensions against `seqinfo.ini`, and compares greedy, motion, and ByteTrack on a 30-second sample. Match 132831 is excluded until its documented calibration/ground-truth issue is resolved. No Hugging Face token or NDA is required. It keeps footage and outputs in the temporary Colab runtime and does not upload them.

## Legacy M1 preparation in Google Colab

The original M1 notebook remains available at
[`notebooks/soccertrack_v2_m1_colab.ipynb`](../notebooks/soccertrack_v2_m1_colab.ipynb).
To open it in Google Colab, use:

`https://colab.research.google.com/github/poacherowen9/soccer-analyst-pro/blob/main/notebooks/soccertrack_v2_m1_colab.ipynb`

1. Open the notebook and choose **Runtime → Run all**.
2. When the Hugging Face login prompt appears, authorize with your own account in the notebook's private prompt. Never paste a token into chat, a notebook cell, or this repository.
3. The notebook lists the M1 annotation and paired MOT clip candidates before downloading. It deliberately stops if it cannot identify a clip under `mot/clips/`; it will not substitute an unpaired panorama video.
4. It downloads only the selected M1 annotation and short paired clip, creates `seqinfo.ini` from the video's measured frame rate and dimensions, and checks that the annotation frame range fits the clip.
5. It prepares a 10-second sample and matching ground-truth JSON, then prints file hashes and a preparation summary.

The notebook uses the temporary Colab runtime. It does not commit, upload, or publish the gated footage, annotation, or access token. It samples at five frames per second, runs a free local torchvision Faster R-CNN MobileNetV3 COCO baseline for people and sports balls, applies provisional IoU/centre-distance tracklet association, and evaluates the predictions against the matching reference timestamps. The first detector run downloads the public model weights into the Colab runtime. The model is generic rather than soccer-specialist; its scores are a baseline, not a claim of production tracking accuracy. M1 is training data, so these measurements are development diagnostics only.

M1 is a training match. Keep M7 and M9 held out for final evaluation; do not tune detector thresholds against the held-out test split.

## Other public soccer tracking datasets reviewed

### SoccerNet Tracking 2023

The official SoccerNet development kit documents the tracking annotations as ten-column CSV/MOT-style records (frame, track ID, bounding box, confidence, and reserved fields). Its current downloader marks the `train`, `test`, and `challenge` archives in `SoccerNet/SN-Tracking-2023` as public, but routes test/challenge ground-truth label archives to the private `SoccerNet/SN-GroundTruth` repository. The raw single-camera tracking video repository is separately listed as gated. Therefore:

- Public train-split annotations can support development-only association experiments if the downloaded archive contains the corresponding annotated sequences.
- They are not a held-out test result, and we must not report them as such.
- The private test/challenge labels and gated raw-video repository are not part of this project's no-NDA workflow.
- The official kit describes a pure-association task using ground-truth detections, which is useful for isolating association quality from detector quality. Any such result must be labelled as GT-detection association, not end-to-end tracking.

Sources: https://github.com/SoccerNet/sn-tracking and https://github.com/SoccerNet/SoccerNet/blob/main/SoccerNet/Downloader.py.

### TeamTrack

TeamTrack offers soccer top-view and side-view sequences with persistent IDs and MOT-format annotations, but its public repository's MIT license is a software license. The repository does not identify a separate dataset license for the videos and annotations. We therefore do not download, redistribute, or use TeamTrack as a benchmark until the dataset rights are clarified by its authors. The dataset's size and format make it a strong candidate if that permission becomes explicit.

Source: https://github.com/AtomScott/TeamTrack.


## Synthetic tracker stress testing

A reproducible perturbation harness compares greedy and motion-predictive association on the same manually annotated player boxes without requiring another video dataset:

```bash
python scripts/synthetic_tracker_stress_test.py \
  --reference path/to/reference.json \
  --out path/to/synthetic-stress-report.json \
  --seeds 0,1,2,3,4 --iou 0.5 --max-age 2
```

The runner creates mild, moderate and severe scenarios with controlled missed detections, normalized box-coordinate jitter and false positives. Each scenario is repeated with fixed random seeds and evaluated using the existing tracking evaluator. It reports person precision/recall, IDF1, identity switches and fragmentations for both association methods. The original reference is not modified, and the report includes every per-seed result as well as scenario means.

**Interpretation boundary:** these are synthetic association stress tests, not detector evaluations, not independent validation, and not real-footage accuracy claims. The synthetic detections start from the reference boxes, so they cannot reveal detector domain shift, missed small players, camera motion, broadcast cuts, or annotation bias. Use the harness to find algorithm weaknesses and regressions; only manually reviewed, held-out real match footage can support a real-world accuracy claim. The greedy tracker remains the browser/default baseline until that evidence exists.

The public SoccerNet tracking benchmark remains a potential source of additional football-specific association evaluation, but its official documentation distinguishes public tracking annotations from gated raw tracking video. Do not claim a complete video-based benchmark can be run without the required footage or access. The official tracking README describes MOT-style 10-column CSV annotations and separate train/test/challenge splits. <https://github.com/SoccerNet/sn-tracking> <https://www.soccer-net.org/data>


## Held-out MOT match selection correction

The earlier Colab benchmark incorrectly requested match **117093** for MOT evaluation. That match is in the dataset's GSR/BAS development population, not the official MOT held-out test split, so the public mirror correctly had no matching MOT sequence for that request. Do not keep retrying 117093 for MOT.

The official `baselines/mot/config.yaml` defines the held-out MOT sequences as `128057_1st`, `128057_2nd`, `132831_1st`, and `132831_2nd`. The Colab notebook now uses match `128057` only, downloads raw calibration inputs + MOT assets, trims the first half using `padding_info.csv`, regenerates the official fisheye remap, and initially evaluates a 30-second first-half sample. Match `132831` is deliberately excluded because the maintainers document transposed keypoints and calibration/ground-truth contamination that still requires validation. The downloader now recognizes the actual per-half folder names (`mot/128057_1st`, `mot/128057_2nd`, etc.). This also avoids downloading the much larger GSR/BAS assets when they are not needed for image-space MOT scoring.

This corrects the source-selection error; it does **not** mean the Google Drive mirror has been verified to contain either test match. If match 128057's raw calibration inputs or MOT annotations are absent from the public mirror, stop and report that source limitation rather than falling back to GSR `bbox_image` as MOT ground truth or requesting the user's acceptance of an NDA. The official SoccerTrack v2 page identifies Google Drive as a mirror that may lag the canonical gated Hugging Face source. The user has explicitly declined NDA access, so the workflow must stay on public no-NDA sources.

Official references:
- https://github.com/AtomScott/SoccerTrack-v2/blob/main/baselines/mot/config.yaml
- https://github.com/AtomScott/SoccerTrack-v2/blob/main/docs/format-mot.md
- https://atomscott.github.io/SoccerTrack-v2/


## ByteTrack comparison

The local Ultralytics runner now supports three association modes when a local YOLO checkpoint is available:

- `greedy`: existing one-frame IoU/centre-distance association.
- `motion`: experimental constant-velocity prediction with global assignment.
- `bytetrack`: Ultralytics' maintained ByteTrack implementation using its bundled `bytetrack.yaml`, with persistent tracker state across the same sampled frames.

ByteTrack is included because the official SoccerTrack v2 MOT baseline uses ByteTrack for its test halves. This makes it a useful external baseline alongside the two project-specific methods. The notebook runs all three modes for a custom YOLO checkpoint; if the generic torchvision fallback is used, it compares greedy and motion only because that runner does not implement ByteTrack. This is an additional candidate, not an assumed winner. Compare all methods on the same detector, frame samples, and held-out reference before changing any default.



**ByteTrack confidence handling:** the Colab comparison uses a shared 0.10 detector confidence floor for the custom YOLO runs, allowing ByteTrack's second-stage low-score association to see candidate boxes. The bundled `bytetrack.yaml` then applies its own high/low track thresholds. Greedy and motion receive the same candidate detections; ByteTrack can suppress boxes that do not become active tracks, so its detection precision/recall may differ. Interpret identity metrics separately and do not select a winner from one 10-second sample.


### TeamTrack public download route and licensing check

A further source check found that the official TeamTrack project page links both a public Google Drive folder and the Kaggle dataset. The repository README says the release includes MOTChallenge-format video/annotation sequences under `teamtrack-mot`, including `soccer_side` and `soccer_top`. Its public project page reports 4,374,900 boxes across soccer, basketball, and handball. The existing MOT converter/evaluator can consume a sequence once its `gt.txt`, `seqinfo.ini`, and video are locally available.

However, the repository's root `LICENSE` is the software license and does not itself establish the rights for the dataset media/annotations. A public Zenodo record (DOI `10.5281/zenodo.8303931`) lists a CC BY 4.0 license and contains soccer archives, but it is titled "TeamTrack Dataset Anonymous Upload", lists the creator as Anonymous, and describes itself as a temporary re-upload. That is not strong enough provenance to override the missing dataset-specific license statement in the official repository.

Therefore TeamTrack is now a **publicly downloadable candidate with unresolved dataset-rights provenance**, not an approved benchmark source for this project. Do not download it into the benchmark pipeline, redistribute it, or claim CC BY rights until the original dataset authors confirm the dataset license or the official Kaggle/Drive metadata provides a clear dataset-specific license. This avoids mistaking the MIT code license for a video/data license.

Sources:
- Official project page (dataset size, download links, benchmark): https://atomscott.github.io/TeamTrack/
- Official repository README (MOTChallenge layout): https://github.com/AtomScott/TeamTrack
- Zenodo mirror (CC BY 4.0 metadata, anonymous creator): https://zenodo.org/records/8303931


## Video decoding performance

Both local inference runners now use a shared sequential frame reader. For regularly sampled frames (such as 5 fps from 25 fps footage), it decodes and discards intervening frames rather than issuing a random seek for every sample. It seeks only when a requested source frame moves backward. This reduces repeated decoder repositioning and makes longer match evaluation more practical without changing the sampled frames or inference results. Unit tests cover forward decoding, backward seeks, end-of-video handling, and invalid indexes.


## MOT image-space calibration alignment

The official `baselines/mot/config.yaml` explicitly requires the **calibrated (undistorted) panorama** for MOT inference. Raw fisheye MP4 frames are not in the same coordinate space as the released MOT ground-truth boxes. Scoring raw-frame detections against calibrated GT would be invalid.

The held-out notebook therefore downloads only `raw/<match>` and `mot/<match>_1st`, then:

1. Uses the official `padding_info.csv` fields (`Padding`, `Start Match Time`, `End Match Time`) and the same ffmpeg stream-copy trim window as SoccerTrack v2 to create the first-half video.
2. Fits the released fisheye calibration from `<match>_keypoints.json` using the same OpenCV flags and `balance=1`, input-sized output map as `src/calibration/generate_calibration_mappings.py`.
3. Saves `mapx.npy` and `mapy.npy`; both local inference runners apply `cv2.remap` to sampled frames before resizing/detection, so predictions are in calibrated image coordinates.
4. Rejects calibration RMS above 50 px, an undistorted pitch spanning less than 35% of frame width, or fewer than 95% of keypoints inside the output canvas. It also checks video dimensions and FPS against the MOT `seqinfo.ini`.

The calibration findings document reports a healthy 9.27 px RMS and ~71% frame-width pitch spread for match 128057. Match 132831 is excluded from this first benchmark: its pitch keypoint annotations contain two transposed image coordinates, and the maintainers note that its derived labels still need validation/regeneration. Do not use 132831 as a fallback until its MOT ground truth is confirmed to match corrected calibration.

References:
- https://github.com/AtomScott/SoccerTrack-v2/blob/main/baselines/mot/config.yaml
- https://github.com/AtomScott/SoccerTrack-v2/blob/main/src/calibration/generate_calibration_mappings.py
- https://github.com/AtomScott/SoccerTrack-v2/blob/main/docs/calibration-findings.md
- https://github.com/AtomScott/SoccerTrack-v2/blob/main/data_corrections/README.md


**ByteTrack frame-rate adjustment:** the official Ultralytics `bytetrack.yaml` defaults to `track_buffer: 30` frames. The held-out notebook samples at 5 fps, not the original 25 fps, so it writes a local tracker config with `track_buffer: 6` to preserve approximately the same 1.2-second lost-track window. High/low confidence and match thresholds remain at the official defaults. The local YOLO runner accepts `--tracker-config` so the adjusted setting is explicit and reproducible.


## Optional GSR-to-tactical-analyzer export

MOT ground truth validates image-space detection and identity association. Separately, the GSR annotations contain pitch-space player positions, stable player IDs, jersey numbers, roles and team-side labels. The new `scripts/export_soccertrack_gsr_csv.py` streams the actual released COCO-style GSR JSON with `ijson` and exports a compact CSV accepted by the website's **tracking-data CSV import**. It uses `bbox_pitch.x_bottom_middle/y_bottom_middle` (not `bbox_image`) and maps the 105m × 68m centre-origin pitch coordinates into the website's portrait pitch coordinate system as normalized 0..1 values.

Example for one first-half GSR file:

```bash
python scripts/download_soccertrack_drive_match.py --match 128057 --assets gsr --half first --out data/soccertrack-v2
pip install ijson
GSR_FILE=$(find data/soccertrack-v2 -type f -iname '128057_1st.json' -print -quit)
python scripts/export_soccertrack_gsr_csv.py \
  --input "$GSR_FILE" \
  --out data/soccertrack-128057-first-half-tracking.csv \
  --fps 25 --stride-frames 5 --max-seconds 30 --left-team home
```

The output can be imported into the live website's tracking-data analyzer. The exporter emits normalized 0..1 coordinates so the website importer scales them consistently, and omits out-of-pitch positions because the importer clips normalized coordinates to the pitch boundary. It labels the released GSR `attributes.team=left` (or documented `team_side=left`) as home and right as away by default; use `--left-team away` to swap them so the website treats the desired side as "our team". The UI's attacking-direction selector remains available. Player/goalkeeper positions and ball positions are exported when present; referees and non-pitch annotations are excluded. Possession labels are not invented. If ball annotations are present, the website may produce its separately marked cautious nearest-player estimates.

This is a **tactical-analysis reference export**, not a detector output and not an image-space MOT score. The GSR release has documented schema divergences: COCO object layout, string/prefixed image IDs, nested attributes, and a degenerate left/middle/right pitch triplet. The exporter handles the documented released fields and streams the multi-gigabyte annotation file rather than loading it all into memory. It downloads only the requested half to avoid the second large JSON file.





## Open IDSSE/Sportec tracking-data reference

The IDSSE Sportec dataset provides seven complete 2022/23 Bundesliga matches of optical player-and-ball tracking plus synchronized event data. Its published dataset licence is CC BY 4.0. It does not include video, so it is **not** a detector/MOT benchmark and must not be used to claim visual detection or identity-tracking accuracy. It is suitable as an independent pitch-space reference for checking the website's formation, spacing, positional-occupancy and possession-handling logic against known player coordinates. The paper itself describes the data as complementary and notes the absence of video.

Kloppy's official Sportec loader exposes the seven matches and supports selecting a sample rate and metric coordinate system. The new `scripts/export_idsse_tracking_csv.py` uses that loader, maps Kloppy's centre-origin, x=length/y=width metric tracking coordinates into the website's normalized portrait-pitch coordinates, and preserves provider player IDs, jersey numbers and home/away sides. It deliberately leaves `possession_team` blank. Inspection of Kloppy's Sportec deserializer showed that raw possession value `1` maps to home and every other value maps to away, so an unknown or missing source value can be misrepresented as away. The website may instead add separately labelled proximity estimates where its evidence rules are met. The exporter also writes a provenance sidecar. No video, player identity inference, or event-to-video synchronization is fabricated.

Example:

```bash
pip install kloppy
python scripts/export_idsse_tracking_csv.py \\
  --match-id J03WMX --target-fps 5 \\
  --out data/idsse-J03WMX-tracking.csv
```

Use `--start-seconds 0 --end-seconds 120` for a two-minute sample. Import the resulting CSV through the existing tracking-data importer. Compare only pitch-space outputs that the dataset actually supplies; the source's official event logs may support a separate event-analysis adapter later, but this exporter does not import events.

Source: https://huggingface.co/datasets/pysport/idsse-data and Bassek et al. (2025), https://doi.org/10.1038/s41597-025-04505-y. Kloppy loading and coordinate/export documentation: https://kloppy.pysport.org/user-guide/loading-data/sportec/ and https://kloppy.pysport.org/user-guide/exporting-data/dataframes/.

## MOT data access status (2026-12-13)

A fresh check of the canonical Hugging Face dataset page confirms that it contains a `mot/` folder with curated bounding-box annotations and paired clips, and that match `128057` is an official test-split match. However, the Hugging Face file browser is gated: it explicitly requires a user to log in and agree to share Hugging Face account information before files can be accessed. This project will not bypass that gate, request credentials, or ask the user to accept terms they have not approved. The public Google Drive mirror remains incomplete for `mot/128057_1st`, as verified by the user's Colab run.

The separate SoccerTrack Challenge 2025 page links a second public Google Drive folder, but its published rules describe bounding-box files as **training-set only**. It therefore cannot be represented as a source of held-out test ground truth for `128057` without verifying the actual file listing and annotation split. It is a possible development-data source, not a replacement for the held-out benchmark.

- Canonical dataset page: https://huggingface.co/datasets/atomscott/soccertrack-v2 (gated file access; no anonymous download assumed).
- Challenge page and separate Drive folder: https://sites.google.com/g.sp.m.is.nagoya-u.ac.jp/stc2025 (training-set boxes only according to the published page).
- The challenge folder is https://drive.google.com/drive/folders/1_o78gcL4j0xHxbRjSR1Evs4VLXCr2ncD?usp=drive_link.

The official Hugging Face page is **not an NDA-gated research dataset** according to its visible dataset card, but it does require a signed-in user to agree to share Hugging Face account information before accessing files. This project does not request or store credentials, and the user has not authorized accepting that access prompt. The public Drive mirror is still the no-login route we prefer, but its MOT folder was missing in the user's actual run.

### Other MOT dataset candidates

**TeamTrack** is a promising full-pitch alternative: its official repository describes over four million annotated bounding boxes with persistent IDs, MOT-format sequences, and train/validation/test folders. However, the repository's visible MIT license covers the code, not explicitly the video and annotation data. The official project page links to the creator-owned Kaggle listing `atomscott/teamtrack`; a public clarification issue reports Kaggle v6 as MIT-licensed and identifies a paired `soccer_side/test` sequence with `img1.mp4`, `gt/gt.txt`, and `seqinfo.ini`. This is a materially better route than the anonymous Zenodo mirror: Kaggle public dataset downloads are available without credentials, and KaggleHub 1.0.3 supports downloading a single directory. The dataset author has not yet answered whether the Kaggle MIT declaration explicitly covers both the video and annotations, nor whether v6 train/validation/test splits are grouped by parent match. Accordingly, this is a **provisional internal evaluation candidate**, not a cleared training source or a basis for match-level generalisation claims. Do not redistribute the source video. A new notebook, `notebooks/teamtrack_kaggle_v6_soccer_side_test_colab.ipynb`, downloads only the reported 30-second test sequence, validates video/seqinfo/GT alignment, converts the ten-column MOT rows, and compares greedy, motion, and ByteTrack using the existing local checkpoint. It is prepared but has not yet been executed against the live Kaggle files, so no benchmark score is claimed. The generic MOT converter already supports the TeamTrack ten-column rows whose final three fields are `-1` placeholders. References: https://atomscott.github.io/TeamTrack/, https://github.com/AtomScott/TeamTrack/issues/7, https://www.kaggle.com/datasets/atomscott/teamtrack, https://zenodo.org/records/8303931, and https://github.com/Kaggle/kagglehub.

**SoccerTrack Challenge 2025** provides another public Drive mirror for SoccerTrack v2, but its published rules explicitly say the MOT bounding boxes are for the training set only. Those labels may eventually support detector training or development experiments, but they cannot validate held-out test accuracy. The challenge also has competition registration and no-private-sharing rules; this project will not enter the competition or assume those participant terms apply to independent use. Official references: https://sites.google.com/g.sp.m.is.nagoya-u.ac.jp/stc2025 and https://github.com/open-starlab/STC-2025.

**SportsMOT** is a relevant broadcast-style multi-sport benchmark with football clips, but the official repository explicitly limits use to users accepting the competition terms, prohibits redistribution without written permission, and licenses the dataset CC BY-NC 4.0. It therefore is not an appropriate default source for this project, which should avoid competition registration and preserve the option of commercial use. Official terms: https://github.com/MCG-NJU/SportsMOT.

**SoccerNet-Tracking** is an excellent domain match and includes 200 annotated 30-second clips plus a complete annotated half across 12 games. However, its official data page says some protected-video datasets require accepting the SoccerNet NDA, and the raw single-camera tracking video dataset is explicitly marked gated. Since the user has ruled out NDA-based access, do not request or use the gated video. The public annotation package alone is not sufficient for end-to-end detection evaluation without the corresponding video. Official references: https://www.soccer-net.org/tasks/tracking, https://www.soccer-net.org/data, https://huggingface.co/datasets/SoccerNet/SoccerNet-Tracking-RAW-Video.


Until a public, no-login held-out MOT annotation source with clear data rights is verified, do not report MOT scores for `128057`. Keep the existing notebook's fail-fast behavior. GSR remains a separate pitch-space tactical reference and is not a substitute for image-space MOT boxes.
