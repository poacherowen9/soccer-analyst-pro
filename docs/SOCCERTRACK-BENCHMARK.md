# SoccerTrack v2 benchmark setup

This is the first real-video benchmark target for Soccer Performance Lab's player detector and tracker. It uses the official SoccerTrack v2 videos and MOTChallenge annotations, rather than synthetic detections.

## Access and license

- Dataset: https://huggingface.co/datasets/atomscott/soccertrack-v2
- Dataset documentation and file layout: https://atomscott.github.io/SoccerTrack-v2/
- Dataset license: CC BY 4.0. Attribute Atom Scott et al., link the license, and note modifications.
- The Hugging Face dataset is gated. Sign in, review and accept the dataset conditions, then authenticate with your own Hugging Face account. Do not put an access token in this repository, a manifest, or a commit.
- The full release is about 145 GB. The MOT subset includes paired four-minute clips, so start with one MOT match instead of downloading all full-match footage.

## Get one annotated training match

Install the Hugging Face CLI and authenticate after access has been granted:

```bash
python -m pip install -U huggingface_hub
hf auth login
```

Clone the official SoccerTrack v2 repository, then use its maintained download helper to fetch one training match. M1 (117092) is in the training split:

```bash
git clone https://github.com/AtomScott/SoccerTrack-v2.git
cd SoccerTrack-v2
./scripts/download.sh --dest ./data --match 117092
```

The upstream helper checks authentication and filters by match ID. The MOT subset contains a ground-truth `gt.txt`, a `seqinfo.ini`, and its paired short video clip. Locate the downloaded files rather than assuming a filename:

```bash
find data/mot/117092 -type f
find data -iname '*117092*.mp4'
```

Use the MOT sequence's own paired four-minute clip, not the separate full-half video. The challenge's test matches M7 and M9 (128057 and 132831) are held out. Do not use them to tune tracker parameters.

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
  --out data/benchmark/reference.json
```

Adjust the sequence paths to match the downloaded directory layout. The video sample must begin at the time represented by `--start-frame`. For a later start frame, trim with `-ss start-frame / fps` and use the same start frame in the converter. Confirm the decoded clip frame rate and first-frame alignment before comparing results.

The converter:
- reads the official MOTChallenge `gt.txt` and `seqinfo.ini`;
- selects only class-1 player boxes;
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

## What this benchmark does and does not prove

SoccerTrack v2 uses fixed panoramic full-pitch footage. It is suitable for measuring detection and identity continuity in that camera setup. It does not establish performance on broadcast footage with zooms, pans, replays or cuts. We will need a separate broadcast benchmark before making those claims.

Ground truth is for evaluation only. Do not feed annotation boxes or IDs into the detector/tracker. Keep the benchmark split and model settings in the manifest, and report failures rather than silently dropping difficult frames.


## One-click M1 preparation in Google Colab

A ready-to-run notebook is available at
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

## M1 tracking and identity experiments: 13 December 2026

The following are development results from the M1 training sample. They are useful for choosing the next experiment, but they are **not held-out performance claims** and do not establish generalization to other matches or camera types.

### Tracking baseline comparison

| Experiment | Tracker IDs | Identity switches | Fragmentation | Average identity purity | Decision |
|---|---:|---:|---:|---:|---|
| V6 fair baseline | 36 | 64 | 84 | 78.05% | Retain as the comparison baseline |
| V7 stricter association | 54 | 69 | 84 | 74.04% | Reject; worse switches and purity |
| V8 overlap association |  | 68 |  | 77.72% | Reject; no improvement over V6 |
| V9 ambiguity-aware association | 658 | 510 |  | 43.06% | Reject; severe fragmentation/identity failure |

V6 remains the reference implementation for subsequent controlled comparisons. Do not promote V7, V8 or V9 based on these results. Any new association method must be evaluated on the same frames, annotations, sampling schedule and metric implementation before it can replace V6.

### Appearance and identity-classification findings

- The appearance-weight experiment reported its strongest tested setting at weight 0.15: 90.18% identity purity, 75 switches and 47 fragmentation segments. This was a separate experiment and must not be compared directly with the V6 fair-baseline table unless the exact evaluation inputs and metric definitions are confirmed to be identical.
- The strict temporal player-identity diagnostic achieved 44.24% accuracy (146/330).
- Temporal voting reported 51.05% for a 3-frame window (146/286) and 51.65% for a 5-frame window (125/242). These windows overlap, so the observations are not independent and the higher percentages do not prove reliable player identity.
- Most player crops are extremely small (commonly about 13–23 pixels wide). Similar kits and unreadable jersey numbers limit the visual evidence available to a classifier.
- A checkpoint metadata value of 0.75 is not a substitute for held-out identity accuracy. Use the strict temporal validation result when deciding whether this classifier is ready.

### Current engineering decision

1. Keep V6 as the tracking baseline; do not replace it with V7–V9.
2. Stop tuning the current player-identity classifier on this small M1 sample. Improve crop quality or obtain additional independently labelled matches before another identity-model training cycle.
3. Keep player identity as unknown unless independent evidence supports an assignment. Do not convert a tracklet ID into a real player identity automatically.
4. Prioritize improving track continuity and evaluating ball detection, then pitch calibration. Formation and possession-phase inference should wait until positional coverage and calibration are sufficiently reliable.
5. Preserve a held-out match split for final evaluation. M1 is training data and must not be described as an independent test set.

These results were supplied from the ongoing Colab experiment session. The model checkpoint, video, annotations and other private/runtime artifacts are not stored in this repository.
