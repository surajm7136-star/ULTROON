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
DEFAULT_SECONDS = 12
MIN_SECONDS = 6
MAX_SECONDS = 30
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


def gemini_script(story, seconds):
    key = need("GEMINI_API_KEY")
    model = need("GEMINI_MODEL").removeprefix("models/").strip()
    prompt = (
        f"Write a {seconds}-second narration (about {seconds * 2} words) for a vertical YouTube Short based on this story idea: {story}. "
        "Act as a film director: plan shots that always move, never leave the camera static without reason, "
        "and cut between sizes to follow the emotion. "
        'Return only JSON: {"title": "under 70 characters", "narration": "...", "style": "orbit" or "push", '
        '"shots": [{"seconds": number, "shot": "WS" or "OTS" or "MS" or "CU" or "ECU", '
        '"focus": 0, 1 or 2 (character index), "move": "orbit" or "push" or "dolly" or "handheld" or "static"}], '
        '"characters": [{"index": 0, "blink_sec": 2 to 6, "sway": 0.1 to 0.4, "hop": 0 to 0.2, "turn_deg": -30 to 30}]}. '
        "Give one entry in characters for each character, by index, with a distinct movement style for each. "
        f"The shots must add up to {seconds} seconds, each 2 to 6 seconds, and open with a WS. "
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
    data["shots"] = clean_shots(data.get("shots"))
    data["profiles"] = clean_profiles(data.get("characters"))
    return data


def clean_profiles(raw):
    """Movement style per character, clamped to safe ranges. Missing values keep the scene defaults."""
    if not isinstance(raw, list):
        return []
    out = []
    for p in raw[:3]:
        if not isinstance(p, dict):
            out.append({})
            continue
        prof = {}
        for key, lo, hi in (("blink_sec", 1.5, 8.0), ("sway", 0.0, 0.5), ("hop", 0.0, 0.25), ("turn_deg", -45.0, 45.0)):
            try:
                prof[key] = min(hi, max(lo, float(p[key])))
            except (KeyError, TypeError, ValueError):
                pass
        out.append(prof)
    return out


SHOT_SIZES = ("WS", "OTS", "MS", "CU", "ECU")
SHOT_MOVES = ("orbit", "push", "dolly", "handheld", "static")


def clean_shots(raw):
    """Keep only well-formed shots. An empty list means the scene falls back to the simple camera style."""
    if not isinstance(raw, list):
        return []
    out = []
    for s in raw[:12]:
        try:
            seconds = min(6.0, max(1.0, float(s.get("seconds", 3))))
            focus = min(2, max(0, int(s.get("focus", 0))))
        except (TypeError, ValueError, AttributeError):
            return []
        out.append({
            "seconds": seconds,
            "shot": s.get("shot") if s.get("shot") in SHOT_SIZES else "MS",
            "focus": focus,
            "move": s.get("move") if s.get("move") in SHOT_MOVES else "orbit",
        })
    return out


def download(which, dest, index=0):
    r = requests.get(f"{BASE}/api/studio/asset", params={"id": JOB, "which": which, "index": index}, headers=auth(), stream=True, timeout=900)
    if not r.ok:
        sys.exit(f"Could not download the {which} file ({r.status_code}): {r.text[:200]}")
    with open(dest, "wb") as f:
        for chunk in r.iter_content(chunk_size=1024 * 1024):
            f.write(chunk)
    return dest


async def make_voice(text, path, voice):
    await edge_tts.Communicate(text, voice or VOICE).save(path)


def run_blender(cast_file, background, frames_dir, frames, style, scale=1.0, shots_file=""):
    scene = HERE / "studio_scene.py"
    cmd = ["blender", "-b", "-P", str(scene), "--", cast_file, background or "-", frames_dir,
           str(frames), str(FPS), style, str(scale), shots_file or "-"]
    res = subprocess.run(cmd, capture_output=True, text=True, timeout=5 * 3600)
    tail = "\n".join(res.stdout.splitlines()[-25:])
    print(tail)
    if res.returncode != 0 or "RENDER DONE" not in res.stdout:
        print(res.stderr[-2000:])
        sys.exit("Blender could not render the scene. The log above shows where it stopped.")


def join(frames_dir, voice, out, seconds):
    fade_out = max(seconds - 0.5, 0)
    subprocess.run(
        ["ffmpeg", "-y", "-framerate", str(FPS), "-i", os.path.join(frames_dir, "frame_%04d.png"),
         "-i", voice, "-t", f"{seconds:.2f}",
         # Fades in and out, a soft vignette and light film grain for a finished look.
         "-vf", f"fade=t=in:st=0:d=0.5,fade=t=out:st={fade_out:.2f}:d=0.5,vignette=PI/5,noise=alls=6:allf=t",
         # Broadcast-style loudness for the narration (-14 LUFS, true peak -1.5 dB).
         "-af", "loudnorm=I=-14:TP=-1.5:LRA=11",
         "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "128k", out],
        check=True, capture_output=True,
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
        try:
            seconds = min(MAX_SECONDS, max(MIN_SECONDS, int(job.get("seconds") or DEFAULT_SECONDS)))
        except (TypeError, ValueError):
            seconds = DEFAULT_SECONDS
        frames = FPS * seconds
        script = gemini_script(job["story"], seconds)
        title = script["title"].strip()[:85]
        if "#Shorts" not in title:
            title = (title + " #Shorts")[:100]
        print("Title:", title, "| style:", script["style"])
        with tempfile.TemporaryDirectory() as work:
            # Up to three characters. Each has its own emote; the first character's voice narrates.
            cast = (job.get("cast") or [{"path": job["character"]}])[:3]
            cast_files = []
            for i, c in enumerate(cast):
                ext = os.path.splitext(c["path"])[1].lower() or ".glb"
                path = download("character", os.path.join(work, f"character{i}{ext}"), index=i)
                profiles = script.get("profiles", [])
                cast_files.append({"file": path, "emote": c.get("emote", ""),
                                   "profile": profiles[i] if i < len(profiles) else {}})
            cast_json = os.path.join(work, "cast.json")
            with open(cast_json, "w", encoding="utf-8") as f:
                json.dump(cast_files, f)
            background = download("background", os.path.join(work, "background" + os.path.splitext(job["background"])[1].lower()))
            frames_dir = os.path.join(work, "frames")
            os.makedirs(frames_dir)
            scale = min(3.0, max(0.3, float(job.get("scale") or 1.0)))
            shots_json = os.path.join(work, "shots.json")
            with open(shots_json, "w", encoding="utf-8") as f:
                json.dump(script.get("shots", []), f)
            run_blender(cast_json, background, frames_dir, frames, script["style"], scale, shots_json)
            voice = os.path.join(work, "voice.mp3")
            asyncio.run(make_voice(script["narration"], voice, cast[0].get("voice", "")))
            final = os.path.join(work, "final.mp4")
            join(frames_dir, voice, final, seconds)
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
