# Third-party integrations and notices register

**Review date:** 2026-12-12  
**Scope:** Static review of the current `main` application source, repository documentation, and GitHub Actions workflow definitions. This is a working inventory, not a complete software bill of materials, legal opinion, or proof that every upstream licence or data right has been independently verified.

This register deliberately separates software licences from data, media, platform terms, and user-provided content. A permissive licence for code does not automatically license datasets, video footage, player likenesses, logos, or content returned by a service.

## Runtime libraries and model assets

| Component | Observed use / pinned reference | Licence or terms recorded by project | Distribution and follow-up |
|---|---|---|---|
| Transformers.js | Dynamic import from jsDelivr: `@huggingface/transformers@3.8.1` | Apache-2.0, as recorded in the detector licensing decision | Runtime is fetched by the browser, not vendored in the repository. Retain the exact Apache licence and required notices if bundling or redistributing it. Review the exact package contents and transitive dependencies before a packaged/commercial release. |
| RF-DETR Nano ONNX | Hugging Face repository `onnx-community/rfdetr_nano-ONNX`; application records revision `eae21cee0687a91bcf9fa071605c48d7705d2d91` in detection exports | Apache-2.0 for the Nano detection variant, as recorded in the model card and official RF-DETR licensing review | Model files are fetched at runtime. Preserve exact revision, licence, copyright/NOTICE and model-file hashes for a distributable release. Do not substitute RF-DETR Atto/Femto/Pico/XL/2XL/NAS without a new licence review. |
| ONNX Runtime Web | Used as the browser inference backend through Transformers.js | MIT top-level licence recorded by project; exact runtime build may include separately licensed third-party components | Exact resolved version, WebAssembly/WebGPU files and their `ThirdPartyNotices` have not yet been captured. Do not treat the top-level MIT licence as a complete notice inventory. |
| Playwright | CI-only browser testing; pinned install `playwright@1.57.0` | Upstream package licence not yet copied into a release notice bundle | Development/test dependency only; not a production browser runtime dependency. Verify package and browser distribution notices if distributing the test environment. |

## External media players and platform integrations

| Service | Observed integration | Rights / privacy boundary |
|---|---|---|
| YouTube | YouTube IFrame Player API and privacy-enhanced `youtube-nocookie.com` embeds | YouTube controls its player, service, and content terms. A public or embeddable URL is not proof that the user has permission to analyze, download, record, or redistribute the underlying match. |
| Vimeo | Vimeo Player API and `player.vimeo.com` embeds | Vimeo controls its player, service, and content terms. A recognized URL does not grant access or processing rights. |
| Hudl, Veo, Spiideo and direct video links | URL recognition / user-supplied media sources; no general authenticated provider API entitlement is established by URL recognition | Do not bypass logins, paywalls, signed URL restrictions, technical controls, or provider terms. Require the user to have authorization for the actual stream or footage. |
| Google Drive links | URL recognition for user-supplied file links | Recognition does not grant file access or permission. Do not scrape or circumvent sharing controls. |

## Data sources and football content

| Source | Observed use | Project's current rights position |
|---|---|---|
| StatsBomb Open Data | Public GitHub-hosted match event data, including optional 360 data | Upstream source terms and attribution instructions apply. Project documentation records StatsBomb's request for credit and logo when publishing/sharing/distributing analysis based on its data. This is not treated as a blanket commercial, redistribution, or model-training licence. Confirm intended use with StatsBomb before commercial distribution or training. |
| SkillCorner Open Data | Public GitHub-hosted tracking, dynamic event and aggregate samples | Repository code has an MIT licence, but this does not establish the rights for every underlying match tracking record, pose file, event or aggregate. Credit SkillCorner and PySport as requested. Obtain written clarification before commercial use, redistribution or model training. |
| Wyscout event dataset mirror | App fetches processed files from `koenvo/wyscout-soccer-match-event-dataset` on GitHub | Project documentation records the original research dataset as CC BY 4.0, but the processed mirror's provenance and exact correspondence have not been independently established. Prefer the original source and preserve attribution/licence notices. Do not infer that a public mirror grants broader rights. |
| SoccerTrack v2 | Candidate videos and annotations discussed in the dataset register | Source project states CC BY 4.0 for videos and annotations and describes ethics approval/informed consent. Preserve attribution and source evidence; independently consider privacy, publicity, and intended-use constraints. |
| Infactory referee tracking | Reviewed as a candidate dataset | Identified as CC BY-NC 4.0; excluded from commercial-capable training unless separate written commercial permission is obtained. |
| Football Image Dataset | Reviewed as a candidate dataset | Repository claims CC BY 4.0, but uploader rights in underlying broadcast frames remain unverified. Not approved for commercial training until source-footage rights and provenance are established. |
| FIFA Training Centre | External links to coaching articles and session-plan PDFs | Links are references to third-party content, not a licence to copy, host, reproduce, or redistribute articles, diagrams, or PDFs. Keep links attributed and respect the source's terms. |

## GitHub Actions supply chain

The following workflow actions are pinned to immutable commit SHAs in the current workflow definitions:

| Action | Workflow | Pinned ref |
|---|---|---|
| `actions/checkout` | Pages deployment and weekly quality audit | `11d5960a326750d5838078e36cf38b85af677262` (v4) |
| `actions/configure-pages` | Pages deployment | `983d7736d9b0ae728b81ab479565c72886d7745b` (v5) |
| `actions/upload-pages-artifact` | Pages deployment | `56afc609e74202658d3ffba0e8f6dda462b719fa` (v3) |
| `actions/deploy-pages` | Pages deployment | `d6db90164ac5ed86f2b6aed7e0febac5b3c0c03e` (v4) |
| `actions/github-script` | Weekly quality audit failure reporting | `f28e40c7f34bde8b3046d885e986cb6290c5673b` (v7) |

Immutable SHA pinning reduces tag-movement risk but does not replace review of action source, transitive dependencies, permissions, or upstream security advisories. Re-review each action before updating its pinned SHA.

## Required release controls

Before creating a commercial or otherwise distributable release:

1. Generate a complete SBOM for all bundled and runtime-loaded software, including transitive dependencies and exact versions.
2. Capture exact licence, copyright and NOTICE files for the actual Transformers.js package, ONNX Runtime Web build, model repository revision and all other redistributed artefacts.
3. Record SHA-256 hashes for downloaded model and runtime artefacts; confirm the application loads only the reviewed model revision.
4. Review fonts, icons, images, CSS assets, GitHub Actions, test dependencies, and any future integrations at the exact versions used.
5. Confirm each data provider's terms for the intended caching, transformation, display, export, redistribution, commercial use and model-training use. Public availability is not sufficient.
6. Maintain source URL, owner, retrieval date, exact licence/version, attribution text, file hashes and permission evidence for every training/evaluation dataset.
7. Keep user-uploaded footage and identifiable player data out of public repositories unless separate documented rights permit publication. Obtain appropriate permissions for the actual match, participants and intended analysis.
8. Provide a user-accessible third-party notices page/file wherever required by applicable licences. Preserve upstream notices and identify modifications.
9. Have qualified counsel review the actual release artefacts, terms, privacy disclosures, footage rights, and intended jurisdictions and users.

## Explicit non-claims

- This inventory does not certify that all dependencies, data, media, or user uploads are legally cleared.
- It does not grant a licence to any third-party footage, player likeness, club badge, competition mark, dataset, or platform content.
- It does not establish that all remote runtime artefacts are covered by the top-level licence of their parent package.
- It is not a complete SBOM and does not replace exact-version licence retrieval, hash verification, or legal review.
- No repository-wide licence for original Soccer Performance Lab code is selected by this document. That remains an owner decision.

## Maintenance

Update this file whenever a dependency, model revision, external media provider, dataset, GitHub Action, font, icon, image, or runtime asset is added, removed, or changed. Record exact versions and source evidence rather than relying on current upstream web pages or unpinned branch names.
