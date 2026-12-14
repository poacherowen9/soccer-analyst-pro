# Browser-side video detection baseline

## Selected baseline

Soccer Performance Lab now includes an optional browser-side object detector using:

- Model: `onnx-community/rfdetr_nano-ONNX`
- Model card license metadata: Apache-2.0
- Runtime: Hugging Face Transformers.js with ONNX Runtime in the browser
- Preferred backend: WebGPU with the 4-bit FP16 ONNX file (about 19 MB)
- Fallback backend: CPU/WASM with the 4-bit ONNX file (about 25 MB)
- Classes used by the app: `person` and `sports ball`

The model's COCO label configuration includes `person` and `sports ball`. The model is a general COCO detector, not a football-specific player detector.

Sources:
- https://huggingface.co/onnx-community/rfdetr_nano-ONNX
- https://huggingface.co/onnx-community/rfdetr_nano-ONNX/tree/main/onnx
- https://huggingface.co/onnx-community/rfdetr_nano-ONNX/blob/main/config.json
- https://huggingface.co/docs/transformers.js/en/tutorials/vanilla-js
- https://huggingface.co/docs/transformers.js/guides/dtypes

## Current implementation

1. The existing browser-readable video sampler extracts temporary frames.
2. The user explicitly loads the detector. Transformers.js and the quantized ONNX model are downloaded from public CDNs/model hosting and cached by the browser.
3. Each sampled frame is passed to the local object-detection pipeline.
4. Only `person` and `sports ball` detections are retained.
5. Bounding boxes, confidence values, per-frame person counts and ball counts are rendered in the frame gallery.

Video frames are not sent to an inference server. There is no paid API key, account, cloud inference endpoint or subscription. Model and runtime downloads require an internet connection on first use.

## Important limitations

This baseline does **not** yet provide:

- Persistent player tracking across time.
- Player identity, jersey-number recognition or player re-identification.
- Team assignment or reliable referee/goalkeeper classification.
- Soccer-specific detection accuracy.
- Pitch calibration or conversion from screen coordinates to real pitch coordinates.
- Reliable in-possession/out-of-possession formation recognition.
- Full-match, 90-minute automated analysis.

COCO's `person` class can include players, officials, coaches and spectators. The generic detector may miss small or distant players and the ball. The current detections are frame-level observations, not player tracks. Coaches should verify results before drawing tactical conclusions.


## Football-specific detector candidates reviewed (2026-12-13)

The browser baseline remains RF-DETR Nano until a candidate wins a controlled benchmark. A football-specific label set is promising, but model-card numbers cannot be compared directly when datasets, splits, image sizes, camera types, and evaluation protocols differ.

| Candidate | Public model-card information | Decision |
|---|---|---|
| [EasyChamp YOLOv8](https://huggingface.co/aabyzov/easychamp-player-detection-yolov8) | Model card states MIT, four classes (player, ball, referee, goalkeeper), and self-reported precision 0.92 / recall 0.88 / mAP50 0.90. It describes training footage only as custom soccer video and does not provide a clear independent split or detailed reproducible evaluation set. | Highest-priority candidate for a local, offline bake-off after checking the repository LICENSE and exact weight artifact. Treat its metrics as unverified claims, not expected results. |
| [mobadam YOLO26l football detector](https://huggingface.co/mobadam/football-player-detection) | Model card metadata says Apache-2.0 and identifies ball, player, referee, goalkeeper classes. It does not publish a reproducible metric table or detailed training-data provenance in the visible card. | Do not adopt until the base-model license, weight-file license, training data rights, and reproducible evaluation are verified. |
| [gianpaj YOLOv8x football detector](https://huggingface.co/gianpaj/football-players-detection-1) | AGPL-3.0; 38 validation images and 905 instances. Its card reports player recall 0.969 but ball recall 0.400, and explicitly notes small, narrow-domain evaluation. | Useful research comparison only. AGPL-3.0 and weak ball recall make it unsuitable as an automatic replacement for this project. |

### Adoption gate

1. Verify the exact checkpoint, model architecture, license chain, training-data rights, and redistribution terms before downloading weights into the project.
2. Convert or run the candidate locally; do not send match footage to an external inference API.
3. Evaluate on identical manually reviewed frames from multiple matches, with separate results for players, goalkeepers, referees, and ball.
4. Keep a match-level holdout. Never tune thresholds on the same frames used for final reporting.
5. Compare precision, recall, F1, mAP at multiple IoU thresholds, small-player recall, ball recall, inference speed, memory use, and failure cases.
6. Replace the browser baseline only if the candidate improves the relevant held-out metrics without breaking browser compatibility or adding paid services.

Model-card metrics above are reported by their publishers and have not been independently reproduced by Soccer Performance Lab. A higher score on a small or mismatched validation set is not evidence that a model will perform better on the user's footage.

## Why a generic baseline was selected

A permissively licensed, browser-ready ONNX model with a small quantized file was preferable to adopting a football checkpoint with unclear or restrictive rights. Research found examples of soccer-specific model cards whose licensing or training provenance requires additional review, and gated or non-commercial checkpoints that do not fit the project's requirements. The following were not adopted:

- Checkpoints with non-commercial-only terms.
- Checkpoints whose model-card license conflicts with or does not clarify the base model's license.
- Gated weights requiring additional access approval.
- Cloud inference workflows that may introduce usage charges.

The RF-DETR Nano model is therefore a transparent technical baseline, not a claim that the soccer-specific detector problem is solved.

## Next validation stages

1. Test with match footage that the user or rights holder is authorized to analyze.
2. Measure person and ball precision/recall on representative broadcast and tactical-camera frames.
3. Add temporal association only after detection quality is measured; compare ByteTrack and BoT-SORT, with camera-motion compensation where appropriate.
4. Keep uncertain identities unknown rather than forcing player names.
5. Add kit-colour clustering only as a tentative team-assignment cue.
6. Implement pitch calibration/homography before calculating pitch coordinates or interpreting formation lines.
7. Prefer authorized provider tracking exports when available for reliable full-match analysis.

The user currently has no match footage available for end-to-end validation. No claim of accurate full-match player tracking or automatic formation recognition is made until real, authorized footage can be tested.
