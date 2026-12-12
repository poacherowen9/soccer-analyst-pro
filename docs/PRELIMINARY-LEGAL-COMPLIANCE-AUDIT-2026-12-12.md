# Preliminary legal and licensing audit

**Review date:** 2026-12-12  
**Scope:** Public repository contents and the licensing/data-source records currently documented in the project. This is an engineering compliance review, not a legal opinion or a certification that the product is lawful in every jurisdiction or use case.

## Executive finding

The project has made several sound licensing choices, but it is **not yet possible to certify the entire platform as legally cleared for redistribution or commercial use**. The current detector choice and the documented SoccerTrack v2 dataset licence are promising. The remaining gaps are mostly about the rights and notices for the complete software/dependency stack, source-footage provenance, and the permissions attached to footage uploaded by each user.

Until the open items below are resolved, do not describe the platform, its full dependency stack, or every dataset as "fully cleared" for commercial distribution.

## Verified positive controls

### 1. RF-DETR Nano detector

The current licensing decision selects RF-DETR Nano-to-Large detection, rather than RF-DETR Atto/Femto/Pico/XL/2XL or NAS. Roboflow's current licensing documentation identifies Nano, Small, Medium and Large detection as Apache-2.0, and distinguishes the other detection sizes under its Platform Model License. The project's stated choice is consistent with that published model-size distinction.

Required controls:
- Keep the exact model family, revision, and source URL pinned.
- Retain the applicable Apache-2.0 licence and upstream copyright/NOTICE information where required.
- Record hashes for the actual model files and exact runtime artefacts before a distributable release.
- Review the actual model card and licence at the exact pinned revision, not only a current marketing or documentation page.
- Do not silently switch to a differently licensed checkpoint.

### 2. SoccerTrack v2

The dataset's official project page and its `LICENSE-DATA` file state that the videos and annotations are released under CC BY 4.0, with attribution required. The project also states that matches were collected with university ethics approval and informed consent. The dataset register's cautious attribution and provenance requirements are appropriate.

Before any public dataset-derived model or product release:
- Save a dated copy of the dataset licence and source terms used for the exact revision.
- Record dataset revision, file checksums, attribution, citation, and any changes.
- Keep the source footage and annotations out of this public application repository unless there is a separate, documented reason and permission to publish them.
- Confirm that the intended use follows the dataset's attribution requirements and any applicable privacy/consent obligations.

### 3. Excluded non-commercial dataset

The Infactory referee-tracking dataset currently identifies itself as CC BY-NC 4.0 and expressly prohibits commercial use without a separate licence. The project's current decision not to use it for a commercial-capable model is correct. Keep it excluded unless written commercial permission is obtained and reviewed.

## Open compliance gaps

### A. No repository-wide project licence is present

The current repository root contains no `LICENSE` file. A public GitHub repository is not automatically open source, and making source code publicly viewable does not grant others permission to copy, modify, redistribute, or commercially reuse it.

**Action required:** The project owner must choose the intended licence for original project code, or explicitly keep the code proprietary/all-rights-reserved. Do not add a licence without the owner's decision. A code licence does not grant rights to third-party models, footage, datasets, logos, or player likenesses.

### B. No consolidated third-party notices inventory is present

The repository contains a detector licensing decision and model licensing documentation, but no root-level consolidated third-party notices inventory was found in the current repository tree. The app documentation identifies Transformers.js and ONNX Runtime Web, with a pinned CDN runtime, and notes that ONNX Runtime distributions may include third-party components.

**Action required before redistribution:**
- Inventory every externally loaded script, runtime, model file, font, icon set, image, and other bundled or remotely served asset.
- Record exact URL, version/revision, checksum where feasible, copyright owner, licence, attribution/NOTICE requirements, and whether the asset is bundled or fetched at runtime.
- Retrieve and retain the exact-version licence and third-party notices for the shipped ONNX Runtime Web build, plus the exact Transformers.js version.
- Verify all other app dependencies and assets, including any used on the separate player form.
- Add a consolidated notices page/file and make required notices accessible to users where the applicable licences require it.

A licence for a package does not automatically establish the licence for every model weight, font, dataset, or transitive dependency it can load.

### C. Dataset rights must be assessed source by source

The Football Image Dataset repository states CC BY 4.0, but the repository's licence statement alone does not independently establish that the uploader controlled all rights in the underlying broadcast frames. The current dataset register already treats this as a candidate requiring further verification. Keep it out of commercial training until source-footage rights and derived-model permissions are documented.

The SoccerTrack v2 project makes a stronger explicit statement that its videos and annotations are CC BY 4.0 and that informed consent was obtained. Preserve the licence evidence and attribution, and do not infer that this licence clears unrelated datasets or user-uploaded match footage.

### D. User-uploaded video permissions are not automatically verified

The app's technical ability to read a local file or direct media URL does not grant the user rights to that video. It also does not grant permission to extract frames, store annotations, identify players, or create derived datasets/models.

**Required product safeguards:**
- Tell users to upload only footage they own or are authorized to process for the stated purpose.
- Do not bypass provider logins, signed URLs, access controls, paywalls, or technical restrictions.
- Do not scrape or import Hudl, Wyscout, Veo, Spiideo, broadcast, or other provider content unless the applicable terms and permissions allow the exact use.
- Do not train or fine-tune models on uploaded footage by default. Any future training use needs a separate, explicit permission path.
- For youth, amateur, or otherwise identifiable players, assess privacy, image/likeness, consent, safeguarding, retention, and applicable state/country rules before enabling sharing or public reports.

### E. Privacy and retention need a release checklist

The current README says workspace data is stored in browser local storage and is not automatically synchronized to a hosted application database. That reduces server-side collection, but it does not eliminate privacy responsibilities. Browser backups, exported reports, shared devices, downloaded footage, and third-party hosting/CDN requests can still expose information.

Before a public release, document:
- What personal/player data is collected or entered.
- Where video, annotations, reports, and backups are stored.
- Whether any data leaves the browser during inference or asset loading.
- Retention/deletion expectations and user controls.
- Whether users may process minors' data and what consent/authorization is required.
- A clear contact and privacy notice appropriate to the actual product operation.

### F. Third-party platform terms remain unreviewed

References to Hudl, Wyscout, StatsBomb, Catapult, STATSports, and other services do not constitute permission to access or reuse their data. A public page, accessible export, or free account does not necessarily grant rights for automated extraction, redistribution, model training, or commercial reuse.

**Rule:** Use only official public datasets/APIs and exports whose terms expressly permit the intended use. Respect rate limits, attribution, account restrictions, and redistribution limits. If the terms are unclear, exclude the source until permission is confirmed.

## Release gate checklist

Do not label a release "commercially cleared" until the owner has reviewed and closed each applicable item:

- [ ] Owner selects a licence for original project code, or confirms proprietary/no-grant status.
- [ ] Complete inventory of all direct and transitive third-party software, fonts, icons, models, and remote assets.
- [ ] Exact pinned licence and NOTICE evidence retained for the model and browser runtimes.
- [ ] Required attribution and notices included in the app/release.
- [ ] Dataset register includes exact revisions, checksums, licences, attribution, and rights evidence.
- [ ] No non-commercial or unclear-rights dataset is used for commercial model training.
- [ ] User footage permission and provider terms are addressed in product copy and workflow.
- [ ] Privacy, consent, retention, and youth-player safeguards are reviewed for the intended markets.
- [ ] Commercial distribution and any jurisdiction-specific issues are reviewed by qualified counsel.

## Sources checked on 2026-12-12

- Roboflow, RF-DETR model licensing: https://roboflow.com/model-licenses/rf-detr
- Roboflow, general licensing: https://roboflow.com/licensing
- SoccerTrack v2 project page: https://atomscott.github.io/SoccerTrack-v2/
- SoccerTrack v2 dataset licence: https://github.com/AtomScott/SoccerTrack-v2/blob/main/LICENSE-DATA
- Football Image Dataset repository: https://github.com/skaczylo/Football-Image-Dataset
- Infactory referee-tracking dataset card: https://huggingface.co/datasets/infactory-ai/referee-tracking

This review is limited to the public repository and public source statements available on the review date. It does not verify the legal authority of every uploader, inspect every binary or transitive dependency, or replace legal advice. Re-check source terms and exact artefacts whenever a model, dataset, runtime, provider integration, or distribution method changes.
