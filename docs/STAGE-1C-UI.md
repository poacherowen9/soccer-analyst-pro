# Sequential full-match video UI (Stage 1C draft)

## How to use
1. Open the Video analysis page in a browser that supports local video playback.
2. Select a local MP4/WebM file using the existing **Load video file** control. Remote URLs and embedded provider players are intentionally rejected by this workflow.
3. Load the existing free RF-DETR Nano detector. The app downloads the pinned Transformers.js runtime and model revision if they are not already cached. Those downloads contain model/runtime files only; the user's video and derived data are not sent to the model host.
4. Choose a sample interval (1, 2, 4 or 10 seconds) and processing chunk length (15, 30 or 60 seconds). Four seconds is the default. Ten seconds is an overview cadence and will fragment player tracklets.
5. Run sequential analysis. Pause takes effect at the next sample boundary; Resume continues; Cancel releases the runner at the next abort-aware boundary, including a pending detector call. The underlying model initialization/download itself cannot be interrupted by the current browser runtime; if cancelled during that step, Run stays unavailable until initialization settles.
6. Re-running with the same local file, model/runtime and settings resumes completed chunks. Changing the file or settings creates a separate run.
7. Use **View first appearance** beside a tracklet to jump the local video to its first observed timestamp for manual visual review. This does not identify the player. Download the summary JSON or the detailed sampled-detections JSON (bounded to 64 MiB). Use **Clear local analysis data** to delete all sequential-analysis chunks and checkpoints from this browser.

## What this panel produces
- Sampled person and sports-ball detections from the pinned generic COCO model.
- Timestamp provenance and explicit rejection of duplicate or out-of-tolerance samples.
- Provisional anonymous screen-space person tracklets using global one-to-one assignment, short-term motion prediction, confidence tiers, and abstention when competing associations are too close. Low-confidence detections may recover an existing track but cannot start a new one.
- Provisional anonymous screen-space ball tracklets only at a 1-second sampling interval. Ball associations use a short gap window, one-to-one assignment and bounded active tracks. Wider sampling intervals explicitly abstain because they cannot support a defensible ball path.
- Per-sample person and ball detections, camera-shift estimates, and separate provisional tracklet assignment statuses persisted in integrity-checked local chunks.
- A 48×27 edge-magnitude descriptor from the latest processed sample is retained per completed chunk so camera-motion estimation can resume without storing source frames.
- A summary of processed coverage, detections, timestamp rejections and tracklets.
- A bridge into the existing manual tracklet review and pitch-calibration panels. It converts sampled pixel boxes to the review panel's percentage coordinates, carries accepted camera-shift estimates across, and previews selected timestamps from the same local video. Coaches can manually assign teams/players and calibrate the pitch before using coordinate-based tactical tools.

## What it does not produce
It does not perform full camera-motion compensation: the low-resolution global translation estimate does not model zoom, rotation, perspective changes, parallax or rolling shutter, and rejected estimates are treated as zero shift. It does not verify player identities, jersey numbers, team membership, passes, shots, tackles, possession, in/out-of-possession formations, physical distances/speeds, or player ratings. Person and ball tracklets remain short-gap screen-space hypotheses, not verified identities or continuous trajectories. The bridge prepares manual review and pitch calibration, but it does not automatically generate a full-match tactical report or validate formations. Coordinate-based tactical tools still require coach-assigned teams, a saved pitch calibration and coach review.

## Privacy and storage
The selected video must be loaded into the video element through the browser's local `blob:` URL. The runner fingerprints the selected File/Blob locally, processes frames in the browser, and stores derived chunks/checkpoints in IndexedDB. The detector adapter is local inference; no user frame, detection, tracklet, checkpoint or report is uploaded. Model/runtime downloads are the only expected external transfers. Browser storage quota failures are surfaced. The clear-data button deletes the entire sequential-analysis IndexedDB database for this browser. Detailed export is capped at 64 MiB, including metadata, and fails visibly rather than attempting an unbounded export. IndexedDB storage is browser-managed best-effort storage: quota and eviction behavior varies by browser and device, and the app does not promise permanent retention. Keep your original video and export important results.

This remains a draft feature on the development branch until review, approval and deployment. The CI browser test uses a generated synthetic video and stub detector to validate UI wiring; it does not measure model accuracy on real match footage.
