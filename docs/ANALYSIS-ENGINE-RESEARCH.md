# Soccer Performance Lab: evidence-led analysis engine plan

Last reviewed: 2026-12-13

This document records the public research used to guide the next analysis-engine layer. It is an implementation plan, not a claim that these models or integrations are already deployed.

## 1. Cross-referenced data sources

| Source | What it contributes | Best use in this project | Constraints / caveats |
|---|---|---|---|
| SoccerNet Player Tracking 2023 | Annotated player, referee and ball tracklets; benchmark video and tracking labels | Strong research reference for evaluation design; not currently an accessible benchmark source for this project | Official SoccerNet documentation describes protected raw video as NDA-gated and research/non-commercial. Excluded under the user's no-NDA requirement. Do not use unofficial mirrors as a workaround; revisit only if the rights holder publishes compatible access and licence terms. |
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

**Current benchmark access decision (2026-12-13):** SoccerNet-Tracking is excluded because its protected video access requires an NDA. The SoccerTrack v2 public Drive mirror was missing the held-out MOT labels in the user's actual run; the Hugging Face file gate is not being pursued. MUVY remains a supplementary detection stress test without persistent identity labels, and IDSSE Sportec remains a pitch-space reference without video. No real-video MOT accuracy result is currently available.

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


## 7. Multi-camera analysis: preferred direction

The project should be camera-agnostic and multi-view capable from the architecture stage. It should not assume that every match has only one broadcast angle, or that every camera is fixed.

Research supports a layered approach:
- **Soccer multi-view tracking dataset:** the published 1+N dataset uses one high, wide main camera plus 5–7 auxiliary cameras with overlapping fields of view. It reports 17 densely annotated synchronized multi-view clip groups, camera calibration information and more than 1,100 minutes of multi-view video. This is a useful design reference for coverage, synchronization and cross-view identity association. See https://www.mdpi.com/2076-3417/13/9/5361.
- **SoccerNet-v3:** provides live/replay cross-view correspondences and annotations for players, referees, teams, jersey numbers and field features. It is useful for camera calibration, team discrimination and cross-view re-identification research. See https://www.nature.com/articles/s41597-022-01469-1.
- **Single-camera fallback:** the NPSPT soccer tracking dataset remains useful for testing a single view independently, including player trajectories and real-world coordinate mapping. See https://www.mdpi.com/2076-3417/12/15/7473.

Implementation principles:
1. Treat every camera as an independent stream with its own timestamp offset, frame rate, resolution, camera-motion profile and calibration.
2. Support both fixed elevated tactical cameras and moving broadcast cameras. Re-estimate or track calibration when the camera moves or zooms.
3. Synchronize streams using provider timestamps where available; otherwise offer a user-assisted sync point and estimate offsets. Never assume two recordings start at the same time.
4. Map valid detections into a shared pitch coordinate system before fusing them. Preserve per-view observations so every fused position can be traced to its source.
5. Associate identities across views using time overlap, pitch position, appearance and track continuity. Keep uncertain matches unresolved rather than forcing a wrong player identity.
6. Fuse overlapping observations to reduce occlusion and improve position estimates. Use a primary wide view as the report timeline when available, with auxiliary views supplying corroboration and coverage.
7. Avoid double-counting events or player samples when the same action appears in multiple cameras or replay footage.
8. If views cannot be synchronized or calibrated reliably, analyze them independently and label the limitation.

The product should gracefully scale from one usable angle to many. More cameras can improve coverage, but multi-view analysis is only trustworthy when synchronization, calibration and identity association are validated. The multi-view datasets above are research benchmarks, not proof that arbitrary Hudl/Veo/Spiideo links expose multiple readable streams to a browser.


## 8. AI-assisted training session builder

The existing Training Planner should grow an optional session-generation workflow. Treat it as a coaching assistant that produces editable plans, not an authority that replaces coach judgment.

### Coach inputs
- Number of available players, with goalkeeper count and optional position groups.
- Age band, level and intended team (men's, women's, youth or mixed).
- Total session duration and optional minutes available for each block.
- Main coaching focus and secondary focus (for example pressing triggers, counter-pressing, playing through pressure, final-third combinations, finishing, defensive compactness).
- Pitch dimensions / available space, surface and equipment.
- Desired intensity, session context (matchday-relative where relevant) and constraints such as limited goals or no goalkeepers.

### Generated session structure
- Session title, objective and measurable learning outcomes.
- Warm-up / activation, technical-tactical practice, progression, conditioned game and cool-down / reflection, with timings that add up to the requested duration.
- For every activity: player numbers, organization, area dimensions, equipment, rules, scoring, rotations, progressions/regressions, rest intervals and coaching interventions.
- Player-number adaptations (including odd numbers, spare players, neutral players and goalkeeper availability).
- Coaching points, common errors, questions to ask, success criteria and links between each activity and the session focus.
- Safety / workload notes and age-appropriate complexity.
- Editable and saveable session plan; coach can regenerate or modify an individual drill without losing the rest of the session.

### Visual demonstration
Preferred first implementation: a browser-native animated tactical walkthrough generated from structured drill data. Use a pitch diagram, player/goal/ball markers, movement and pass paths, numbered steps, a timeline, play/pause, step forward/back, speed control and a written organization panel. This is repeatable, lightweight, free to host, and can be generated consistently for every drill. It should show player numbers, dimensions, starting positions, movement, passing sequences, rotations and progressions rather than a decorative animation.

Optional real-video library: attach licensed, public-domain, openly licensed or coach-provided demonstration clips with clear attribution and usage terms. Do not scrape video platforms or assume a YouTube/Hudl/Veo link can be embedded, downloaded or analyzed. Where a clip is unavailable, the animated walkthrough remains the dependable default.

### AI and hosting constraints
GitHub Pages does not provide a private server-side AI model. Do not quietly depend on a paid API or expose an API key in browser code. A first usable version can combine structured drill templates, coach rules and player-number adaptations, clearly labelled as a guided session generator rather than pretending a language model is running. A true generative model can be considered later only if a suitable free, browser-runnable model and license are validated for acceptable speed, memory use and output quality. Alternatively, an external AI service would require the user to opt in and supply/configure access, which conflicts with the current no-cost/no-manual-setup preference.

### Validation
- Verify player counts, goalkeeper counts, field dimensions and equipment constraints for each drill.
- Verify that block timings sum exactly to the requested session duration.
- Provide realistic player rotations and avoid impossible team-number combinations.
- Ensure every animation step matches the drill's written organization and coaching instructions.
- Keep generated sessions editable, label assumptions and include a coach review step before use.

## 9. Updated implementation decision: first detector and tracking baseline

Reviewed 2026-12-11 against current public project documentation.

### Candidate pipeline

- **Detection candidate:** RF-DETR, beginning with a soccer-trained checkpoint for player, goalkeeper, referee and ball classes. The RF-DETR project is described as Apache-2.0/open source, and a current football tracking example uses RF-DETR for detections. The exact checkpoint and its redistribution terms must still be checked independently before bundling weights.
- **Tracking baseline:** ByteTrack. It is a practical tracking-by-detection baseline and is explicitly paired with RF-DETR in the current Roboflow player-tracking workflow. A later comparison should include BoT-SORT / camera-motion compensation on moving broadcast footage.
- **Team assignment:** aggregate shirt-colour evidence over each track; preserve an unknown label when confidence is weak.
- **Pitch mapping:** defer metric distance and formation claims until a validated calibration is available. The first version may show image-space boxes and IDs without pretending those are pitch coordinates.

### Important deployment distinction

The current public Roboflow workflow describes RF-DETR plus ByteTrack, but its deployment choices include a Serverless Cloud API or inference on the user's own hardware. A free workflow/template is not proof that a cloud inference endpoint has unlimited free usage. Soccer Performance Lab will not depend on an unapproved paid endpoint or a hidden API key.

A promising independent reference is Fut Traffic, a local football-analysis project using RF-DETR and a custom tracker on a single panoramic camera. Its repository identifies an Apache-2.0 code license and reports benchmarked detection/tracking results, while also documenting limitations around occlusion and identity continuity. It is a research reference, not a drop-in browser module, and its results should not be generalized to arbitrary broadcast angles.

### Current implementation baseline

1. **Browser-readable frame extraction is implemented.** The sampler can extract a capped set of frames (up to 40) from a browser-readable local video or direct media URL. Frames are downscaled and kept temporarily in browser memory.
2. **Generic person and ball detection is implemented experimentally.** The Video Analysis page can load the Apache-2.0 `onnx-community/rfdetr_nano-ONNX` COCO model through Transformers.js 3.8.1. It prefers WebGPU with a WASM/CPU fallback and uses the quantized `q4f16` (~19 MB) or `q4` (~25 MB) model variant. The model is downloaded and cached by the browser on first use; no hosted inference API is used.
3. The current detector retains only COCO `person` and `sports ball` results and draws bounding boxes on the sampled-frame gallery. It runs independently on each sampled frame. It does not assign team colours, jersey numbers, persistent player IDs, or tracking trajectories.
4. **Automated browser tests use a mocked detector pipeline.** They verify filtering and rendering of person/ball boxes, but they do not validate live model downloads, actual inference accuracy, WebGPU compatibility across devices, or performance on real match footage.
5. Next, benchmark the generic detector on a permitted match clip and measure recall for distant players and ball visibility. Do not claim soccer-specific detection based on COCO classes.
6. Only after a real soccer checkpoint's provenance, training-data rights, license, size, ONNX contract and browser performance are verified should a soccer-specific model be considered.
7. Add temporal tracking (ByteTrack or an appropriate browser-compatible alternative) only after detections are reliable on consecutive frames. Evaluate IDF1/HOTA, fragmentation and ID switches before describing IDs as player identities.
8. Add team classification, pitch calibration and tactical interpretation only after each preceding stage passes measurable thresholds.
9. The tracking importer also accepts an optional `possession_team` field. When a frame contains exactly 11 players per side, the app estimates each team's line-based formation and groups it as in-possession or out-of-possession only when that explicit possession label is supplied. This is a geometric estimate from tracking coordinates, not video inference or a guarantee of tactical phase.

References for the generic baseline:
- Model card and Apache-2.0 license: https://huggingface.co/onnx-community/rfdetr_nano-ONNX
- Quantized model files and sizes: https://huggingface.co/onnx-community/rfdetr_nano-ONNX/tree/main/onnx
- Transformers.js runtime: https://huggingface.co/docs/transformers.js/index

### Current hard blocker

No match video has been supplied for end-to-end validation. The app can now sample frames from a readable local/direct video, but browser cross-origin restrictions can block remote direct URLs and embedded YouTube/Hudl/Veo/Spiideo players are not treated as readable frame sources. The next detector stage must be benchmarked on a permitted sample clip before it is represented as functional.


## 10. Hudl Fan broadcast access: authorized integration decision

Reviewed 2026-12-11 using the supplied player diagnostic log and Hudl's public support material.

### What the supplied log establishes

- The Hudl Fan page initialized a BlueFrame/Video.js player for a broadcast and loaded HLS media.
- The player reported a media duration of 8,225.733 seconds (about 2 hours, 17 minutes).
- The log shows that playback reached the `playing` state and that the player selected an HLS playlist.
- The diagnostic output includes token-bearing media URLs. Those URLs are deliberately not copied into this repository, tests, issue reports or application storage. Treat them as sensitive, potentially short-lived playback credentials.

This is evidence that the supplied browser session could play the broadcast. It is **not** evidence of a supported public API, permission for a third-party app to reuse the stream URL, stable URL lifetime, or browser CORS access.

### Official access boundary

Hudl's public Hudl Fan livestream FAQ says that a viewer cannot currently receive a copy of a livestream to keep indefinitely. It also says on-demand availability is controlled by the broadcasting school or organization, and that some broadcasts may be geographically restricted due to distribution rights.

Sources:
- Hudl Fan Livestream FAQs: https://hudl.my.site.com/support/s/article/livestream-faq-hudl-fan?language=en_US
- View a Livestream: https://support.hudl.com/s/article/view-a-livestream-hudl-fan?language=en_US

A publicly viewable or shared watch page is not, by itself, authorization for Soccer Performance Lab to extract, proxy, download, retain or redistribute the underlying media. Do not reverse-engineer player requests, replay token-bearing URLs, circumvent geographic/PPV restrictions, or automate a signed-in session to obtain media. Do not store the diagnostic log's token-bearing URLs.

### Permitted next steps

1. Keep the existing Hudl watch-page link support as an external/embed-only source.
2. Ask Hudl or the broadcast owner for a documented API, SDK, downloadable export, or written permission for third-party frame analysis. Only implement a documented and authorized method.
3. If the owner provides an authorized downloadable file or direct media URL with rights for analysis, use the existing browser-readable frame sampler and test CORS/codec support normally.
4. If an authorized provider tracking export is available, use the existing CSV/JSON tracking importer instead of extracting video.
5. If neither approved route exists, report the limitation clearly and continue building/test-driving the analysis engine with openly licensed sample footage or user-provided footage whose rights permit analysis.

No Hudl HLS integration is approved for implementation until an authorized access route is documented. The presence of an HLS playlist in a browser diagnostic log does not change this decision.

## 11. Soccer-specific detector candidate: checkpoint and data-rights gate

A public Hugging Face project, RFDETR-Soccernet, describes an RF-DETR model fine-tuned for ball, player, referee and goalkeeper detection and reports its model card as Apache-2.0:
https://huggingface.co/julianzu9612/RFDETR-Soccernet

This is a more relevant candidate for soccer footage than an off-the-shelf COCO detector, but it is not yet approved for bundling or production use. Before adoption, verify the exact checkpoint files, their provenance and license, the applicable SoccerNet dataset terms, model architecture/version compatibility, ONNX export, browser runtime compatibility, model size and performance on a permitted sample clip. A model card's code/weight license must not be treated as overriding restrictions attached to training data or evaluation footage.

The general RF-DETR project documents Apache-2.0 licensing for its Nano through Large detection models and supports ONNX export:
- https://github.com/roboflow/rf-detr
- https://github.com/roboflow/rf-detr/blob/develop/docs/exports/onnx.md

These are architecture/runtime references, not proof that a generic COCO checkpoint will detect soccer-specific objects reliably. The app uses a separate generic COCO RF-DETR Nano model experimentally; no soccer-specific checkpoint or remote inference service is added by this research update.


## 12. Additional soccer detector checkpoint review

A further checkpoint candidate was found on Hugging Face: `OrbitalLab/mova-rfdetr-soccernet-v1`. Its model card lists an MIT license, but the model is gated behind acceptance of conditions and sharing contact information. The listed checkpoint is approximately 541 MB. This is not suitable for silently bundling into a public static site: access conditions, provenance, downstream dataset rights, redistribution permission, model architecture compatibility and download burden all require explicit review. It is not adopted.

Reference: https://huggingface.co/OrbitalLab/mova-rfdetr-soccernet-v1/tree/main

The newer RF-DETR documentation confirms ONNX export is supported and that raw ONNX outputs require model-specific decoding and preprocessing. It does not establish that an arbitrary soccer fine-tune can be dropped into ONNX Runtime Web unchanged. A browser deployment must validate input size, preprocessing, output tensor semantics, runtime opset/operator support, memory use, and inference latency on ordinary consumer hardware.

References:
- https://rfdetr.roboflow.com/latest/exports/basics/
- https://github.com/roboflow/rf-detr/blob/develop/docs/exports/onnx.md

Decision: keep the detector as a gated research candidate; do not add 541 MB model weights, external inference calls, hidden credentials, or user-data uploads. Prioritize a small, verified, openly redistributable checkpoint and a browser-native proof of concept on permitted footage.


## 13. New soccer-detector candidates: size, license and camera-domain checks

Reviewed 2026-12-11. These candidates improve the shortlist but do not remove the need for a permitted test clip and measured browser performance.

### Candidate A: mobadam football-player-detection

The Hugging Face model card currently declares Apache-2.0, describes a YOLO26l detector trained for football broadcast footage, and lists four classes: ball, player, referee and goalkeeper. Its repository file listing includes `player_detector.pt` at approximately 24.2 MB. The model page says it is not deployed through an Inference Provider, so there is no assumption of free hosted inference.

However, the repository lists a PyTorch pickle checkpoint that imports Ultralytics model classes; it does not list a ready-to-use ONNX file. Before adoption:
1. Verify the exact checkpoint's provenance, model metadata, training dataset license and any additional terms. The model-card license alone is not enough to establish every upstream data right.
2. Review the pickle and load it only in a trusted, isolated environment. Do not load an untrusted PyTorch pickle in the browser.
3. Export a copy to ONNX in a controlled environment, then inspect the graph, input shape, output tensors, preprocessing, opset and runtime operators.
4. Benchmark CPU/WebGPU inference and memory on ordinary laptops before adding any model download to the public app.
5. Evaluate on permitted broadcast-style footage, including wide and tight camera angles, occlusion, small players, substitutes, referees and ball visibility.

References:
- https://huggingface.co/mobadam/football-player-detection
- https://huggingface.co/mobadam/football-player-detection/tree/main

### Candidate B: Dura-S/reco-yolo26s-football

This project publishes a 39.5 MB ONNX export with a documented CPU ONNX Runtime example. Its model card declares AGPL-3.0 and explicitly states that the detector was trained on a fixed two-camera fisheye rig, not on general broadcast or stitched panoramic footage. It detects people, ball and referee, but does not provide tracking, re-identification or team classification. Its own limitations note weak ball recall and expected domain shift outside the camera rig it was trained for.

Decision: useful as an ONNX deployment reference, but not an appropriate general-purpose match-broadcast detector. The AGPL-3.0 terms also need to be assessed before redistribution or integration.

References:
- https://huggingface.co/Dura-S/reco-yolo26s-football
- https://github.com/Dura-S/reco

### Candidate C: gianpaj/football-players-detection-1

This YOLOv8x checkpoint is declared AGPL-3.0, has approximately 68 million parameters and 257.4 GFLOPs, and reports validation results from 38 images. Its model card describes player, goalkeeper and referee detection as strong on that small validation set, while ball recall is weaker. The compute footprint makes it a poor first choice for an ordinary browser.

Reference:
- https://huggingface.co/gianpaj/football-players-detection-1

### Current decision

- Keep `mobadam/football-player-detection` as the leading candidate for an isolated export-and-benchmark experiment, subject to provenance and dataset-license verification.
- Do not use Hugging Face managed compute, inference providers, or any paid/usage-metered endpoint.
- Do not add this soccer-specific model candidate or claim soccer-specific detection is working until its ONNX/runtime compatibility, model size, inference latency, memory, and accuracy on permitted match footage have all been checked. The generic COCO frame detector is already available experimentally, but it is not a soccer-specific tracking system.
- Continue to preserve unknown identities when the detector cannot confidently distinguish players. Detection boxes alone do not provide persistent player identity, team assignment, pitch coordinates or tactical formation.


## 14. SportsMOT fine-tuned YOLOv26m candidate review

Reviewed 11 December 2026.

A newly surfaced Hugging Face model, `HLouy/yolov26m-sportsmot-football`, is declared Apache-2.0 and reports fine-tuning on SportsMOT. Its model card reports validation mAP50 0.9705, mAP50-95 0.8377, precision 0.9395 and recall 0.9416. These are the model author's reported validation results, not independently reproduced Soccer Performance Lab benchmarks.

Sources:
- Model card: https://huggingface.co/HLouy/yolov26m-sportsmot-football
- Model files: https://huggingface.co/HLouy/yolov26m-sportsmot-football/tree/main
- SportsMOT official project: https://github.com/MCG-NJU/SportsMOT
- SportsMOT paper: https://openaccess.thecvf.com/content/ICCV2023/papers/Cui_SportsMOT_A_Large_Multi-Object_Tracking_Dataset_in_Multiple_Sports_Scenes_ICCV_2023_paper.pdf

### Potential value

SportsMOT contains 240 clips across basketball, football/soccer and volleyball, with over 150,000 frames and 1.6 million annotated boxes. It is designed around sports player tracking, including rapid motion, camera movement, occlusion and visually similar players. The football subset provides relevant outdoor pitch examples. The model is therefore a more relevant player-detection candidate than a generic COCO person model.

### Limitations and license caution

- The published model repository is about 89.7 MB and the `best.pt` checkpoint is about 44.1 MB. The repository does not provide a ready-to-use ONNX export. The checkpoint is a PyTorch pickle with Ultralytics module imports, so it must not be loaded from an untrusted source in the browser.
- The card's reported inference speed is TensorRT/FP16 on GPU, not browser CPU/WASM performance. The model is YOLOv26m, which is materially heavier than the current 19–25 MB quantized RF-DETR Nano baseline.
- The SportsMOT dataset is licensed CC BY-NC 4.0 according to its public dataset card, and the official project says not to redistribute the dataset without written permission. The model repository declares Apache-2.0, but the training-data terms create a provenance/licensing question that must be resolved before the checkpoint is redistributed or used commercially. A model-card license alone does not settle upstream data rights.
- SportsMOT's official dataset description says the selected clips contain no abrupt viewpoint switches and use overhead/continuous game views. That is useful for tactical-camera footage but does not demonstrate robustness to broadcast close-ups, replays or rapid director cuts.
- SportsMOT's target is players on the field/court, not referees, coaches, spectators or the ball. This candidate does not replace a separate ball detector or referee classifier.

### Decision

Keep this as a research candidate only. Do not bundle the checkpoint, download it automatically, or claim production soccer tracking. Before reconsidering:
1. Resolve whether the checkpoint can be used and redistributed under the declared terms given the SportsMOT CC BY-NC data.
2. Obtain or create a reproducible ONNX export from a trusted environment and inspect the model graph and preprocessing contract.
3. Benchmark browser WebGPU and CPU/WASM memory and latency on ordinary devices.
4. Evaluate on authorized clips from both tactical and broadcast cameras, including occlusion, close-ups and camera cuts.
5. Measure player detection recall/precision and tracking HOTA, IDF1, ID switches and fragmentation against ground truth.

Until those checks pass, retain the current generic COCO detector as an experimental frame-level baseline and the provider tracking-data importer as the route to actual player coordinates.


## 15. Metrica Sports raw tracking CSV support

The Video Analysis tracking importer now accepts the original Metrica Sports raw tracking CSV format. Select the Home and Away team files together. The importer reads the three-row Metrica header, extracts player IDs and normalized x/y coordinates, merges the two team files by timestamp, and retains the ball coordinates separately from player markers.

To keep browser memory and localStorage use manageable, the current adapter samples one frame every five seconds. The imported tracking sequence can then be sampled evenly to at most 60 tactical steps for playback. The raw tracking CSV does not provide possession labels, so the app explicitly leaves possession phase as "not supplied" rather than guessing. Coaches can still use other authorized exports with a `possession_team` field for in-possession/out-of-possession estimates.

Reference data format:
- Metrica Sports sample-data repository: https://github.com/metrica-sports/sample-data
- Example raw Home tracking file: https://github.com/metrica-sports/sample-data/blob/master/data/Sample_Game_1/Sample_Game_1_RawTrackingData_Home_Team.csv
- Example raw Away tracking file: https://github.com/metrica-sports/sample-data/blob/master/data/Sample_Game_1/Sample_Game_1_RawTrackingData_Away_Team.csv

The sample repository asks users to acknowledge Metrica Sports when using its data. This app implements a parser for the published file format; it does not bundle or redistribute the sample match data. Check the source repository's current terms before using its sample data outside development or research.
