# Commercial-safe video detector decision

Updated: 2026-12-11

## Decision

Use **RF-DETR Nano object detection** as the platform's default detector and keep the existing browser-side ONNX implementation. Do not replace it with Ultralytics YOLO26 or a YOLO26-derived football checkpoint.

The selected RF-DETR variant is specifically the Nano-to-Large object-detection family. Roboflow's current official licensing documentation identifies RF-DETR Nano, Small, Medium and Large as Apache-2.0, including the model weights, and explicitly permits commercial use, self-hosted deployment, redistribution and closed-source products without a commercial licence fee. Apache-2.0 requires retaining the licence and applicable copyright/NOTICE information and marking modified files. This is materially safer for a future commercial product than AGPL-3.0 or a non-commercial-only dataset/model.

Current browser model:
- Hugging Face model: `onnx-community/rfdetr_nano-ONNX`
- Model card licence: Apache-2.0
- Runtime: Transformers.js 3.8.1 (Apache-2.0) with ONNX Runtime Web (MIT), WebGPU when available and WASM fallback. The runtime is loaded from a pinned CDN URL in the current app.
- Inference is performed in the user's browser. No paid inference API or hosted model service is required.
- ONNX Runtime distributions include third-party components. If the runtime is redistributed or bundled for a commercial release, retain the exact version's ThirdPartyNotices file and review the licences/notices for the actual WebAssembly build; do not rely on the top-level MIT licence alone.

## Scope and guardrails

1. Keep to RF-DETR Nano, Small, Medium or Large object detection checkpoints. Do not switch to Atto, Femto, Pico, XL, 2XL or RF-DETR NAS: those use Roboflow's separate Platform Model License and have different commercial self-hosting terms.
2. Keep a copy of the Apache-2.0 licence and required copyright/NOTICE notices with any redistributed model or application release. Identify changes to upstream files and preserve upstream notices.
3. The current browser app pins `onnx-community/rfdetr_nano-ONNX` to revision `eae21cee0687a91bcf9fa071605c48d7705d2d91` and records that revision in JSON detection exports. Before a commercial release, also pin and record model-file hashes, Transformers.js and ONNX Runtime versions, then re-check licence files and notices at those exact revisions.
4. Do not assume the model licence grants rights to footage, broadcasts, player likenesses, logos, or training datasets. Users must have rights to upload/process footage.
5. Do not fine-tune on a dataset marked non-commercial or with unclear provenance. For commercial-ready football specialization, use either (a) footage and annotations created/owned by the project with documented contributor permissions, or (b) a dataset whose written licence expressly permits commercial training and redistribution of derived model weights. Keep a dataset manifest with source, version, licence, attribution and permission evidence.
6. Validate any fine-tuned weights separately. A permissive base-model licence does not automatically clear rights in the training data or third-party additions.
7. Maintain honest product claims: the current COCO-pretrained model detects generic `person` and `sports ball` classes. It is not a football-specific detector and does not distinguish players, referees and goalkeepers. Do not claim those capabilities until trained and independently tested.

## Offline auto-tracking pipeline

`scripts/autotrack_video.py` (see [AUTOTRACK-PIPELINE.md](AUTOTRACK-PIPELINE.md)) defaults to the Python `rfdetr` package restricted to Nano/Small/Medium/Base/Large (Apache-2.0), and refuses other sizes. Its fallback is RT-DETR R50 (`PekingU/rtdetr_r50vd_coco_o365`, Apache-2.0) through Hugging Face Transformers. Tracking uses `supervision` ByteTrack (MIT). It does not use Ultralytics. Pin exact package versions and record weight hashes before any commercial release, as for the browser model.

## Rejected options

- **Ultralytics YOLO26:** AGPL-3.0 under the standard free route. The project owner has declined to release the entire Soccer Performance Lab source under AGPL-3.0. Do not integrate or distribute YOLO26 weights/code under that route. A separately negotiated commercial licence would need to be reviewed before reconsidering it.
- **mobadam/football-player-detection:** not approved for redistribution. Its model card labels the repository Apache-2.0 but identifies Ultralytics YOLO26 as its base model. The rights to the underlying architecture/framework and checkpoint are not sufficiently clear from that repository metadata alone. Obtain written clarification from the rights holder before use.
- **Non-commercial-only football datasets:** not suitable for a model intended for future commercial use.

## Sources checked

- Roboflow RF-DETR licensing: https://roboflow.com/licensing
- RF-DETR model licence details: https://roboflow.com/model-licenses/rf-detr
- Official RF-DETR pretrained model documentation: https://rfdetr.roboflow.com/latest/learn/pretrained/
- Official RF-DETR repository and component licence breakdown: https://github.com/roboflow/rf-detr
- Current ONNX model card: https://huggingface.co/onnx-community/rfdetr_nano-ONNX
- Transformers.js Apache-2.0 licence: https://github.com/huggingface/transformers.js/blob/main/LICENSE
- ONNX Runtime MIT licence and third-party notices: https://github.com/microsoft/onnxruntime/blob/main/LICENSE and https://github.com/microsoft/onnxruntime/blob/main/ThirdPartyNotices.txt

This is a conservative engineering and licence-screening decision, not a formal legal opinion. Before a commercial launch, have counsel review the pinned artefacts, notices, deployment model, data rights and terms of service.
