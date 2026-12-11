# Football video and annotation dataset register

Updated: 2026-12-11

This register is a rights-and-fit screening record for future football-specific model training and evaluation. Do not download third-party footage into the public app repository or train commercial weights from a dataset until its licence, provenance, and the rights in the underlying footage have been checked.

## Safest training-data path

**Preferred for a future commercial model:** collect match footage directly from teams, clubs, leagues, or camera owners under written permissions that expressly cover:
- recording and extracting still frames;
- annotating players, referees, goalkeepers, ball, teams, jersey numbers and events;
- training, validating and distributing commercial machine-learning models derived from those annotations;
- sublicensing or distributing resulting model weights as part of Soccer Performance Lab;
- retaining and processing footage for the stated purposes.

Use informed participant/guardian consent where appropriate, and avoid unnecessary names or personal identifiers. Keep signed permission records outside the public repository. This gives the project a clearer chain of rights than relying on an open dataset whose upstream footage provenance may be difficult to audit.

## Public candidates

| Dataset | Published licence | Content and value | Current decision |
|---|---|---|---|
| [SoccerTrack v2](https://atomscott.github.io/SoccerTrack-v2/) | CC BY 4.0 for videos and annotations; repository code MIT | 10 full panoramic 4K amateur matches, roughly 900 minutes, with per-frame track IDs, player roles, jersey numbers, team side, pitch coordinates, and ball-action labels. Published project documentation states university ethics approval and informed consent. | **Selected for initial evaluation.** Use held-out test matches 128057 (M7) and 132831 (M9), not training-split M1, to assess tracking/shape analytics. Dataset terms permit commercial use with attribution. The GSR release files are COCO-style JSON objects, not the flat array described in the nominal schema, and can be about 2.7 GB per half. A streaming converter is provided at `scripts/convert_soccertrack_gsr.py`; it samples every 5 seconds by default and writes app-compatible CSV without loading the full JSON into memory. The converter preserves jersey/role/source-side fields and maps left/right to the coach-selected ours/opponent sides. This dataset's panoramic full-pitch camera is an important test case but is not a substitute for separate broadcast-camera evaluation. |
| [Football Image Dataset by skaczylo](https://github.com/skaczylo/Football-Image-Dataset) | CC BY 4.0 according to its repository | 612 Full HD annotated images, classes ball/player/referee, including outfield players and goalkeepers in the player class. | Potential object-detection training/evaluation candidate. Small dataset. Before commercial use, verify source-footage rights and archive the exact dataset revision, licence, and attribution. The public README's licence statement is useful but does not independently prove the uploader controlled every underlying broadcast/image right. |
| [Soccer referee tracking dataset](https://huggingface.co/datasets/infactory-ai/referee-tracking) | CC BY-NC 4.0 | Referee-focused professional broadcast footage. | **Do not use** for a commercial-capable model. Non-commercial restriction conflicts with future commercial use. |
| [Soccana player/ball detection dataset](https://huggingface.co/datasets/Adit-jain/Soccana_player_ball_detection_v1) | Licence not confirmed in this screening | 25,000-image subset said to combine multiple sources, including SoccerNet, game renders and public match footage. | **Do not use** until a clear dataset licence, per-source rights, and commercial derivative-model permission are established. |

## Model and runtime restrictions

- Base detector: RF-DETR Nano, Small, Medium or Large object detection, Apache-2.0.
- Browser runtime: Transformers.js, Apache-2.0; ONNX Runtime Web and its bundled third-party notices must be checked at the exact pinned version before a commercial distribution.
- Keep the currently deployed RF-DETR Nano ONNX model card and exact model revision in the release compliance record.
- Do not use RF-DETR Atto, Femto, Pico, XL, 2XL or NAS checkpoints for self-hosted commercial distribution without separately reviewing their Platform Model License.
- Do not integrate Ultralytics YOLO26 or YOLO26-derived checkpoints under AGPL-3.0 without an independently approved licence path.

## Minimum dataset manifest fields

For every source used in a training or evaluation run, record:
1. Dataset name, owner, source URL, exact revision/date, and checksum.
2. Exact licence text and a saved copy of the licence at that revision.
3. Whether video, still images, annotations, and derived weights are each covered.
4. Commercial-use, redistribution, attribution, and derivative-model terms.
5. Evidence that the uploader/licensor had rights to the underlying footage and annotations.
6. Required attribution/citation and any privacy/consent limitations.
7. Included/excluded files, train/validation/test split, and duplicate/near-duplicate checks.
8. Model base checkpoint, training code revision, hyperparameters, and resulting weight checksum.

## Evaluation protocol before replacing the current detector

- Use held-out matches, not random adjacent frames from the same match split across train and test.
- Report precision, recall, and AP separately for player, referee, goalkeeper (if separately labelled), and ball.
- Report small/distant ball performance separately.
- Test broadcast panning, zoom, replay graphics, shadows, occlusion, varied lighting, indoor/outdoor, and different kit colours.
- Measure browser download size, first-load time, inference time per frame, and memory on WebGPU and WASM.
- Keep current COCO RF-DETR Nano as fallback until the football model passes real browser tests on footage with documented processing permission.

## References

- RF-DETR licensing: https://roboflow.com/licensing
- RF-DETR component licence details: https://github.com/roboflow/rf-detr
- RF-DETR Nano ONNX model card: https://huggingface.co/onnx-community/rfdetr_nano-ONNX
- Transformers.js repository: https://github.com/huggingface/transformers.js
- SoccerTrack v2 dataset terms and schema: https://atomscott.github.io/SoccerTrack-v2/
- SoccerTrack v2 GSR format divergence and large-file warning: https://atomscott.github.io/SoccerTrack-v2/format-gsr.md
- Football Image Dataset terms and annotation schema: https://github.com/skaczylo/Football-Image-Dataset
- Referee tracking dataset licence: https://huggingface.co/datasets/infactory-ai/referee-tracking

This is an engineering screening record, not legal advice. Obtain legal review of the exact assets and planned commercial deployment before release.
