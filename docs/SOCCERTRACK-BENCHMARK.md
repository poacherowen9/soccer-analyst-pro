# SoccerTrack v2 benchmark setup

This is the first real-video benchmark target for Soccer Performance Lab's player detector and tracker. It uses the official SoccerTrack v2 videos and MOTChallenge annotations, rather than synthetic detections.

## Access and license

- Dataset: https://huggingface.co/datasets/atomscott/soccertrack-v2
- Dataset documentation and file layout: https://atomscott.github.io/SoccerTrack-v2/
- Dataset license: CC BY 4.0. Attribute Atom Scott et al., link the license, and note modifications.
- The Hugging Face dataset is gated. Request access on its dataset page and authenticate with your own Hugging Face account. Do not put an access token in this repository, a manifest, or a commit.
- The release is large (the complete collection is about 145 GB). Do not download all matches for the first test.

## Get one sequence

Install the Hugging Face CLI and authenticate after access has been granted:

```bash
python -m pip install -U huggingface_hub
hf auth login
```

Clone or download the official SoccerTrack v2 repository, then use its maintained download helper to fetch only one match:

```bash
git clone https://github.com/AtomScott/SoccerTrack-v2.git
cd SoccerTrack-v2
./scripts/download.sh --dest ./data --match 128057
```

The match ID above is an example. Use a match with a corresponding MOT folder containing `gt/gt.txt` and `seqinfo.ini`, and its matching MP4 under `videos/`. The upstream helper checks authentication and supports match-level filtering. If that sequence has no MOT ground truth, choose one from the challenge's annotated training split instead. Do not use a test-split annotation to tune tracker parameters.

## Make a short, aligned clip

Choose a 10-second window from the selected sequence. The converter below samples source frames 1, 26, 51, ... at 25 fps by default. For a 10-second clip sampled at whole-second intervals, use frames 1 through 250, which yields timestamps 0 through 9 seconds. For a different frame rate, set `--stride` to the number of frames per second (or choose a denser stride for more frequent samples).

Example for a sequence at 25 fps, frames 1 through 250:

```bash
ffmpeg -i data/videos/128057.mp4 -ss 0 -t 10 -an -c:v libx264 -preset veryfast -crf 23 data/benchmark/clip.mp4
python scripts/prepare_soccertrack_benchmark.py \
  --gt data/mot/128057_1st/gt/gt.txt \
  --seqinfo data/mot/128057_1st/seqinfo.ini \
  --start-frame 1 --end-frame 250 --stride 25 \
  --out data/benchmark/reference.json
```

Adjust the video path, MOT sequence path, frame range and duration to the exact sequence. The clip must begin at the time represented by `--start-frame`. For a later start frame, trim with `-ss (start-frame - 1) / fps` and use the same start frame in the converter. Confirm the decoded clip frame rate and first-frame alignment before comparing results.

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
2. Use the exact same sampling timestamps as the generated reference. At 25 fps with stride 25, the reference timestamps are 0, 1, 2, ... seconds.
3. Export the app's frame-detection JSON.
4. Put the reference and prediction JSON files beside a local evaluation manifest. Follow the manifest schema in `scripts/evaluate_video_tracking.py`; set the match split to `train`, record the video SHA-256, app/model/runtime revisions and dataset revision, and keep the manifest local.
5. Run `python scripts/evaluate_video_tracking.py path/to/manifest.json`.

The report includes person/ball precision and recall, IDF1, ID switches, fragmentations, and tracklet-ID coverage. A valid comparison requires identical ordered timestamps and the same video frames. Do not compare a tracker run on a different crop, resize, or sample schedule.

## What this benchmark does and does not prove

SoccerTrack v2 uses fixed panoramic full-pitch footage. It is suitable for measuring detection and identity continuity in that camera setup. It does not establish performance on broadcast footage with zooms, pans, replays or cuts. We will need a separate broadcast benchmark before making those claims.

Ground truth is for evaluation only. Do not feed annotation boxes or IDs into the detector/tracker. Keep the benchmark split and model settings in the manifest, and report failures rather than silently dropping difficult frames.
