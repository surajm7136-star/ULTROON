"""Renders one Studio job: the uploaded character and background go through Blender, then a short narrated video goes to YouTube.

Runs from the "Studio render" GitHub Actions workflow with JOB_ID set. Reports progress back to Ultron.
Any failure is reported and stops the run.
"""
import asyncio, json, os, subprocess, sys, tempfile, time, textwrap
from pathlib import Path

import edge_tts
import requests

HERE = Path(__file__).resolve().parent
JOB = os.environ.get("JOB_ID", "").strip()
FPS = 24
SECONDS = 12
FRAMES = FPS * SECONDS
VOICE = "en-US-AndrewNeural"
UPLOAD_URL = "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status"


def need(name):
    v = os.environ.get(name, "").strip()
    if not v:
        sys.exit(f"Missing secret {name}")
    return v


BASE = need("ULTRON_URL").rstrip("/") if JOB else ""
SECRET = need("CRON_SECRET") if JOB else ""


def auth():
    return {"Authorization": "Bearer " + SECRET}


def report(status, title="", video_url="", error=""):
    try:
        requests.post(f"{BASE}/api/studio/job", headers={**auth(), "Content-Type": "application/json"},
                      json={"id": JOB, "status": status, "title": title, "videoUrl": video_url, "error": error},
                      timeout=30)
    except Exception as e:
        print("Could not report to Ultron:", e)


def gemini_script(story):
    key = need("GEMINI_API_KEY")
    model = need("GEMINI_MODEL").removeprefix("models/").strip()
    prompt = (
        f"Write a {SECONDS}-second narration (about {SECONDS * 2} words) for a vertical YouTube Short based on this story idea: {story}. "
        'Return only JSON: {"title": "under 70 characters", "narration": "...", "style": "orbit" or "push"}. '
        "Keep it warm and simple."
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
    if not data.get("narration"):
        sys.exit("Gemini returned no narration")
    if data.get("style") not in ("orbit", "push"):
        data["style"] = "orbit"
    return data


def download(which, dest):
    r = requests.get(f"{BASE}/api/studio/asset", params={"id": JOB, "which": which}, headers=auth(), stream=True, timeout=900)
    if not r.ok:
        sys.exit(f"Could not download the {which} file ({r.status_code}): {r.text[:200]}")
    with open(dest, "wb") as f:
        for chunk in r.iter_content(chunk_size=1024 * 1024):
            f.write(chunk)
    return dest


async def make_voice(text, path):
    await edge_tts.Communicate(text, VOICE).save(path)


def shot_frames(shots):
    """Frames and camera for each shot, so the camera changes at every cut."""
    return [{"frames": int(s["seconds"]) * FPS, "camera": s["camera"]} for s in shots]


def srt_text(shots):
    """Captions: one cue per shot, timed to the shot."""
    def stamp(sec):
        ms = int(round(sec * 1000))
        h, ms = divmod(ms, 3600000)
        m, ms = divmod(ms, 60000)
        s, ms = divmod(ms, 1000)
        return f"{h:02}:{m:02}:{s:02},{ms:03}"
    cues, t = [], 0
    for i, s in enumerate(shots, 1):
        a, b = t, t + int(s["seconds"])
        t = b
        body = "\n".join(textwrap.wrap(s["line"], 32)) or " "
        cues.append(f"{i}\n{stamp(a)} --> {stamp(b)}\n{body}\n")
    return "\n".join(cues)


def run_blender(character, background, frames_dir, style, frames, schedule_path=None):
    scene = HERE / "studio_scene.py"
    cmd = ["blender", "-b", "-P", str(scene), "--", character, background or "-", frames_dir,
           str(frames), str(FPS), style] + ([schedule_path] if schedule_path else [])
    res = subprocess.run(cmd, capture_output=True, text=True, timeout=5 * 3600)
    tail = "\n".join(res.stdout.splitlines()[-25:])
    print(tail)
    if res.returncode != 0 or "RENDER DONE" not in res.stdout:
        print(res.stderr[-2000:])
        sys.exit("Blender could not render the scene. The log above shows where it stopped.")


def join(frames_dir, voice, out, frames, srt_path=None):
    seconds = frames / FPS
    fade_out = max(seconds - 0.5, 0)
    vf = [f"fade=t=in:st=0:d=0.5", f"fade=t=out:st={fade_out:.2f}:d=0.5"]
    if srt_path:
        # Captions sit low on the frame. The file is read from its own folder, so no path escaping is needed.
        vf.insert(0, "subtitles=captions.srt:force_style='Fontsize=13,Alignment=2,MarginV=150,Outline=2,Shadow=1'")
    subprocess.run(
        ["ffmpeg", "-y", "-framerate", str(FPS), "-i", os.path.join(frames_dir, "frame_%04d.png"),
         "-i", voice, "-t", f"{seconds:.2f}",
         "-vf", ",".join(vf),
         "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "128k", out],
        check=True, capture_output=True, cwd=os.path.dirname(srt_path) if srt_path else None,
    )


def upload(path, title, description):
    owner = need("OWNER_UID")
    t = requests.post(f"{BASE}/api/youtube/token", headers={**auth(), "Content-Type": "application/json"},
                      json={"uid": owner}, timeout=60)
    t.raise_for_status()
    access = t.json()["access_token"]
    size = os.path.getsize(path)
    meta = {
        "snippet": {"title": title[:95], "description": description[:4000], "categoryId": "22"},
        "status": {"privacyStatus": "private", "selfDeclaredMadeForKids": False, "containsSyntheticMedia": True},
    }
    start = requests.post(UPLOAD_URL, headers={
        "Authorization": "Bearer " + access,
        "Content-Type": "application/json; charset=UTF-8",
        "X-Upload-Content-Length": str(size),
        "X-Upload-Content-Type": "video/mp4",
    }, json=meta, timeout=60)
    start.raise_for_status()
    session = start.headers["Location"]
    with open(path, "rb") as f:
        done = requests.put(session, data=f, headers={"Content-Type": "video/mp4"}, timeout=1800)
    done.raise_for_status()
    return done.json().get("id")


def main():
    if not JOB:
        sys.exit("JOB_ID is missing")
    report("running")
    job = requests.get(f"{BASE}/api/studio/job", params={"id": JOB}, headers=auth(), timeout=60)
    if not job.ok:
        sys.exit(f"Could not read the job ({job.status_code}): {job.text[:200]}")
    job = job.json()
    try:
        script = gemini_script(job["story"])
        title = script["title"].strip()[:85]
        if "#Shorts" not in title:
            title = (title + " #Shorts")[:100]
        shots = job.get("shots") or []
        if shots:
            # The storyboard sets the spoken lines, the length and the camera for the whole Short.
            script["narration"] = " ".join(s["line"] for s in shots)
            script["style"] = "push" if shots[0].get("camera") == "push" else "orbit"
        total = sum(int(s["seconds"]) for s in shots) if shots else SECONDS
        total = max(6, min(total, 60))
        frames = FPS * total
        print("Title:", title, "| style:", script["style"], "| seconds:", total)
        with tempfile.TemporaryDirectory() as work:
            char_ext = os.path.splitext(job["character"])[1].lower() or ".glb"
            character = download("character", os.path.join(work, "character" + char_ext))
            background = download("background", os.path.join(work, "background" + os.path.splitext(job["background"])[1].lower()))
            frames_dir = os.path.join(work, "frames")
            os.makedirs(frames_dir)
            sched_path = srt_path = None
            if shots:
                sched_path = os.path.join(work, "schedule.json")
                with open(sched_path, "w") as fh:
                    json.dump(shot_frames(shots), fh)
                srt_path = os.path.join(work, "captions.srt")
                with open(srt_path, "w", encoding="utf-8") as fh:
                    fh.write(srt_text(shots))
            run_blender(character, background, frames_dir, script["style"], frames, sched_path)
            voice = os.path.join(work, "voice.mp3")
            asyncio.run(make_voice(script["narration"], voice))
            final = os.path.join(work, "final.mp4")
            join(frames_dir, voice, final, frames, srt_path)
            description = textwrap.shorten(script["narration"], width=900, placeholder="…") + "\n\nMade in Ultron Studio."
            video_id = upload(final, title, description)
    except SystemExit as e:
        report("failed", error=str(e.code)[:400])
        raise
    except Exception as e:
        report("failed", error=f"{type(e).__name__}: {e}"[:400])
        raise
    url = f"https://youtu.be/{video_id}"
    report("uploaded", title, url)
    print(f"Uploaded {url}")


if __name__ == "__main__":
    main()
