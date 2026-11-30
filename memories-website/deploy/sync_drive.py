#!/usr/bin/env python3
"""
Sync Google Drive folder to gallery.json + drive_manifest.json
Requires: GOOGLE_DRIVE_API_KEY and DRIVE_FOLDER_ID env vars
"""
import os
import json
import sys
from pathlib import Path

try:
    from googleapiclient.discovery import build
except ImportError:
    print("Install: pip install google-api-python-client")
    sys.exit(1)

API_KEY = os.getenv("GOOGLE_DRIVE_API_KEY")
FOLDER_ID = os.getenv("DRIVE_FOLDER_ID", "1ZEytF8FvSfDB6qMeIwNoQdcjrBYH3rCo")

if not API_KEY:
    print("ERROR: GOOGLE_DRIVE_API_KEY not set")
    sys.exit(1)

service = build("drive", "v3", developerKey=API_KEY)

def list_files(folder_id):
    """List all files in folder (handles pagination)"""
    files = []
    page_token = None
    while True:
        resp = service.files().list(
            q=f"'{folder_id}' in parents and trashed=false",
            fields="nextPageToken, files(id, name, mimeType, size, createdTime, modifiedTime, imageMediaMetadata, videoMediaMetadata)",
            pageSize=1000,
            pageToken=page_token
        ).execute()
        files.extend(resp.get("files", []))
        page_token = resp.get("nextPageToken")
        if not page_token:
            break
    return files

def get_media_type(mime):
    if mime.startswith("image/"):
        return "photo"
    if mime.startswith("video/"):
        return "video"
    if mime.startswith("audio/"):
        return "audio"
    return "unknown"

def main():
    print(f"Fetching files from Drive folder: {FOLDER_ID}")
    files = list_files(FOLDER_ID)
    print(f"Found {len(files)} files")

    # Build manifest: filename -> drive_id
    manifest = {}
    gallery = []

    for f in files:
        ftype = get_media_type(f.get("mimeType", ""))
        if ftype == "unknown":
            continue

        name = f["name"]
        fid = f["id"]
        manifest[name] = fid

        # Extract metadata
        exif = {}
        img_meta = f.get("imageMediaMetadata", {})
        vid_meta = f.get("videoMediaMetadata", {})

        if img_meta:
            exif = {
                "width": img_meta.get("width"),
                "height": img_meta.get("height"),
                "cameraMake": img_meta.get("cameraMake"),
                "cameraModel": img_meta.get("cameraModel"),
                "fNumber": img_meta.get("fNumber"),
                "focalLength": img_meta.get("focalLength"),
                "iso": img_meta.get("isoEquivalent"),
                "exposureTime": img_meta.get("exposureTime"),
            }
        elif vid_meta:
            exif = {
                "width": vid_meta.get("width"),
                "height": vid_meta.get("height"),
                "durationMillis": vid_meta.get("durationMillis"),
            }

        gallery.append({
            "id": fid,
            "type": ftype,
            "filename": name,
            "size": int(f.get("size", 0)),
            "uploadedAt": f.get("createdTime"),
            "takenAt": f.get("modifiedTime"),
            "exif": {k: v for k, v in exif.items() if v is not None},
            "album": "সাধারণ",
            "isFavorite": False,
            "tags": ["সাধারণ"],
        })

    # Preserve local (non-Drive) video/audio items from the previous gallery.json
    # unless Drive now has a file with the same name (future: those switch to Drive)
    old_gallery = []
    old_path = Path(__file__).parent / "gallery.json"
    if old_path.exists():
        try:
            old_gallery = json.loads(old_path.read_text(encoding="utf-8"))
        except Exception:
            old_gallery = []
    drive_names = set(manifest)
    preserved = [g for g in old_gallery
                 if g.get("type") in ("video", "audio") and g.get("filename") not in drive_names]

    # Sort by date desc
    gallery = preserved + gallery
    gallery.sort(key=lambda x: x.get("takenAt") or x.get("uploadedAt") or "", reverse=True)

    # Write files
    deploy_dir = Path(__file__).parent
    with open(deploy_dir / "drive_manifest.json", "w", encoding="utf-8") as f:
        json.dump(manifest, f, ensure_ascii=False, separators=(",", ":"))
    with open(deploy_dir / "gallery.json", "w", encoding="utf-8") as f:
        json.dump(gallery, f, ensure_ascii=False, separators=(",", ":"))

    photos = sum(1 for g in gallery if g["type"] == "photo")
    videos = sum(1 for g in gallery if g["type"] == "video")
    audio = sum(1 for g in gallery if g["type"] == "audio")
    print(f"Done: {photos} photos, {videos} videos, {audio} audio")

if __name__ == "__main__":
    main()