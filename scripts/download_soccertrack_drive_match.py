#!/usr/bin/env python3
"""Download one SoccerTrack v2 match from its public Google Drive mirror.

This avoids the gated Hugging Face route. It lists the public folder first,
then downloads only files belonging to the requested match and selected assets.
"""

import argparse
from pathlib import Path, PurePosixPath

DRIVE_FOLDER_URL = "https://drive.google.com/drive/folders/1N2Qx2qkFgRtpbHitl2Vh6sLVYGgqkWwn?usp=sharing"
ASSET_DIRS = {"video": "videos", "raw": "raw", "mot": "mot", "gsr": "gsr", "bas": "bas"}


def belongs_to_match(relative_path, match_id, assets):
    parts = PurePosixPath(str(relative_path)).parts
    for asset in assets:
        directory = ASSET_DIRS[asset].casefold()
        for index, part in enumerate(parts[:-1]):
            if part.casefold() != directory:
                continue
            child = parts[index + 1]
            if child == match_id:
                return True
            # SoccerTrack v2 MOT test sequences are split by half and named
            # <match>_1st / <match>_2nd (e.g. 128057_1st).
            if asset == "mot" and child in {f"{match_id}_1st", f"{match_id}_2nd"}:
                return True
            if asset == "video" and Path(child).stem == match_id:
                return True
    return False


def select_match_files(files, match_id, assets, half=None):
    selected = []
    half_suffix = {"first": "_1st", "second": "_2nd"}.get(half)
    if half is not None and half_suffix is None:
        raise ValueError("half must be first or second")
    for item in files:
        if not belongs_to_match(item.path, match_id, assets):
            continue
        if half_suffix:
            parts = PurePosixPath(str(item.path)).parts
            is_half_sequence = any(
                part == f"{match_id}{half_suffix}"
                or Path(part).stem == f"{match_id}{half_suffix}"
                for part in parts
            )
            # Raw match calibration files are shared by both halves.
            is_raw_asset = any(part.casefold() == "raw" for part in parts)
            if not is_half_sequence and not is_raw_asset:
                continue
        selected.append(item)
    return selected


def download_match(match_id, output, assets=("raw", "mot"),
                   folder_url=DRIVE_FOLDER_URL, dry_run=False, half=None):
    requested = set(assets)
    unknown = requested - set(ASSET_DIRS)
    if not requested or unknown:
        raise ValueError(f"unknown or empty asset selection: {sorted(unknown)}")
    if half not in (None, "first", "second"):
        raise ValueError("half must be first or second")
    try:
        import gdown
    except ImportError as error:
        raise RuntimeError("Install the free gdown package with: pip install gdown") from error

    files = gdown.download_folder(
        url=folder_url, output=str(output), quiet=False,
        use_cookies=False, skip_download=True,
    )
    selected = select_match_files(files, match_id, assets, half)
    if not selected:
        raise RuntimeError(
            f"No files found for match {match_id} and assets {', '.join(assets)}. "
            "Check the public mirror listing and match ID."
        )

    categories_found = set()
    for item in selected:
        parts = PurePosixPath(item.path).parts
        normalized_parts = {part.casefold() for part in parts}
        categories_found.update(asset for asset, directory in ASSET_DIRS.items()
                                if directory.casefold() in normalized_parts)
        print(f"{'Would download' if dry_run else 'Selected'}: {item.path}")

    missing = requested - categories_found
    if missing:
        found_text = ", ".join(sorted(categories_found)) if categories_found else "none"
        selected_text = ", ".join(item.path for item in selected[:12])
        raise RuntimeError(
            "The public Google Drive mirror is incomplete for this match. "
            "Missing required asset(s): " + ", ".join(sorted(missing)) + ". "
            "Asset categories returned: " + found_text + ". "
            "Selected paths: " + (selected_text or "none") + ". "
            "The official SoccerTrack v2 page warns that the Drive mirror may lag. "
            "This is a source-file availability issue, not a Colab setup problem. "
            "Do not substitute GSR bbox_image values for MOT ground truth: the "
            "dataset documentation explicitly says image-space scoring must use MOT. "
            "No benchmark files were downloaded."
        )
    if dry_run:
        print(f"Dry run complete: {len(selected)} files selected; no files downloaded.")
        return [item.path for item in selected]

    downloaded = []
    for item in selected:
        target = Path(item.local_path)
        target.parent.mkdir(parents=True, exist_ok=True)
        if target.is_file() and target.stat().st_size > 0:
            print(f"Already present, skipping: {item.path}")
            downloaded.append(str(target))
            continue
        result = gdown.download(
            id=item.id, output=str(target), quiet=False,
            use_cookies=False, resume=True,
        )
        if not result:
            raise RuntimeError(f"Google Drive download failed for {item.path}")
        downloaded.append(str(target))
    print(f"Downloaded {len(downloaded)} files for SoccerTrack v2 match {match_id}.")
    return downloaded


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--match", default="128057", help="Validated MOT test match ID (default: 128057)")
    parser.add_argument("--out", type=Path, default=Path("data/soccertrack-v2"))
    parser.add_argument("--assets", nargs="+", choices=tuple(ASSET_DIRS), 
                        default=("raw", "mot"))
    parser.add_argument("--folder-url", default=DRIVE_FOLDER_URL)
    parser.add_argument("--half", choices=("first", "second"),
                        help="Optionally limit MOT/GSR files to one half; raw calibration files are retained")
    parser.add_argument("--dry-run", action="store_true", help="List selected files without downloading")
    args = parser.parse_args()
    try:
        download_match(args.match, args.out, tuple(args.assets), args.folder_url, args.dry_run, args.half)
    except (OSError, RuntimeError, ValueError) as error:
        parser.error(str(error))


if __name__ == "__main__":
    main()
