import os
import json
from googleapiclient.discovery import build
from googleapiclient.errors import HttpError

CHANNEL_ID = "UCF5MhousPRW-FMNMY4sHz-w"
API_KEY = os.getenv("YOUTUBE_API_KEY")
GALLERY_FILE = "memories-website/deploy/gallery.json"

def load_gallery():
    if os.path.exists(GALLERY_FILE):
        with open(GALLERY_FILE, "r", encoding="utf-8") as f:
            return json.load(f)
    return []

def save_gallery(gallery):
    with open(GALLERY_FILE, "w", encoding="utf-8") as f:
        json.dump(gallery, f, indent=2, ensure_ascii=False)

def fetch_youtube_videos(service):
    videos = []
    next_page_token = None
    while True:
        try:
            resp = service.search().list(
                part="id",
                channelId=CHANNEL_ID,
                type="video",
                maxResults=50,
                pageToken=next_page_token
            ).execute()
        except HttpError as e:
            print(f"Error fetching videos: {e}")
            break

        for item in resp.get("items", []):
            videos.append(item["id"]["videoId"])

        next_page_token = resp.get("nextPageToken")
        if not next_page_token:
            break
    return videos

def main():
    gallery = load_gallery()
    existing_ids = {item.get("id") for item in gallery if item.get("type") == "video"}

    try:
        youtube = build("youtube", "v3", developerKey=API_KEY)
        video_ids = set(fetch_youtube_videos(youtube))
    except Exception as e:
        print(f"Failed to fetch YouTube videos: {e}")
        return

    new_ids = video_ids - existing_ids
    if not new_ids:
        print("No new videos to add.")
        return

    new_entries = []
    for vid in new_ids:
        new_entries.append({
            "type": "video",
            "id": vid,
            "title": "",
            "url": f"https://www.youtube.com/watch?v={vid}",
            "thumbnailUrl": f"https://img.youtube.com/vi/{vid}/maxresdefault.jpg",
            "isYouTube": True,
            "filename": f"youtube_{vid}",
            "description": "",
            "publishedAt": ""
        })

    updated_gallery = gallery + new_entries
    save_gallery(updated_gallery)
    print(f"Added {len(new_entries)} new videos.")

if __name__ == "__main__":
    main()

