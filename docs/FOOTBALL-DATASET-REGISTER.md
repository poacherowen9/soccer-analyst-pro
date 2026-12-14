# Football video and annotation dataset register

Updated: 2026-12-13

This register is a rights-and-fit screening record for future football-specific model training and evaluation. Do not download third-party footage into the public app repository or train commercial weights from a dataset until its licence, provenance, and the rights in the underlying footage have been checked.

## Safest training-data path

**Preferred for a future commercial model:** collect match footage directly from teams, clubs, leagues, or camera owners under written permissions that expressly cover:
- recording and extracting still frames;
- annotating players, referees, goalkeepers, ball, teams, jersey numbers and events;
- training, validating and distributing commercial machine-learning models derived from those annotations;
- sublicensing or distributing resulting model weights as part of Soccer Performance Lab;
- retaining and processing footage for the stated purposes.

Use informed participant/guardian consent where appropriate, and avoid unnecessary names or personal identifiers. Keep signed permission records outside the public repository. This gives the project a clearer chain of rights than relying on an open dataset whose upstream footage provenance may be difficult to audit.

## In-app public data integrations

These sources are already referenced by the application. Their presence in the app does not mean every possible use is permitted.

| Source | What the upstream source says | Safe current boundary |
|---|---|---|
| [StatsBomb Open Data](https://github.com/hudl/open-data) | The upstream README says selected leagues are freely available for research projects and genuine interest in football analytics. It asks users who publish, share, or distribute research, analysis, or insights based on the data to identify StatsBomb as the source and use its logo from the Media Pack. It does not provide a blanket commercial-product or model-training licence. | Use only within the source's stated research/genuine-interest context and follow its attribution/logo request. Do not redistribute raw data, train commercial weights, or make it a commercial product data source unless StatsBomb confirms that intended use in writing. |
| [SkillCorner Open Data](https://github.com/SkillCorner/opendata) | The repository describes 10 matches of broadcast tracking data and season aggregates, released in a joint initiative with PySport. It has an MIT licence, but the licence text is software-oriented and the repository also contains third-party match data. The README asks users to credit SkillCorner and notes the data's research/community purpose. | Do not assume the repository's MIT code licence automatically grants commercial redistribution, model training, or sublicensing rights for every tracking record, body-pose file, dynamic event, and aggregate. Credit SkillCorner and PySport. Obtain written clarification for commercial use, redistribution, or model training; until then, do not republish raw data or use it in commercial model training. |
| [Wyscout Soccer Match Event Dataset](https://figshare.com/collections/Soccer_match_event_dataset/4415000) | The original Pappalardo/Massucco Figshare collection is identified by the associated research paper and CC BY 4.0 terms in dataset documentation. The app currently reads a processed copy from a third-party GitHub mirror (koenvo/wyscout-soccer-match-event-dataset), not directly from Figshare. | Preserve the original dataset citation, attribution, CC BY 4.0 notice, and change notice where applicable. Verify that the processed mirror contains the same licensed dataset and no additional unlicensed material. Prefer the original Figshare source for future imports. CC BY 4.0 permits commercial reuse of licensed material with attribution, but does not grant unrelated privacy, publicity, trademark, or other third-party rights. |

### Additional source conditions

- Public access is not itself a licence. Check the source's actual terms for the specific use: local analysis, caching, exports, redistribution, model training, derived weights, and commercial use are distinct activities.
- Do not bypass logins, paywalls, signed URLs, rate limits, or provider technical controls.
- Do not treat a repository's MIT licence as covering data unless the rights holder clearly says that the data files are included.
- Keep source attribution with exported reports where required. Do not use a provider's logo or name in a way that implies sponsorship or endorsement.
- If a provider's terms are ambiguous, disable that source for the questionable use until written permission is obtained.

## Public candidates

| Dataset | Published licence | Content and value | Current decision |
|---|---|---|---|
| [IDSSE Sportec Open Tracking & Event Data](https://huggingface.co/datasets/pysport/idsse-data) | CC BY 4.0 | Seven complete Bundesliga 2022/23 matches with 25 Hz player/ball tracking and synchronized events; no video. | **Selected for pitch-space tactical validation only.** Use the new Kloppy-based exporter to feed the existing tracking-data analyzer. Not suitable for detector/MOT evaluation because there is no corresponding video. |
| [SoccerTrack v2](https://atomscott.github.io/SoccerTrack-v2/) | CC BY 4.0 for videos and annotations; repository code MIT | 10 full panoramic 4K amateur matches, roughly 900 minutes, with per-frame track IDs, player roles, jersey numbers, team side, pitch coordinates, and ball-action labels. Published project documentation states university ethics approval and informed consent. | **Selected for pitch-space and full-pitch video evaluation, but MOT benchmark access is currently blocked.** The public Google Drive mirror returned raw calibration assets for 128057 but no required `mot/` annotations in the attempted download, so the held-out visual MOT notebook correctly stops instead of inventing ground truth or substituting training labels. The official Hugging Face dataset is the canonical source but requires sign-in and acceptance of its access gate; do not ask the user to share credentials or accept terms they have declined. The GSR release files are COCO-style JSON objects, not the flat array described in the nominal schema, and can be about 2.7 GB per half. The streaming adapter is `scripts/export_soccertrack_gsr_csv.py`; it writes app-compatible CSV without loading the full JSON into memory and maps source-side labels to coach-selected ours/opponent sides. Use GSR for pitch-space validation when the relevant public files are available; do not describe the MOT/video pipeline as benchmarked until a held-out video plus its matching MOT labels have actually been obtained and evaluated. This panoramic full-pitch camera is not a substitute for separate broadcast-camera evaluation. |
| [TeamTrack](https://atomscott.github.io/TeamTrack/) | The creator-linked Kaggle dataset `atomscott/teamtrack` is marked **MIT** (reported for v6 in [public issue #7](https://github.com/AtomScott/TeamTrack/issues/7)); the official project page links directly to that Kaggle listing. The official code repository's MIT licence is separate. An associated anonymous Zenodo mirror declares CC BY 4.0 but is not relied on for provenance. | 155.5 minutes across soccer, basketball, and handball, with 4.37M annotated boxes and persistent IDs. Kaggle v6 issue #7 reports a paired 30-second soccer-side test sequence with `img1.mp4`, `gt/gt.txt`, and `seqinfo.ini` (750 frames, 25 fps, 6500×1000). | **Provisional internal evaluation candidate.** A public no-token KaggleHub v1.0.3 notebook now downloads only the reported test sequence, preflights video/GT metadata, and displays first/middle/last annotation overlays and requires explicit human confirmation that the sampled boxes represent people and that identities/boxes align before scoring; ByteTrack's nominal gap buffer is set to two sampled frames to match the motion baseline's missed-frame tolerance. The dataset author has not answered whether the MIT declaration explicitly covers both video and annotations or whether splits are grouped by parent match. Do not redistribute source media, train on this dataset, or claim match-level generalisation until those questions are resolved. A sequence-level pilot score is not yet available; notebook has not been run against the live files, and the checkpoint's training-data exclusion is unverified. |
| [SoccerNet-Tracking](https://www.soccer-net.org/) | Access-controlled; raw video access is described by the official SoccerNet sources as gated and NDA-protected | Soccer tracking benchmark with player/referee/ball boxes and persistent tracklets, potentially useful for broadcast-camera MOT. | **Not selected.** The official raw-video access terms require an NDA and restrict use to research/non-commercial purposes, which conflicts with the project's no-NDA requirement and commercial-capable rights policy. Do not use unofficial mirrors as a workaround. Revisit only if the rights holder publishes a clearly compatible licence and access route. |
| [SportsMOT](https://github.com/MCG-NJU/SportsMOT) | Official project terms include CC BY-NC 4.0 and restrictions on redistribution | 240 short sports clips across football, basketball, and volleyball, with MOT annotations. | **Not selected for the core benchmark.** Despite some third-party download catalogues displaying CC BY 4.0, the official project terms are the controlling source and include non-commercial restrictions. Do not use for a commercial-capable model or redistribute its data. |
| [Alfheim Stadium](https://datasets.simula.no/alfheim/) | Non-commercial research only, per the dataset publisher | Two complete professional matches with multi-camera/panoramic video and 20 Hz sensor-measured home-player positions; a third match includes a small manually extracted ball-position subset. | **Not selected.** The publisher restricts use to non-commercial research, and the sensor data does not provide complete two-team persistent image-space MOT labels. It is a valuable academic localization reference, but does not fit the project's commercial-capable rights policy. |
| [More Than a Hack 2027](https://github.com/metrica-sports/more-than-a-hack-2027) | Match assets are separately licensed for competition use only; repository MIT licence does not cover them | One LaLiga match with tactical/broadcast video, automatic player/ball tracking, homography and a public five-minute possession-label window. | **Not selected.** Match assets require enrollment and acceptance of competition terms, and use is restricted to the competition. The public five-minute label file alone cannot validate our model without the restricted match tracking/video. Do not enroll or accept terms for this project. |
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
