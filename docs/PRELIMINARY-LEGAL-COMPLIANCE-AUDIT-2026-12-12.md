# Preliminary legal and licensing audit

**Review date:** 2026-12-12  
**Scope:** Public repository contents, observed application integrations, and the licensing/data-source records currently documented in the project. This is an engineering compliance review, not a legal opinion or a certification that the product is lawful in every jurisdiction or use case.

## Executive finding

The project has made several sound licensing choices, but it is **not yet possible to certify the entire platform as legally cleared for redistribution or commercial use**. The selected RF-DETR Nano model family has a permissive published licence, and SoccerTrack v2 publishes a CC BY 4.0 licence for its videos and annotations. Important open work remains for the complete software/dependency stack, third-party notices, footage provenance, user-upload permissions, player privacy, and product disclosures.

Do not describe the platform, its full dependency stack, every dataset, or all user-uploaded footage as "fully cleared" for commercial distribution until the applicable checks are closed.

## Verified positive controls

### 1. RF-DETR Nano detector

The current licensing decision selects RF-DETR Nano-to-Large detection, rather than RF-DETR Atto/Femto/Pico/XL/2XL or NAS. Roboflow's current licensing documentation identifies Nano, Small, Medium and Large detection as Apache-2.0 and distinguishes the other detection sizes under its Platform Model License. The project's stated choice is consistent with that published model-size distinction.

Required controls:
- Keep the exact model family, revision, and source URL pinned.
- Retain the applicable Apache-2.0 licence and upstream copyright/NOTICE information where required.
- Record hashes for the actual model files and exact runtime artefacts before a distributable release.
- Review the actual model card and licence at the exact pinned revision, not only a current marketing or documentation page.
- Do not silently switch to a differently licensed checkpoint.

### 2. SoccerTrack v2

The dataset's official project page and its `LICENSE-DATA` file state that the videos and annotations are released under CC BY 4.0, with attribution required. The project also states that matches were collected with university ethics approval and informed consent. This is stronger provenance information than a bare licence label, but it is still a statement by the dataset publisher, not an independent audit of every participant release or every downstream use.

Before any public dataset-derived model or product release:
- Save a dated copy of the dataset licence and source terms used for the exact revision.
- Record dataset revision, file checksums, attribution, citation, and any changes.
- Keep the source footage and annotations out of this public application repository unless there is a separate, documented reason and permission to publish them.
- Confirm that the intended use follows the dataset's attribution requirements and any applicable privacy/consent obligations. CC BY 4.0 does not itself grant every third-party privacy, publicity, trademark, or other right.

### 3. Excluded non-commercial dataset

The Infactory referee-tracking dataset currently identifies itself as CC BY-NC 4.0 and expressly prohibits commercial use without a separate licence. The project's current decision not to use it for a commercial-capable model is correct. Keep it excluded unless written commercial permission is obtained and reviewed.

## Open compliance gaps

### A. No repository-wide project licence is present

The current repository root contains no `LICENSE` file. **This absence is not, by itself, proof of an infringement or that the owner is doing something illegal.** GitHub's guidance says that without a project licence, default copyright law applies and the owner generally retains rights in the original code; a public GitHub repository nevertheless allows other GitHub users to view and fork it under GitHub's Terms of Service. A public repository without a chosen open-source licence is not the same thing as an openly licensed codebase.

Owner decision still needed:
- Choose a licence for original project code if you want others to reuse, modify, and redistribute it; or
- Keep the original code proprietary/all-rights-reserved and make that intention clear in a short notice, after confirming that you own or control the rights in all code being covered.

Do not add an open-source licence without the owner's decision. A project-code licence does not grant rights to third-party models, footage, datasets, logos, player likenesses, or contributions whose authors have not granted the necessary rights. Check contributor/Copilot terms and ownership before applying a blanket licence to all repository content.

### B. Third-party software, model, and asset notices are not yet complete

The repository contains a detector licensing decision but no root-level consolidated third-party notices inventory was found in the current repository tree.

Observed integrations in the current app include:
- Transformers.js 3.8.1 loaded from jsDelivr at runtime.
- RF-DETR Nano ONNX model assets fetched from Hugging Face at the pinned model revision.
- ONNX Runtime Web components used by the browser inference stack; exact transitive runtime artefacts and their notices still need to be verified at the shipped revision.
- YouTube's privacy-enhanced embed host and YouTube player API, and Vimeo's player/API, when users choose to load those providers.
- StatsBomb Open Data and SkillCorner Open Data retrieved from public GitHub raw-content URLs when the user loads those samples.
- Wyscout event data retrieved from a public GitHub raw-content source.
- External FIFA Training Centre links opened when users choose a source reference.

These are observed code integrations, not a complete legal inventory. Before redistribution or commercial release:
- Inventory every direct and transitive script, runtime, model file, font, icon, image, dataset, GitHub Action, and other externally supplied asset.
- Record exact URL, version/revision, checksum where feasible, copyright owner, licence, attribution/NOTICE requirements, and whether the asset is bundled or fetched at runtime.
- Retrieve and retain exact-version licence and third-party notices for Transformers.js, ONNX Runtime Web and its actual WASM/WebGPU distributions, and the pinned model.
- Review the licences of all dependencies and GitHub Actions used in build/deploy workflows. Pin third-party Actions to reviewed immutable commit SHAs as a supply-chain hardening measure.
- Verify that the public StatsBomb, SkillCorner and Wyscout source repositories permit the exact data use, caching, transformation, export, and redistribution intended by the app. Public availability is not a substitute for checking the applicable terms.
- Add a consolidated notices page/file and make required notices accessible to users where applicable.

A package's top-level licence does not automatically establish the licence for every model weight, transitive dependency, dataset, font, or remote asset it can load.

### C. Dataset rights must be assessed source by source

The Football Image Dataset repository states CC BY 4.0, but the repository's licence statement alone does not independently establish that the uploader controlled all rights in the underlying broadcast frames. Keep it out of commercial training until source-footage rights and derived-model permissions are documented.

The SoccerTrack v2 project makes a stronger explicit statement that its videos and annotations are CC BY 4.0 and that informed consent was obtained. Preserve the licence evidence and attribution, and do not infer that this licence clears unrelated datasets or user-uploaded match footage.

The app's StatsBomb, SkillCorner and Wyscout references need source-specific treatment:
- **StatsBomb Open Data:** the upstream README describes the data as freely available for research projects and genuine interest in football analytics, and asks users to credit StatsBomb and use its logo when publishing, sharing, or distributing research, analysis, or insights. This is not a blanket commercial-product or model-training licence. Keep it out of a commercial product/data redistribution or model-training pipeline unless StatsBomb confirms the intended use in writing.
- **SkillCorner Open Data:** the repository shows an MIT licence, but its README describes the repository as containing both code and match/season data. Do not assume the code's MIT licence automatically covers every underlying match tracking record, body-pose file, dynamic event, or aggregate. Obtain explicit dataset-use/redistribution terms from SkillCorner or keep the data in a non-redistributed, source-permitted evaluation-only use until clarified. Credit SkillCorner and PySport as requested by the source.
- **Wyscout event data:** the app currently fetches a processed mirror on GitHub. The upstream research dataset is identified by its paper/figshare collection and CC BY 4.0 terms in the source documentation, but the project should preserve the original dataset citation and attribution, verify the mirror's provenance and exact files, and preferably source future imports from the original Figshare collection rather than treating the mirror itself as the rights holder. CC BY 4.0 requires attribution and does not grant unrelated privacy, publicity, or trademark rights.

The app should not imply that an open repository, sample file, or free download automatically permits commercial redistribution or model training.

### D. User-uploaded video permissions are not automatically verified

The app's technical ability to read a local file or direct media URL does not grant the user rights to that video. It also does not grant permission to extract frames, store annotations, identify players, or create derived datasets/models.

Required product safeguards:
- Tell users to upload only footage they own or are authorized to process for the stated purpose.
- Do not bypass provider logins, signed URLs, access controls, paywalls, geo-restrictions, or technical restrictions.
- Do not scrape or import Hudl, Wyscout, Veo, Spiideo, broadcast, or other provider content unless the applicable terms and permissions allow the exact use.
- Do not train or fine-tune on uploaded footage by default. Any future training use needs a separate, explicit permission path.
- Before enabling sharing or public reports about identifiable players, assess privacy, image/likeness, consent, safeguarding, retention, and applicable state/country rules, especially for youth players.

### E. Privacy and retention need a complete policy

The current README says workspace data is stored in browser local storage and is not automatically synchronized to a hosted application database. The app is a static GitHub Pages site, and local video-file inference is performed in the browser. This reduces server-side collection by the project, but it does **not** mean the entire app is offline or that no data is sent to third parties.

The Video analysis page now contains a footage-rights and privacy notice; the player self-assessment also warns against sensitive information and explains manual sharing. These are partial notices, not an operator-specific privacy policy or a parental-consent process. Confirm the operator and contact method before publishing a policy or contact route; do not invent them.

Observed network/privacy considerations:
- The app loads its inference library from jsDelivr and model assets from Hugging Face. These hosts can receive ordinary connection metadata such as IP address and request details when assets are fetched.
- If a user chooses to load YouTube or Vimeo content, the browser connects to those providers and their player services under their own terms and privacy practices.
- If a user chooses to load StatsBomb, SkillCorner, or Wyscout samples, the browser requests files from their public GitHub-hosted sources.
- The app's local workspace and separate player self-assessment flow use browser-side storage and manual JSON export/import; the app does not provide a shared hosted database. Exported files can contain identifiable player information and must be handled securely by the user.
- A direct media URL is fetched by the browser from its source host; local-file processing and remote-URL playback/sampling should not be described as identical privacy flows.

#### Personal-data and retention map (preliminary)

| Data and purpose | Location and boundaries |
| --- | --- |
| Roster names and positions; prospect names, school/club, graduation year, contact history and notes; match events, coaching plans and annotations | Main workspace `spl-workspace-v1` in the current origin's browser localStorage, for coaching and recruiting workflows. Free text and imports can contain additional personal or sensitive information; avoid medical and other sensitive data. |
| GPS/testing values, session exertion and workload, match performance ratings and coach-entered assessments | Main workspace and, for saved player-performance evaluations, separate `spl-player-performance-v1` localStorage. These are user-entered or imported data and assessments, not independently verified measurements. |
| Player self-assessment name, position, ratings and free text | Form state in the browser and a manually downloaded JSON response; a coach may import it into the workspace. It is not automatically sent to a coach. |
| Local footage, sampled frames, video URLs, timestamps, labels and detection results | Local files are opened in the browser; selected remote media and embeds contact their providers. Annotations, derived results and exports can identify players even when source video is not saved in the workspace. URLs may themselves contain sensitive access tokens; avoid sharing them. |
| Public dataset records, including names and birth dates when present | User-triggered GitHub-hosted data requests and workspace imports; public availability does not establish permission for every use or remove privacy obligations. |
| Backups, reports and other JSON/CSV or media exports | Files downloaded to the device or manually shared are separate copies; workspace deletion does not delete these, the original footage, recipient copies or third-party records. |

Stored data generally persists until removed by the user or browser; there is no defined time-based retention policy. The performance history retains at most 200 entries when saved or imported, but that limit does not remove other copies. Individual workspace deletion is not necessarily a cascading erasure of related records, exports, or the separate performance history. Clear site data for the relevant origin/browser profile to remove browser-stored copies, after preserving any authorized backup; separately delete downloaded files and arrange deletion with recipients where appropriate. Browser caches, device backups and provider-held data require separate consideration. Shared device accounts can expose locally stored data; localStorage is not a confidential multi-user access-control system.

The static site is served by GitHub Pages; GitHub and other contacted hosts may process connection/request information under their own practices. No first-party analytics or telemetry was identified in the reviewed application code, but this is not a guarantee about hosting, provider cookies, browser behavior or future changes. Complete a browser network/storage verification, including provider embeds and caches, before claiming the inventory is exhaustive.

Before broader use, complete a clear, accessible operator-specific privacy policy that explains:
- What player/user data is entered or generated.
- What is stored locally, how to clear it, and that browser storage is not a secure team database.
- Which third parties receive requests when users activate model downloads, data imports, or video embeds.
- Whether video frames are sent anywhere. Do not claim that all processing is local unless the actual code path and browser network behavior have been verified.
- Retention/deletion expectations, exports, backups, and user controls.
- Whether users may process minors' data and what consent/authorization is required.
- A contact method and privacy notice appropriate to the actual operator and intended markets.

If the service is directed to children or knowingly collects personal information online from children under 13, obtain a COPPA-specific review before launch. The FTC identifies children's images and videos as personal information in covered contexts. A general coach-facing tool used by adults is not automatically child-directed, but identifiable youth-player footage still raises privacy, consent, and safeguarding considerations under other laws and policies.

**Current COPPA timing matters:** the FTC's 2025 amendments became effective June 23, 2025, and the general compliance date was April 22, 2026. This audit is dated December 2026, so a covered operator cannot rely on the former transition period. The FTC's current compliance guide describes notice, verifiable parental consent, parental access/deletion rights, reasonable security, and retention/deletion duties. A simple statement asking for parent permission is not a substitute for the required COPPA process. Do not enable child-directed or knowingly under-13 collection workflows until the actual operator, data flows, consent mechanism, third-party disclosures, and retention practices have been reviewed against the current rule.

#### Youth safeguarding: proposed release workflow

Before any intended youth use, the operator and team should document the purpose and minimum data needed, applicable team/competition rules, authorized access and restricted sharing, and a retention and deletion process covering exports and recipients. Verify participant and parent/guardian permissions where required, record the basis and scope without putting sensitive documents in this public repository, and provide a way to request deletion. Do not publish identifiable footage or reports without appropriate authorization. Escalate safeguarding concerns through an appropriate qualified local channel, not a public issue. These steps do not establish COPPA compliance; covered under-13 collection requires a separately reviewed process.

#### Incident response: minimum operating procedure

Before broader use, the operator must assign a private reporting channel and responsible responder; the repository's [security policy](../SECURITY.md) describes vulnerability reporting but does not establish a privacy contact or notification process. For a suspected exposure:

1. Contain further access or sharing where possible; preserve relevant evidence securely without publishing personal data, footage or credentials.
2. Record when the incident was discovered, affected systems and data, possible recipients, and actions taken; avoid collecting unnecessary additional data.
3. Assess risks, including youth data, and promptly obtain legal advice on applicable notification recipients, deadlines and preservation obligations. Do not assume every incident is a reportable breach or that a single jurisdiction's deadline applies.
4. Notify affected people, institutions, providers or authorities as required through appropriate private channels; document decisions and communications.
5. Remediate, verify the fix, review deletion of exposed copies where feasible, and record lessons and follow-up. Never promise deletion of copies outside the operator's control.

### G. School and education-record use may trigger FERPA obligations

If a school, college, district, or other covered educational institution uses the product with personally identifiable information from education records, the institution must determine an applicable FERPA basis before disclosing records to the operator. Under the school-official exception, the provider must perform an institutional service/function for which the school would otherwise use employees, be under the school's direct control regarding use and maintenance of education records, meet the institution's legitimate-educational-interest criteria, and comply with restrictions on use and redisclosure. The Department of Education recommends that schools check whether an app is approved by their administration and IT team; a written agreement is a best practice.

The app must not claim FERPA compliance merely because records are stored in a browser or because a coach has access. Before offering school deployment or processing school-provided records:
- Determine whether the operator is acting for a covered institution and under what FERPA exception or consent.
- Document permitted purposes, access controls, retention/deletion, redisclosure restrictions, incident handling, and return/destruction of records.
- Execute appropriate written terms with the institution and ensure the institution retains required direct control.
- Do not use education records for unrelated analytics, advertising, model training, or product development unless separately authorized under a valid legal basis.

Source: U.S. Department of Education, Protecting Student Privacy FAQ: https://studentprivacy.ed.gov/frequently-asked-questions

### H. Cross-border privacy and accessibility scope

The GDPR can apply to an operator outside the EU where the operator offers goods or services to people in the EU or monitors their behavior there. Mere public accessibility of a website should not be treated as proof that GDPR applies, but intentional targeting, account features, analytics, or monitoring can change the analysis. Assess UK GDPR and other local regimes separately before targeting those markets.

For accessibility, use WCAG 2.1 AA as a practical engineering target. The DOJ Title II web-accessibility rule is specifically directed to state and local public entities and web/mobile content they provide, including content provided through contractual or other arrangements. The DOJ extended the Title II compliance dates in April 2026: April 26, 2027 for covered public entities with populations of 50,000 or more, and April 26, 2028 for smaller public entities and special districts. This does not automatically impose the same Title II rule on every private website, but public-sector customers and contracts require a separate applicability review.

Sources:
- European Commission, Application of the GDPR: https://commission.europa.eu/law/law-topic/data-protection/information-business-and-organisations/application-gdpr_en
- U.S. Department of Justice, ADA Title II web rule fact sheet: https://www.ada.gov/resources/2024-03-08-web-rule/
- Federal Register, 2026 extension of Title II web accessibility compliance dates: https://www.govinfo.gov/content/pkg/FR-2026-04-20/html/2026-07663.htm

### F. Third-party platform terms remain unreviewed

References to Hudl, Wyscout, StatsBomb, Catapult, STATSports, Veo, Spiideo and other services do not constitute permission to access or reuse their data. A public page, accessible export, or free account does not necessarily grant rights for automated extraction, redistribution, model training, or commercial reuse.

Rule:
- Use only official public datasets/APIs and exports whose terms expressly permit the intended use.
- Respect rate limits, attribution, account restrictions, redistribution limits, and contractual restrictions.
- Do not automate logged-in user access, scrape private content, or bypass technical restrictions.
- If the terms are unclear, exclude the source until permission is confirmed.

## Release gate checklist

Do not label a release "commercially cleared" until the owner has reviewed and closed each applicable item:

- [ ] Owner confirms the intended copyright/licensing position for original code and has rights to all contributions.
- [ ] Complete inventory of direct and transitive third-party software, fonts, icons, models, data, GitHub Actions, and remote assets.
- [ ] Exact pinned licence and NOTICE evidence retained for the model and browser runtimes.
- [ ] Required attribution and notices included in the app/release.
- [ ] Dataset register includes exact revisions, checksums, licences, attribution, and rights evidence.
- [ ] No non-commercial or unclear-rights dataset is used for commercial model training.
- [ ] User footage permission and provider terms are addressed in product copy and workflow.
- [ ] User-facing privacy notice accurately describes local storage and third-party requests.
- [ ] Confirm operator identity and private contact; complete a network, storage and personal-data inventory, including independent exports and provider requests.
- [ ] Assign incident-response responsibilities and review applicable breach-notification obligations.
- [ ] Document and review youth permissions, restricted sharing and deletion workflows; assess COPPA before covered collection.
- [ ] Review FERPA and contractual requirements before offering school deployment or processing education records.
- [ ] Test keyboard access, labels, focus, contrast, screen-reader announcements and responsive behavior against the chosen accessibility baseline.
- [ ] Run current security/privacy regression tests and review unresolved DOM sinks, dependency vulnerabilities and licence notices.
- [ ] Privacy, consent, retention, and youth-player safeguards are reviewed for the intended markets.
- [ ] Commercial distribution and any jurisdiction-specific issues are reviewed by qualified counsel.

## Sources checked on 2026-12-12

- GitHub, licensing a repository: https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/licensing-a-repository
- GitHub, Terms of Service: https://docs.github.com/en/site-policy/github-terms/github-terms-of-service
- Roboflow, RF-DETR model licensing: https://roboflow.com/model-licenses/rf-detr
- Roboflow, general licensing: https://roboflow.com/licensing
- Creative Commons, CC BY 4.0 deed and legal code: https://creativecommons.org/licenses/by/4.0/
- SoccerTrack v2 project page: https://atomscott.github.io/SoccerTrack-v2/
- SoccerTrack v2 dataset licence: https://github.com/AtomScott/SoccerTrack-v2/blob/main/LICENSE-DATA
- Football Image Dataset repository: https://github.com/skaczylo/Football-Image-Dataset
- Infactory referee-tracking dataset card: https://huggingface.co/datasets/infactory-ai/referee-tracking
- FTC, COPPA FAQs and current compliance guide: https://www.ftc.gov/business-guidance/resources/complying-coppa-frequently-asked-questions
- Federal Register, 2025 COPPA amendments and effective date: https://www.govinfo.gov/content/pkg/FR-2025-04-22/pdf/2025-05904.pdf
- U.S. Department of Education, FERPA FAQs: https://studentprivacy.ed.gov/frequently-asked-questions
- European Commission, application of the GDPR: https://commission.europa.eu/law/law-topic/data-protection/information-business-and-organisations/application-gdpr_en
- Missouri Attorney General, privacy and data security statutory guide: https://ago.mo.gov/get-help/programs-services-from-a-z/identity-theft-data-security/statutory-guide/
- DOJ, ADA Title II web accessibility rule: https://www.ada.gov/resources/2024-03-08-web-rule/
- Federal Register, 2026 extension of ADA Title II web accessibility dates: https://www.govinfo.gov/content/pkg/FR-2026-04-20/html/2026-07663.htm

This review is limited to the public repository, observed code integrations, and public source statements available on the review date. It does not verify the legal authority of every uploader, inspect every binary or transitive dependency, or replace legal advice. Re-check source terms and exact artefacts whenever a model, dataset, runtime, provider integration, or distribution method changes.
