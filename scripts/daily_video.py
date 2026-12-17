"""Daily video: a narrated ~16 second vertical clip (YouTube Short) on the topic in video/topic.txt, uploaded to YouTube in one attempt.

Pipeline (runs once, from GitHub Actions):
  1. Gemini writes a short narration and four scene prompts for the topic.
  2. edge-tts reads the narration (free, no key).
  3. The Hugging Face LTX-Video Space makes four 8-second clips (text-to-video).
  4. ffmpeg joins the clips, cuts them to the narration length and adds the voice.
  5. The video is uploaded to the owner's channel with a synthetic-media label.
Any failure stops the run. There are no retries, so the daily quota is never used twice.
"""
import asyncio, json, os, subprocess, sys, tempfile, time
from pathlib import Path

import edge_tts
import requests
from gradio_client import Client

ROOT = Path(__file__).resolve().parent.parent
TOPIC = os.environ.get("TOPIC", "").strip() or (ROOT / "video" / "topic.txt").read_text(encoding="utf-8").strip()
SCENES = 2  # two clips keep each run inside the free ZeroGPU quota
CLIP_SECONDS = 8
VOICE = "en-US-AndrewNeural"
SPACE = "Lightricks/ltx-video-distilled"
UPLOAD_URL = "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status"


def need(name):
    v = os.environ.get(name, "").strip()
    if not v:
        sys.exit(f"Missing secret {name}")
    return v


def gemini_script(topic):
    key = need("GEMINI_API_KEY")
    # The URL adds "models/" itself, so accept the model ID with or without that prefix.
    model = need("GEMINI_MODEL").removeprefix("models/").strip()
    prompt = (
        f"Write a {SCENES * CLIP_SECONDS}-second narration (about {SCENES * CLIP_SECONDS * 2} words) and exactly {SCENES} short visual scene prompts "
        f"for a video about: {topic}. Return only JSON: "
        '{"title": "under 80 characters", "narration": "...", "scenes": ["...", "..."]}. '
        "Scene prompts describe a single calm, real-looking shot with no text on screen."
    )
    r = requests.post(
        f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
        headers={"x-goog-api-key": key, "Content-Type": "application/json"},
        json={"contents": [{"role": "user", "parts": [{"text": prompt}]}]},
        timeout=120,
    )
    if not r.ok:
        sys.exit(f"Gemini refused the request ({r.status_code}): {r.text[:300]}")
    text = r.json()["candidates"][0]["content"]["parts"][0]["text"]
    data = json.loads(text.replace("```json", "").replace("```", "").strip())
    if len(data.get("scenes", [])) != SCENES or not data.get("narration"):
        sys.exit("Gemini returned an unexpected script")
    return data


async def make_voice(text, path):
    await edge_tts.Communicate(text, VOICE).save(path)


def audio_seconds(path):
    out = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", path],
        capture_output=True, text=True, check=True,
    ).stdout
    return float(out.strip())


def make_clips(scenes, workdir):
    need("HF_TOKEN")  # gradio_client reads the token from the HF_TOKEN environment variable
    client = Client(SPACE)
    clips = []
    for i, scene in enumerate(scenes):
        result = client.predict(
            prompt=scene,
            negative_prompt="worst quality, inconsistent motion, blurry, jittery, distorted, text, watermark",
            input_image_filepath=None,
            input_video_filepath=None,
            height_ui=896,  # vertical 9:16 for YouTube Shorts (multiples of 32)
            width_ui=512,
            mode="text-to-video",
            duration_ui=CLIP_SECONDS,
            ui_frames_to_use=9,
            seed_ui=42 + i,
            randomize_seed=True,
            ui_guidance_scale=1,
            improve_texture_flag=True,
            api_name="/text_to_video",
        )
        video = result[0] if isinstance(result, (list, tuple)) else result
        video_path = video.get("video") if isinstance(video, dict) else video
        if not video_path or not Path(video_path).exists():
            sys.exit(f"Space returned no video for scene {i + 1}")
        dest = Path(workdir) / f"clip{i}.mp4"
        Path(dest).write_bytes(Path(video_path).read_bytes())
        clips.append(dest)
    return clips


def join(clips, voice, seconds, out):
    listfile = Path(out).with_suffix(".txt")
    listfile.write_text("".join(f"file '{c}'\n" for c in clips), encoding="utf-8")
    joined = Path(out).with_name("joined.mp4")
    subprocess.run(
        ["ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", str(listfile),
         "-vf", "scale=720:1280:force_original_aspect_ratio=increase,crop=720:1280,fps=24", "-c:v", "libx264", "-pix_fmt", "yuv420p", str(joined)],
        check=True, capture_output=True,
    )
    subprocess.run(
        ["ffmpeg", "-y", "-i", str(joined), "-i", voice, "-map", "0:v", "-map", "1:a",
         "-t", f"{seconds:.2f}", "-c:v", "copy", "-c:a", "aac", "-b:a", "128k", str(out)],
        check=True, capture_output=True,
    )


def upload(path, title, description):
    base, secret = need("ULTRON_URL").rstrip("/"), need("CRON_SECRET")
    owner = need("OWNER_UID")
    t = requests.post(
        f"{base}/api/youtube/token",
        headers={"Authorization": "Bearer " + secret, "Content-Type": "application/json"},
        json={"uid": owner}, timeout=60,
    )
    t.raise_for_status()
    access = t.json()["access_token"]
    size = os.path.getsize(path)
    meta = {
        "snippet": {"title": title[:95], "description": description[:4000], "categoryId": "22"},
        "status": {"privacyStatus": "public", "selfDeclaredMadeForKids": False, "containsSyntheticMedia": True},
    }
    start = requests.post(
        UPLOAD_URL,
        headers={
            "Authorization": "Bearer " + access,
            "Content-Type": "application/json; charset=UTF-8",
            "X-Upload-Content-Length": str(size),
            "X-Upload-Content-Type": "video/mp4",
        },
        json=meta, timeout=60,
    )
    start.raise_for_status()
    session = start.headers["Location"]
    with open(path, "rb") as f:
        done = requests.put(session, data=f, headers={"Content-Type": "video/mp4"}, timeout=1800)
    done.raise_for_status()
    return done.json().get("id")


def report(status, title="", video_url="", error=""):
    """Tells Ultron how the run went, so the owner can ask for it. A failed report never hides the real result."""
    try:
        base, secret = need("ULTRON_URL").rstrip("/"), need("CRON_SECRET")
        requests.post(
            f"{base}/api/video/report",
            headers={"Authorization": "Bearer " + secret, "Content-Type": "application/json"},
            json={"status": status, "title": title, "videoUrl": video_url, "error": error},
            timeout=30,
        )
    except Exception as e:
        print("Could not send the report to Ultron:", e)


def main():
    started = time.time()
    title = ""
    try:
        script = gemini_script(TOPIC)
        title = script["title"]
        print("Title:", title)
        with tempfile.TemporaryDirectory() as work:
            voice = str(Path(work) / "voice.mp3")
            asyncio.run(make_voice(script["narration"], voice))
            seconds = min(audio_seconds(voice), SCENES * CLIP_SECONDS)
            clips = make_clips(script["scenes"], work)
            final = str(Path(work) / "final.mp4")
            join(clips, voice, seconds, final)
            if "#Shorts" not in title:
                title = (title + " #Shorts")[:100]
            video_id = upload(final, title, script["narration"] + "\n\n#Shorts")
    except SystemExit as e:
        report("failed", title, error=str(e.code)[:400])
        raise
    except Exception as e:
        report("failed", title, error=f"{type(e).__name__}: {e}"[:400])
        raise
    url = f"https://youtu.be/{video_id}"
    report("uploaded", title, url)
    print(f"Uploaded {url} in {int(time.time() - started)}s")


if __name__ == "__main__":
    main()
