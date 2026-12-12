# Third-party integrations and notices register

**Review date:** 2026-12-12  
**Reviewed checkout:** `793721d` (application source and workflows in this checkout)
**Scope:** Static review of application code, workflow definitions, and the published package metadata for the pinned Transformers.js release. This is a working inventory, not a complete software bill of materials, legal opinion, or proof that every upstream licence or data right has been independently verified. Runtime behavior below is inferred from source; provider-side collection and retention are governed by each provider and were not independently observed.

This register deliberately separates software licences from data, media, platform terms, and user-provided content. A permissive licence for code does not automatically license datasets, video footage, player likenesses, logos, or content returned by a service.

## Browser runtime libraries and model assets

The initial static app load has no third-party JavaScript dependency. The following requests are initiated only when a user invokes the corresponding feature. These are browser-to-provider requests; the app has no application backend or inference API.

| Component | Version / source and actual use | Licence / terms source | Data and remaining uncertainty |
|---|---|---|---|
| Transformers.js | `@huggingface/transformers@3.8.1`, dynamically imported from `cdn.jsdelivr.net` when video detection starts. The 3.8.1 package metadata declares `onnxruntime-web@1.22.0-dev.20250409-89f8206ba4`, `onnxruntime-node@1.21.0`, `sharp@^0.34.1`, and `@huggingface/jinja@^0.5.3`. | Apache-2.0; [versioned package metadata](https://www.npmjs.com/package/@huggingface/transformers/v/3.8.1) and [upstream licence](https://github.com/huggingface/transformers.js/blob/v3.8.1/LICENSE). | The browser fetches code/runtime assets; video frames and inference results are processed locally and are not posted to an app inference service by the inspected code. The app has no lockfile for the CDN module graph; ranges, resolved transitive packages, exact bytes and all package notices remain to be inventoried. `onnxruntime-node` and `sharp` are declared package dependencies but are not browser inference calls. |
| ONNX Runtime Web | Browser backend selected by Transformers.js; package metadata pins `1.22.0-dev.20250409-89f8206ba4`. | MIT; [versioned npm metadata](https://www.npmjs.com/package/onnxruntime-web/v/1.22.0-dev.20250409-89f8206ba4) and [upstream licence/notices](https://github.com/microsoft/onnxruntime/tree/v1.22.0). | Runtime/WASM assets are fetched as needed. Its package declares further dependencies, including `onnxruntime-common@1.22.0-dev.20250409-89f8206ba4` plus semver ranges. The CDN-resolved graph, exact served assets, WebGPU/WASM build contents and all bundled third-party notices have not been independently captured. Do not treat MIT alone as a complete notice inventory. |
| RF-DETR Nano ONNX | `onnx-community/rfdetr_nano-ONNX`, revision `eae21cee0687a91bcf9fa071605c48d7705d2d91`. The app passes this revision to the Transformers.js pipeline and includes it in detection exports. Weights/config are fetched from Hugging Face on first use. | Model card [at the pinned revision](https://huggingface.co/onnx-community/rfdetr_nano-ONNX/tree/eae21cee0687a91bcf9fa071605c48d7705d2d91); RF-DETR [licensing guidance](https://roboflow.com/licensing). The model card identifies this Nano model as Apache-2.0. | No video frames or detection output are sent to a model API by the inspected code; the browser requests model files and sends ordinary HTTP request metadata to the host. Archive the actual files, hashes and licence/NOTICE evidence before redistribution. Other RF-DETR variants have different licensing considerations; review them separately. |
| Playwright | CI only: `playwright@1.57.0`, installed by both workflows; Chromium is installed by Playwright's browser installer. | Apache-2.0; [versioned package metadata](https://www.npmjs.com/package/playwright/v/1.57.0) and [upstream licence](https://github.com/microsoft/playwright/blob/v1.57.0/LICENSE). | Not loaded by the production app. The installed browser build and CI runner are additional supply-chain components, not pinned in a repository lockfile. |

`onnxruntime-node`'s package metadata lists version `1.21.0` and MIT; `sharp` and `@huggingface/jinja` use ranges in the Transformers.js package metadata. Their exact CDN resolution and relevance to a browser-only import have not been established here. This register records package metadata, not a complete resolved SBOM.

## External media players and platform integrations

| Service | Observed integration and trigger | Requests / user disclosure |
|---|---|---|
| YouTube | IFrame Player API and privacy-enhanced `youtube-nocookie.com` embed, loaded when a YouTube link is used. | Browser requests the API/player and selected video from YouTube; provider receives normal connection/request metadata. Visible video rights/privacy notice tells users that embedded providers are contacted. [YouTube Terms](https://www.youtube.com/t/terms) and [API policies](https://developers.google.com/youtube/terms/developer-policies) apply; embedding does not grant rights to analyze or reuse footage. |
| Vimeo | Vimeo Player API and `player.vimeo.com` embed, loaded when a Vimeo link is used. | Browser requests the player/media and sends normal request metadata. Visible video rights/privacy notice discloses provider connections. [Vimeo Terms](https://vimeo.com/terms) and content rights remain separate. |
| Hudl, Veo, Spiideo | URL recognition for selected link formats; this does not establish a general authenticated provider API or guaranteed access. | Only a supported embed or direct source URL causes a browser request; recognition alone is not evidence that the app authenticated, fetched, or processed the content. Provider-specific terms were not independently reviewed; check the current terms and any account agreement. Do not bypass access controls. |
| Google Drive | URL recognition for selected file links; no general API entitlement is implied. | A supported embed causes a browser request to Google Drive. Its [Terms of Service](https://policies.google.com/terms) and sharing/access controls apply; recognition does not grant file access or reuse rights. |
| Direct video URLs / local files | Direct URLs are fetched from their source host; local files are read in the browser. | Source host receives requests for direct URLs. The UI says local files are analyzed in-browser and not intentionally uploaded to an app backend; direct media URLs are requested from their source hosts. No app-side video upload endpoint was found. |

## Data sources and football content

| Source | Runtime call and data requested | Licence/terms, attribution and status |
|---|---|---|
| StatsBomb Open Data | On user request, browser GETs match lists, event/lineup files and optional 360 files from `raw.githubusercontent.com/hudl/open-data/...`. Only public competition/season/match identifiers are in paths; no workspace records or footage are sent by this loader. | [Upstream repository README and terms](https://github.com/hudl/open-data) asks for StatsBomb attribution and its logo when publishing/sharing/distributing analysis using its data. The app provides a source notice and source credit in its report; it is not a blanket commercial, raw-data redistribution or training grant. Confirm intended use with StatsBomb. |
| SkillCorner Open Data | On user request, browser GETs public aggregate CSVs, match index and selected match event/phase files from `raw.githubusercontent.com/SkillCorner/opendata/...`. Requested public match IDs/path are sent; no workspace records or footage are sent by these loaders. Tracking files are not downloaded by the sample importer. | [Repository README](https://github.com/SkillCorner/opendata) and [MIT code licence](https://github.com/SkillCorner/opendata/blob/master/LICENSE). The MIT file is software-oriented and does not establish rights for every underlying match dataset. The UI credits SkillCorner and PySport and says not to redistribute raw data or train commercially without written permission. Obtain clarification for commercial use, redistribution and training. |
| Wyscout Soccer Match Event Dataset | On user request, browser GETs a chosen match JSON, player/team reference JSON and README/index from `raw.githubusercontent.com/koenvo/wyscout-soccer-match-event-dataset/...`. The chosen public match ID is included in the request path; returned records are stored in browser `localStorage` and can be exported. No user roster/workspace data is sent by these GETs. | The mirror [README](https://github.com/koenvo/wyscout-soccer-match-event-dataset) says its processed data sets are CC BY 4.0 and cites the original [Figshare collection](https://figshare.com/collections/Soccer_match_event_dataset/4415000). This is the mirror maintainer's statement; uploader authority and provenance/exact correspondence have not been independently established. In-app attribution on the Wyscout panel/exports is not currently evident. Add and preserve source citation, attribution and change notice only with accurate provenance; do not infer broader rights. |
| Other candidate datasets (SoccerTrack v2, Infactory referee tracking, Football Image Dataset) | No runtime calls identified in the app for these sources; candidates are discussed in [the dataset register](FOOTBALL-DATASET-REGISTER.md). | The register documents CC BY 4.0, CC BY-NC 4.0, or unconfirmed/unclear rights as reported by the respective sources. These statements do not verify uploader authority over footage or all downstream rights. Do not infer approval for runtime use, training or redistribution. |
| FIFA Training Centre | App contains external links to coaching articles and session-plan PDFs; no dataset import call identified. | Links are references only. Source terms govern reuse; a link is not permission to copy, host, reproduce or redistribute the content. |

The StatsBomb and SkillCorner endpoints use the mutable `master` branch and the Wyscout mirror uses mutable `main`; the app does not pin these data snapshots. Exact dataset-file versions and hashes are therefore not reproducible from the current URLs alone.

### Network and user-facing disclosure

The app stores workspace records in browser `localStorage`. The inspected optional loaders make browser-to-provider GET requests; no request code was found that posts the workspace, local video frames, dataset results, or detection results to an app server. Provider requests still disclose ordinary network metadata (such as IP address, requested resource and browser headers) to the relevant host. The video rights/privacy notice already tells users about model, player, media-source and public-data connections and says providers may receive ordinary request information; users should see this before using those optional features. Actual provider-side collection/retention is not established by this review.

Visible attribution currently exists for StatsBomb and SkillCorner, including credit guidance in their report/data interfaces. The Wyscout loader has no evident source attribution or rights caveat in its user-facing panel or exports, although the backing mirror is unverified. Treat this as a disclosure/attribution gap, not as evidence of clearance. Exported analysis based on any source must retain that source's required attribution and notices when applicable.

## GitHub Actions supply chain

The following workflow actions are pinned to immutable commit SHAs in the current workflow definitions:

| Action | Workflow | Pinned ref and licence source |
|---|---|---|
| `actions/checkout` | Pages deployment and weekly quality audit | `11d5960a326750d5838078e36cf38b85af677262` (v4); [MIT licence at pinned ref](https://github.com/actions/checkout/blob/11d5960a326750d5838078e36cf38b85af677262/LICENSE) |
| `actions/configure-pages` | Pages deployment | `983d7736d9b0ae728b81ab479565c72886d7745b` (v5); [MIT licence at pinned ref](https://github.com/actions/configure-pages/blob/983d7736d9b0ae728b81ab479565c72886d7745b/LICENSE) |
| `actions/upload-pages-artifact` | Pages deployment | `56afc609e74202658d3ffba0e8f6dda462b719fa` (v3); [MIT licence at pinned ref](https://github.com/actions/upload-pages-artifact/blob/56afc609e74202658d3ffba0e8f6dda462b719fa/LICENSE) |
| `actions/deploy-pages` | Pages deployment | `d6db90164ac5ed86f2b6aed7e0febac5b3c0c03e` (v4); [MIT licence at pinned ref](https://github.com/actions/deploy-pages/blob/d6db90164ac5ed86f2b6aed7e0febac5b3c0c03e/LICENSE) |
| `actions/github-script` | Weekly quality audit failure reporting | `f28e40c7f34bde8b3046d885e986cb6290c5673b` (v7); [MIT licence at pinned ref](https://github.com/actions/github-script/blob/f28e40c7f34bde8b3046d885e986cb6290c5673b/LICENSE.md) |

Immutable SHA pinning reduces tag-movement risk but does not replace review of action source, transitive dependencies, permissions, or upstream security advisories. These actions run in GitHub-hosted Actions and the site is deployed using GitHub Pages; no paid API or inference service is configured. GitHub usage remains subject to account-plan quotas and the [GitHub Terms of Service](https://docs.github.com/en/site-policy/github-terms/github-terms-of-service), so this is not a guarantee of zero cost at every usage level. Re-review each action before updating its pinned SHA.

The workflows send source checkout/build and test activity to GitHub Actions. The Pages workflow publishes the static site files to GitHub Pages. The weekly workflow uses `actions/github-script` to create or comment on an issue after a failed run, sharing the run URL, commit SHA and trigger type; it does not send local workspace data or footage. CI installs Playwright `1.57.0` and its browser for tests. The README's local smoke-test command is also pinned to `1.57.0`.

## Required release controls

Before creating a commercial or otherwise distributable release:

1. Generate a complete SBOM for all bundled and runtime-loaded software, including CDN-resolved transitive dependencies and exact versions. The current static site has no dependency lockfile, and the Transformers.js CDN package graph is not fully resolved here.
2. Capture exact licence, copyright and NOTICE files for the actual Transformers.js package, ONNX Runtime Web build, model repository revision and all other redistributed artefacts.
3. Record SHA-256 hashes for downloaded model and runtime artefacts; confirm the application continues to request revision `eae21cee0687a91bcf9fa071605c48d7705d2d91`.
4. Review fonts, icons, images, CSS assets, GitHub Actions, test dependencies, and any future integrations at the exact versions used.
5. Confirm each data provider's terms for the intended caching, transformation, display, export, redistribution, commercial use and model-training use. Public availability is not sufficient; in particular, verify the Wyscout mirror's provenance and rights before relying on its CC BY attribution.
6. Maintain source URL, owner, retrieval date, exact licence/version, attribution text, file hashes and permission evidence for every training/evaluation dataset.
7. Keep user-uploaded footage and identifiable player data out of public repositories unless separate documented rights permit publication. Obtain appropriate permissions for the actual match, participants and intended analysis.
8. Provide user-accessible privacy and third-party notices before optional external requests where appropriate, and a notices page/file wherever required by applicable licences. Preserve upstream notices and identify modifications. Add source attribution to Wyscout interfaces and exports only after establishing what source material the mirror contains.
9. Have qualified counsel review the actual release artefacts, terms, privacy disclosures, footage rights, and intended jurisdictions and users.

## Explicit non-claims

- This inventory does not certify that all dependencies, data, media, or user uploads are legally cleared.
- It does not grant a licence to any third-party footage, player likeness, club badge, competition mark, dataset, or platform content.
- It does not establish that all remote runtime artefacts or transitive packages are covered by the top-level licence of their parent package.
- It is not a complete SBOM and does not replace exact-version licence retrieval, hash verification, or legal review.
- No repository-wide licence for original Soccer Performance Lab code is selected by this document. That remains an owner decision.

## Maintenance

Update this file whenever a dependency, model revision, external media provider, dataset, GitHub Action, font, icon, image, or runtime asset is added, removed, or changed. Record exact versions and source evidence rather than relying on current upstream web pages or unpinned branch names.
