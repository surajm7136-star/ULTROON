"""Makes one YouTube Short for one job: a vertical, narrated video made with the user's own video-generator key,
uploaded to that user's own channel.

Pipeline (runs from GitHub Actions with JOB_ID set):
  1. The job (topic, provider, user and that user's key) is read from Ultron.
  2. Gemini writes a short narration and two scene prompts for the topic.
  3. edge-tts reads the narration (free, no key).
  4. The chosen provider on Pollo.ai makes two 9:16 clips from the scene prompts, using the user's key.
  5. ffmpeg joins the clips, cuts them to the narration length and adds the voice.
  6. The video is uploaded to the user's YouTube channel, marked as a Short.
Any failure is reported to the user and stops the run. The user's key is never printed.
"""
import asyncio, json, os, subprocess, sys, tempfile, time
from pathlib import Path

import edge_tts
import requests

ROOT = Path(__file__).resolve().parent.parent
JOB = os.environ.get("JOB_ID", "").strip()
VOICE = "en-US-AndrewNeural"
SCENES = 2
W, H = 720, 1280  # vertical 9:16 for YouTube Shorts
POLL_SECONDS = 10
MAX_WAIT_SECONDS = 900
POLLO = "https://pollo.ai/api/platform"
# Clip length in seconds per provider. Both are 9:16 on Pollo.ai.
PROVIDERS = {
    "happyhorse": {"path": "/generation/wanx/happyhorse-1-0", "length": 8, "extra": {"resolution": "720P"}},
    "kling": {"path": "/generation/kling-ai/kling-v2-6", "length": 10, "extra": {}},
}
UPLOAD_URL = "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status"


def need(name):
    v = os.environ.get(name, "").strip()
    if not v:
        sys.exit(f"Missing secret {name}")
    return v


BASE = need("ULTRON_URL").rstrip("/")
SECRET = need("CRON_SECRET") if JOB else ""


def auth():
    return {"Authorization": "Bearer " + SECRET}


def report(status, title="", video_url="", error=""):
    """Tells Ultron how the Short went. A failed report never hides the real result."""
    try:
        requests.post(f"{BASE}/api/video/report", headers={**auth(), "Content-Type": "application/json"},
                      json={"job_id": JOB, "status": status, "title": title, "videoUrl": video_url, "error": error},
                      timeout=30)
    except Exception as e:
        print("Could not send the report to Ultron:", e)


def load_job():
    r = requests.get(f"{BASE}/api/video/job", params={"id": JOB}, headers=auth(), timeout=60)
    if not r.ok:
        sys.exit(f"Could not read the job ({r.status_code}): {r.text[:200]}")
    return r.json()


def default_topic():
    path = ROOT / "video" / "topic.txt"
    return path.read_text(encoding="utf-8").strip() if path.exists() else "a calm moment in nature"


def gemini_script(topic):
    key = need("GEMINI_API_KEY")
    model = need("GEMINI_MODEL").removeprefix("models/").strip()
    prompt = (
        f"Write a {SCENES * 8}-second narration (about {SCENES * 8 * 2} words) and exactly {SCENES} short visual scene prompts "
        f"for a vertical YouTube Short about: {topic}. Return only JSON: "
        '{"title": "under 80 characters", "narration": "...", "scenes": ["...", "..."]}. '
        "Scene prompts describe a single calm, real-looking vertical shot with no text on screen."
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


def create_clip(api_key, provider, prompt):
    cfg = PROVIDERS[provider]
    body = {"input": {"prompt": prompt, "length": cfg["length"], "aspectRatio": "9:16", **cfg["extra"]}}
    r = requests.post(POLLO + cfg["path"], headers={"x-api-key": api_key, "Content-Type": "application/json"}, json=body, timeout=120)
    if not r.ok:
        sys.exit(f"The video provider refused the request ({r.status_code}): {r.text[:200]}")
    task = r.json().get("taskId")
    if not task:
        sys.exit("The video provider returned no task")
    return task


def wait_for_clip(api_key, task):
    deadline = time.time() + MAX_WAIT_SECONDS
    while time.time() < deadline:
        r = requests.get(f"{POLLO}/v1/generation/{task}/status", headers={"x-api-key": api_key}, timeout=60)
        if r.ok:
            gens = r.json().get("generations") or []
            gen = gens[0] if gens else {}
            if gen.get("status") == "succeed" and gen.get("url"):
                return gen["url"]
            if gen.get("status") == "failed":
                sys.exit(f"The video provider could not make the clip: {gen.get('failMsg') or 'unknown error'}")
        time.sleep(POLL_SECONDS)
    sys.exit("The video provider took too long to make the clip")


def make_clips(api_key, provider, scenes, workdir):
    clips = []
    for i, scene in enumerate(scenes):
        url = wait_for_clip(api_key, create_clip(api_key, provider, scene))
        dest = Path(workdir) / f"clip{i}.mp4"
        with requests.get(url, stream=True, timeout=300) as r:
            if not r.ok:
                sys.exit(f"Could not download clip {i + 1} ({r.status_code})")
            with open(dest, "wb") as f:
                for chunk in r.iter_content(chunk_size=1024 * 1024):
                    f.write(chunk)
        clips.append(dest)
    return clips


def join(clips, voice, seconds, out):
    listfile = Path(out).with_suffix(".txt")
    listfile.write_text("".join(f"file '{c}'\n" for c in clips), encoding="utf-8")
    joined = Path(out).with_name("joined.mp4")
    subprocess.run(
        ["ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", str(listfile),
         "-vf", f"scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},fps=24",
         "-c:v", "libx264", "-pix_fmt", "yuv420p", str(joined)],
        check=True, capture_output=True,
    )
    subprocess.run(
        ["ffmpeg", "-y", "-i", str(joined), "-i", voice, "-map", "0:v", "-map", "1:a",
         "-t", f"{seconds:.2f}", "-c:v", "copy", "-c:a", "aac", "-b:a", "128k", str(out)],
        check=True, capture_output=True,
    )


def upload(uid, path, title, description):
    """Uploads to the user's own channel, using that user's Google connection."""
    t = requests.post(f"{BASE}/api/youtube/token", headers={**auth(), "Content-Type": "application/json"},
                      json={"uid": uid}, timeout=60)
    if not t.ok:
        sys.exit(f"Could not get YouTube access ({t.status_code}): {t.text[:200]}")
    access = t.json()["access_token"]
    size = os.path.getsize(path)
    meta = {
        "snippet": {"title": title[:95], "description": description[:4000], "categoryId": "22"},
        "status": {"privacyStatus": "public", "selfDeclaredMadeForKids": False, "containsSyntheticMedia": True},
    }
    start = requests.post(UPLOAD_URL, headers={
        "Authorization": "Bearer " + access,
        "Content-Type": "application/json; charset=UTF-8",
        "X-Upload-Content-Length": str(size),
        "X-Upload-Content-Type": "video/mp4",
    }, json=meta, timeout=60)
    if not start.ok:
        sys.exit(f"YouTube did not accept the upload ({start.status_code}): {start.text[:200]}")
    session = start.headers["Location"]
    with open(path, "rb") as f:
        done = requests.put(session, data=f, headers={"Content-Type": "video/mp4"}, timeout=1800)
    done.raise_for_status()
    return done.json().get("id")


def main():
    if not JOB:
        sys.exit("JOB_ID is missing")
    report("running")
    job = load_job()
    provider = job["provider"]
    if provider not in PROVIDERS:
        report("failed", error="Unknown video provider")
        sys.exit("Unknown video provider")
    topic = job.get("topic") or default_topic()
    clip_len = PROVIDERS[provider]["length"]
    try:
        script = gemini_script(topic)
        title = script["title"].strip()[:85]
        if "#Shorts" not in title:
            title = (title + " #Shorts")[:100]
        print("Title:", title)
        with tempfile.TemporaryDirectory() as work:
            voice = str(Path(work) / "voice.mp3")
            asyncio.run(make_voice(script["narration"], voice))
            seconds = min(audio_seconds(voice), SCENES * clip_len)
            clips = make_clips(job["apiKey"], provider, script["scenes"], work)
            final = str(Path(work) / "final.mp4")
            join(clips, voice, seconds, final)
            video_id = upload(job["uid"], final, title, script["narration"] + "\n\n#Shorts")
    except SystemExit as e:
        report("failed", title if "title" in dir() else "", error=str(e.code)[:400])
        raise
    except Exception as e:
        report("failed", error=f"{type(e).__name__}: {e}"[:400])
        raise
    url = f"https://youtu.be/{video_id}"
    report("uploaded", title, url)
    print(f"Uploaded {url}")


if __name__ == "__main__":
    main()
