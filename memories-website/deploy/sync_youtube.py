import os
import json
import google.oauth2.credentials
import google.auth.transport.requests
from googleapiclient.discovery import build

GALLERY_FILE = "memories-website/deploy/gallery.json"
SCOPES = ["https://www.googleapis.com/auth/youtube.readonly"]
TOKEN_URI = "https://oauth2.googleapis.com/token"
DB_FILE = "memories-website/deploy/youtube_tokens.db"


def get_service():
    refresh_token = os.getenv("YOUTUBE_REFRESH_TOKEN")
    client_id = os.getenv("YOUTUBE_CLIENT_ID")
    client_secret = os.getenv("YOUTUBE_CLIENT_SECRET")
    if not (refresh_token and client_id and client_secret):
        try:
            import sqlite3
            row = sqlite3.connect(DB_FILE).execute(
                "select value from tokens where key='creds'").fetchone()
            c = json.loads(row[0])
            refresh_token = c.get("refresh_token")
            client_id = c.get("client_id")
            client_secret = c.get("client_secret")
        except Exception as e:
            raise SystemExit(f"No credentials found: {e}")
    cred = google.oauth2.credentials.Credentials(
        None, refresh_token=refresh_token, token_uri=TOKEN_URI,
        client_id=client_id, client_secret=client_secret, scopes=SCOPES)
    try:
        cred.refresh(google.auth.transport.requests.Request())
    except Exception as e:
        raise SystemExit(
            "YouTube OAuth refresh token is expired/revoked (Google revokes "
            "idle refresh tokens after long gaps). Fix: run "
            "memories-website/deploy/reauth_youtube.py locally, then update "
            "the YOUTUBE_REFRESH_TOKEN secret in GitHub Settings -> Secrets. "
            f"Details: {e}")
    return build("youtube", "v3", credentials=cred)


def get_uploads_playlist(service):
    resp = service.channels().list(part="contentDetails", mine=True).execute()
    for ch in resp.get("items", []):
        return ch["contentDetails"]["relatedPlaylists"]["uploads"]
    raise SystemExit("No channel found")


def list_video_ids(service, playlist_id):
    ids, page = [], None
    while True:
        r = service.playlistItems().list(
            part="contentDetails", playlistId=playlist_id,
            maxResults=50, pageToken=page).execute()
        ids += [it["contentDetails"]["videoId"] for it in r.get("items", [])]
        page = r.get("nextPageToken")
        if not page:
            break
    return ids


def fetch_details(service, video_ids):
    details = {}
    for i in range(0, len(video_ids), 50):
        r = service.videos().list(
            part="snippet,status", id=",".join(video_ids[i:i+50])).execute()
        for v in r.get("items", []):
            details[v["id"]] = v
    return details


def load_gallery():
    if os.path.exists(GALLERY_FILE):
        with open(GALLERY_FILE, "r", encoding="utf-8") as f:
            return json.load(f)
    return []


def save_gallery(gallery):
    with open(GALLERY_FILE, "w", encoding="utf-8") as f:
        json.dump(gallery, f, indent=2, ensure_ascii=False)


def make_entry(vid, snippet):
    published = snippet.get("publishedAt", "")
    return {
        "id": vid, "type": "video",
        "filename": f"youtube_{vid}",
        "title": snippet.get("title", ""),
        "uploadedAt": published, "takenAt": published,
        "thumbnailUrl": f"https://img.youtube.com/vi/{vid}/maxresdefault.jpg",
        "url": f"https://www.youtube.com/watch?v={vid}",
        "isYouTube": True, "source": "youtube",
        "album": "সাধারণ", "tags": ["ভিডিও"],
    }


def main():
    service = get_service()
    playlist_id = get_uploads_playlist(service)
    video_ids = list_video_ids(service, playlist_id)
    details = fetch_details(service, video_ids)

    gallery = load_gallery()
    existing = {item.get("id") for item in gallery if item.get("type") == "video"}

    new_entries = []
    for vid in video_ids:
        if vid in existing or vid not in details:
            continue
        d = details[vid]
        if d["status"]["privacyStatus"] not in ("public", "unlisted"):
            continue
        new_entries.append(make_entry(vid, d.get("snippet", {})))

    if not new_entries:
        print(f"No new videos ({len(video_ids)} in playlist, {len(existing)} in gallery).")
        return

    save_gallery(gallery + new_entries)
    print(f"Added {len(new_entries)} new videos.")


if __name__ == "__main__":
    main()
