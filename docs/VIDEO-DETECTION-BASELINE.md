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

## Detection input validation

Before detections enter tracking, the browser now rejects malformed confidence values and bounding boxes, including null or blank coordinates that JavaScript would otherwise coerce to zero. Coordinates must be finite percentages within the frame, and boxes must have positive width and height. Overlapping-tile detections use class-aware non-maximum suppression so a person box cannot suppress a ball box. These checks improve input integrity; they do not improve the underlying model's visual accuracy or replace validation against labelled match footage.

## Provisional player association enhancement

The sequential runner now optionally extracts a compact 12-bin upper-body colour histogram from each person detection in the browser. The anonymous tracker uses histogram similarity as a weak additional association cue alongside screen-space geometry, motion prediction and camera-shift compensation. It records how many matches used appearance evidence versus geometry and motion alone. Descriptors remain anonymous and local; they are not jersey recognition, player re-identification, team classification or tactical-role inference. Lighting, occlusion, similar kits and camera quality can make the cue unreliable.

## Coach-reviewed team grouping

The full-match review can now cluster anonymous tracklets into two provisional upper-body colour groups using a deterministic two-medoid Hellinger-distance procedure. It requires at least four tracklets with two or more observations, at least two supporting tracklets per group, and a minimum separation threshold. Tracklets too far from either group or too close to both are left unassigned. The group labels A and B are intentionally arbitrary: the coach must choose which cluster is their team before applying suggestions. Coach-entered labels are never overwritten, and appearance suggestions are saved with a distinct source marker so they remain distinguishable from manual assignments. This is a kit-colour aid, not verified team identification; similar kits, officials, keepers, lighting and occlusion can still confuse it.

## With-ball versus without-ball comparison

The formation analysis now compares each team's dominant sampled shape in possession and out of possession. Only explicit phase labels and repeated ball-proximity estimates are eligible; phase-not-confirmed samples are excluded. Estimated samples remain counted and labelled separately from explicit samples. Each phase needs at least three valid 11-player shape samples before the comparison is marked ready. The result distinguishes same dominant shape, different dominant shapes and insufficient evidence. It is a sample-based comparison, not a verified continuous tactical phase model.

## Timestamped formation timeline

The formation output and coach report include each team's timestamped sample, phase, estimated shape, geometry confidence and temporal-evidence status. A sample is marked as part of a consistent run only when it belongs to a run of at least three same-phase, same-shape samples with no gap above 4.05 seconds. Otherwise it remains a snapshot or an unestablished formation.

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
