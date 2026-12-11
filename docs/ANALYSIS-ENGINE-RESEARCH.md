# Soccer Performance Lab: evidence-led analysis engine plan

Last reviewed: 2026-12-11

This document records the public research used to guide the next analysis-engine layer. It is an implementation plan, not a claim that these models or integrations are already deployed.

## 1. Cross-referenced data sources

| Source | What it contributes | Best use in this project | Constraints / caveats |
|---|---|---|---|
| SoccerNet Player Tracking 2023 | Annotated player, referee and ball tracklets; benchmark video and tracking labels | Primary benchmark for detection, identity continuity and tracking evaluation | Some video assets are gated and require Hugging Face access approval and acceptance of the dataset NDA. Respect each dataset's terms. |
| SoccerNet Re-ID 2023 | Player correspondences across clips | Evaluate re-identification after occlusion or camera cuts | Re-identification labels do not by themselves provide a complete match-wide roster identity. |
| SoccerNet Calibration 2023 | Pitch-line / camera calibration annotations | Train and validate pitch landmark detection and pitch projection | Broadcast camera geometry changes; calibration should carry confidence and validity windows. |
| Metrica Sports sample data | Three anonymized matches with synchronized tracking and event data; normalized coordinates and a 105m x 68m pitch | First end-to-end tactical analytics fixture: synchronize events, positions, team shapes and player movement | Public sample data is small. Attribute the source in any public use and preserve its data terms. |
| SkillCorner Open Data | Nine tracking matches described by Metrica's sample-data repository | Cross-source generalization check for tracking coordinate formats and tactical metrics | Tracking-only data is not a substitute for synchronized video and event labels. Verify the current repository terms before redistributing. |
| StatsBomb Open Data | Match event data | Event-level context and report validation, not optical player tracking | Event data and positional tracking are different data types; do not infer continuous player coordinates from event records. |

Official and project references:
- SoccerNet datasets: https://www.soccer-net.org/data
- SoccerNet project and dataset index: https://github.com/SoccerNet/SoccerNet
- Metrica sample tracking and event data: https://github.com/metrica-sports/sample-data
- StatsBomb Open Data: https://github.com/statsbomb/open-data

## 2. Cross-referenced computer-vision pipeline

The strongest practical design is a modular pipeline, not one monolithic model:

1. **Frame access and sampling**
   - Accept only frames from an authorized source: a user-selected local video, a browser-playable direct media URL, a provider-approved stream/API, or provider tracking export.
   - Sample at an adaptive rate for analysis. Preserve source timestamps and frame dimensions.
   - A normal YouTube/Hudl/Veo/Spiideo sharing URL is not proof that the browser can read its video frames. Do not bypass access controls or provider terms.

2. **Player / official / ball detection**
   - Benchmark a football-specific detector trained on SoccerNet-style footage against a general COCO person detector.
   - Use separate ball detection or tiled/high-resolution ball inference; the ball is much smaller than players in wide tactical footage.
   - Keep confidence, class and bounding-box metadata for every detection.

3. **Multi-object tracking**
   - Use **BoT-SORT with global-motion compensation and Re-ID** as the stronger candidate for broadcast footage with camera movement and player overlap.
   - Keep **ByteTrack** as the fast baseline and fallback.
   - Evaluate track continuity, ID switches, missed detections, fragmentation and HOTA/IDF1 on held-out soccer clips. Never select a tracker from a leaderboard alone: tracker scores depend heavily on detector quality and benchmark setup.

4. **Team assignment and player identity**
   - First cluster track appearance by kit colour using player crops, masking green pitch pixels and aggregating evidence over a track, not frame-by-frame.
   - Evaluate learned appearance embeddings (for example DINOv2 features) as a second signal when kits are similar, shadows change colour, or players overlap.
   - Keep referee/goalkeeper classification separate where confidence allows.
   - Jersey-number OCR is a later identity aid, not a guaranteed identity source. Keep an "unknown" state rather than inventing a player identity.

5. **Pitch calibration and top-down projection**
   - Detect pitch landmarks/lines and estimate a homography to a standard pitch coordinate system.
   - Validate projection against known landmarks and track calibration confidence over time.
   - Do not convert image pixels directly into tactical coordinates without calibration. For non-broadcast fixed-camera footage, provide a manual calibration fallback.

6. **Tactical interpretation**
   - Derive team shape and line heights from projected player positions, separately for in-possession and out-of-possession phases.
   - Add temporal smoothing and minimum sample coverage before naming a formation.
   - Calculate width, length, compactness, line spacing, team centroid, defensive line, pressing height, occupation of zones and transition recovery only when the data supports them.
   - Label inferences with confidence and evidence windows. Do not describe a single frame as a complete tactical truth.

## 3. Model and runtime candidates

| Component | Candidate | Why it is in the shortlist | Decision |
|---|---|---|---|
| Detection | Soccer-specific YOLO-family detector, with a general person detector as baseline | Soccer-focused training is more relevant to small, distant players and match-camera views | Benchmark on SoccerNet clips before choosing a model size and export format |
| Tracking | BoT-SORT + GMC + Re-ID | Strong candidate where camera motion and occlusion are important | Primary candidate; compare against ByteTrack on the same detections |
| Tracking fallback | ByteTrack | Simpler and efficient, useful for lower-power devices | Keep as fallback / baseline |
| Team assignment | Track-level kit-colour clustering, then optional DINOv2 appearance embeddings | Reduces frame-to-frame colour flicker and helps separate similar-looking players | Use a staged, confidence-scored approach |
| Pitch mapping | SoccerNet-trained pitch keypoint model + RANSAC homography | Converts image detections into interpretable pitch coordinates | Required before claiming metric tactical maps |
| Browser inference | ONNX Runtime Web | Supports WebAssembly CPU execution broadly and WebGPU acceleration on supported browsers | WebGPU first where available, WASM fallback; measure memory and speed on real devices |

Useful implementation references:
- Football pipeline combining YOLO-family detection, ByteTrack, DINOv2 track-level team assignment and pitch homography: https://github.com/anatissera/fulbo
- Modular trackers and comparative methodology: https://github.com/roboflow/trackers
- ONNX Runtime Web and execution-provider support: https://onnxruntime.ai/docs/get-started/with-javascript/web.html
- ONNX Runtime WebGPU guide: https://onnxruntime.ai/docs/tutorials/web/ep-webgpu.html

## 4. Evaluation plan before enabling automatic reports

Build a repeatable benchmark suite with:
- SoccerNet tracking clips for detection and identity continuity.
- SoccerNet calibration clips for pitch mapping.
- Metrica synchronized tracking + events for tactical calculations and timestamp alignment.
- SkillCorner open tracking data for coordinate-format and tracking-source generalization.
- Synthetic fixtures for deterministic parser, coordinate conversion and tactical-metric unit tests.

Track these metrics:
- Detection: precision, recall, mAP by class, especially player vs ball.
- Tracking: HOTA, IDF1, ID switches, track fragmentation and per-player track coverage.
- Team assignment: team-label accuracy and unknown/referee error rate.
- Calibration: pitch-landmark reprojection error and proportion of frames with valid calibration.
- Tactical outputs: formation agreement, line-height error, width/length error and event-to-frame alignment.
- Browser operation: inference FPS, memory use, device compatibility and failure recovery.

Every benchmark must record dataset split, model version, confidence thresholds, sampling rate and whether detections are model-generated or ground-truth. Avoid data leakage between training and evaluation matches.

## 5. Format and integration work still required

The current app accepts simple CSV/JSON coordinate rows with timestamp, player ID, team, x and y. Provider formats vary. The importer should be expanded to:
- recognize seconds, milliseconds and frame-index timestamps;
- support normalized 0–1, percentage 0–100 and metric pitch coordinates (with explicit pitch dimensions);
- handle team labels such as home/away, team IDs and provider-specific enums;
- preserve source IDs, player metadata, ball tracks, confidence and coordinate-system metadata;
- validate monotonic timestamps, duplicate player/time records, out-of-pitch coordinates and missing samples;
- include adapters for Metrica/FIFA EPTS-like, SkillCorner and provider exports only after their schemas and terms are verified.

## 6. Delivery guardrails

- Keep the app free, static-hosted and browser-based unless the user explicitly changes that requirement.
- Do not add paid inference APIs or require users to install software.
- Do not ship model weights until the exact checkpoint's license, redistribution terms, size and browser compatibility have been verified.
- Do not claim automatic analysis for a source until frame access, inference and report generation have passed end-to-end tests.
- A GitHub Pages static site can host the application and model assets, but it does not provide server-side GPU compute. Long-match processing must be designed around the user's browser hardware and may need chunking, sampling and resumable jobs.
