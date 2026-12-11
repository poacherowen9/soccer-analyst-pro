# Video model selection and licensing

Updated: 2026-12-11

## Selected model stack

**Keep RF-DETR Nano with its ONNX export, served to the browser through Transformers.js.**

This is the preferred low-risk path for a future commercial product because the upstream RF-DETR project identifies the RF-DETR package and Nano, Small, Medium, and Large object-detection checkpoints as Apache License 2.0. The official documentation says these sizes may be used in closed-source and commercial products, including self-hosted deployments, without a separate commercial licence or an obligation to open-source the application.

Current browser inference stack:
- Model: `onnx-community/rfdetr_nano-ONNX` (Apache-2.0 model card).
- Model family/checkpoint: RF-DETR Nano object detection (Apache-2.0 according to Roboflow's official RF-DETR licensing table).
- JavaScript inference: Transformers.js (Apache-2.0).
- ONNX Runtime: MIT.
- Execution: browser WebGPU where supported, WASM fallback; no inference API or paid hosted service is required.

Official references:
- RF-DETR licensing and model-size matrix: https://rfdetr.roboflow.com/latest/faq/
- RF-DETR repository and licence explanation: https://github.com/roboflow/rf-detr
- ONNX model card: https://huggingface.co/onnx-community/rfdetr_nano-ONNX
- Transformers.js licence: https://github.com/huggingface/transformers.js/blob/main/LICENSE
- ONNX Runtime licence: https://github.com/microsoft/onnxruntime

## Explicit exclusions

- Do not use Ultralytics YOLO26, YOLO11, YOLOv8, or another AGPL/GPL model in the public application unless a separate commercial licence is obtained and reviewed, or the project owner explicitly chooses the applicable copyleft route.
- Do not use RF-DETR Atto, Femto, Pico, XLarge, 2XLarge, or RF-DETR NAS checkpoints under the assumption that they are Apache-2.0. Current official documentation lists those detection variants under Roboflow's Platform Model License; commercial self-hosting has additional conditions.
- Do not bundle the `mobadam/football-player-detection` YOLO26-derived checkpoint. Its repository metadata says Apache-2.0, but it is based on Ultralytics YOLO26 and the rights in the underlying framework/checkpoint have not been conclusively reconciled. Treat it as unapproved until the rights holder supplies written clarification or a suitable licence grant.

## Fine-tuning and football-specific improvement

RF-DETR Nano is the selected base for future football-specific fine-tuning. Fine-tuning does not automatically make third-party training data safe to use. Before training or distributing a derived checkpoint:

1. Use footage and annotations created by the project owner, or materials with a clear licence that expressly permits commercial use and model training.
2. Keep a dataset register with source URL, owner, exact licence/version, attribution text, date retrieved, and any restrictions.
3. Exclude non-commercial-only datasets, unclear scraped images, broadcast clips without permission, and datasets whose terms prohibit redistribution or machine-learning use.
4. Prefer original coach-created annotations on footage for which the uploader has documented permission. Keep consent/permission evidence separately from the public code repository.
5. If using CC BY 4.0 material, provide the required creator attribution, licence link, and notice of modifications. CC BY 4.0 permits commercial reuse subject to its conditions, but it does not grant every possible privacy, publicity, trademark, or footage right.
6. Validate the trained model's own training provenance and export format. Keep the Apache notices and identify modified files and derived weights appropriately.

The previously identified 612-image football dataset marked CC BY 4.0 may be evaluated as a candidate, but it is not automatically approved for production training until its original source, annotation rights, dataset card, and exact terms are verified. A small dataset is not sufficient by itself to establish reliable performance across match footage.

## Distribution and compliance checklist

Before any commercial release:
- Pin exact package versions, model repository revision/commit, and exact model files. Do not depend on a moving `main` or `latest` model revision.
- Include Apache-2.0 licence text and required copyright/NOTICE notices for redistributed components.
- Keep an inventory of all bundled model weights, JS libraries, ONNX Runtime components, fonts, icons, and other third-party assets with their licences.
- Preserve notices and mark modified third-party files as required by their licences.
- Review the complete dependency tree and all model-card/weight-specific terms, not just the model architecture's licence.
- Keep user-uploaded footage local to the browser where possible. Require users to confirm they have rights to process their footage; do not bypass provider access controls.
- Obtain legal review before commercial launch, especially for video rights, player privacy/publicity rights, data protection, and any claims about automated player evaluation.

## Product capability note

The selected RF-DETR Nano checkpoint is COCO-pretrained, not football-specialized. It currently detects generic `person` and `sports ball` classes. It must not be described as a football-trained model, nor as automatically identifying players, referees, goalkeepers, teams, jersey numbers, or persistent player identities. Those capabilities require separately licensed training data, implementation, and validation.

## Status

Selected for development: RF-DETR Nano + ONNX + Transformers.js, all on the permissive licensing route described above.

Not yet completed: independent legal opinion, complete dependency/asset audit, pinned production model revision, football-specific fine-tuning, and real-match performance validation.

This document is an engineering licence-screening record, not formal legal advice.
