"""Renders one Studio job: the uploaded character and background go through Blender, then a short narrated video goes to YouTube.

Runs from the "Studio render" GitHub Actions workflow with JOB_ID set. Reports progress back to Ultron.
Any failure is reported and stops the run.
"""
import asyncio, json, os, subprocess, sys, tempfile, time, textwrap
from pathlib import Path

import edge_tts
import numpy as np
import requests
from PIL import Image

from studio_post import postprocess

HERE = Path(__file__).resolve().parent
JOB = os.environ.get("JOB_ID", "").strip()
FPS = 24
DEFAULT_SECONDS = 12
MIN_SECONDS = 6
MAX_SECONDS = 45
VOICE = "en-US-AndrewNeural"
# Each character speaks in their own voice unless their character has one set.
DEFAULT_VOICES = ["en-US-ChristopherNeural", "en-US-EricNeural", "en-US-AvaNeural"]
MAX_LINES = 16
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


def gemini_script(story, seconds, count):
    key = need("GEMINI_API_KEY")
    model = need("GEMINI_MODEL").removeprefix("models/").strip()
    prompt = (
        f"Write a {seconds}-second vertical YouTube Short based on this story idea: {story}. "
        "Act as a film director. First plan 10 different candidate shot plans (takes), each a full shot list. "
        "Vary shot size, angle, lens, camera move and focus across the takes, and never repeat the same setup. "
        "Score each take out of 100 on emotional impact, readability, composition, continuity and anime feasibility (20 each). "
        "Plans always move; never leave the camera static without reason. "
        "Write the spoken part as quick dialogue between the characters, with no narrator. "
        "The lines play back to back with no pauses, so keep each line under 12 words and give 8 to 14 lines. "
        f"There are {count} character(s), numbered from 0. Each line is at most 20 words, in that character's own voice, "
        "and the lines are in speaking order. "
        'Return only JSON: {"title": "under 70 characters", "narration": "a one-sentence summary", "style": "orbit" or "push", '
        '"weather": "rain" or "clear", '
        '"lines": [{"character": 0, "text": "...", "start": seconds into the video}], '
        '"takes": [{"take_id": "Take_01", "setup": "short label", "score": 0 to 100, '
        '"shots": [{"seconds": number, "shot": "WS" or "OTS" or "MS" or "CU" or "ECU", '
        '"focus": 0, 1 or 2 (character index), "move": "orbit" or "push" or "dolly" or "handheld" or "static", "hit": true or false, "smear": true or false, "lightning": true or false}]}], '
        '"characters": [{"index": 0, "blink_sec": 2 to 6, "sway": 0.1 to 0.4, "hop": 0 to 0.2, "turn_deg": -30 to 30}]}. '
        "Give one entry in characters for each character, by index, with a distinct movement style for each. "
        f"The shots must add up to {seconds} seconds, each 1.5 to 4 seconds so the edit stays brisk, and open with a WS. "
        "Mark at most two shots as hit (the clash beat), smear on fast slash or whip shots, and lightning on a storm beat. "
        "Use rain only if the story is set in rain. "
        "Keep it clear and vivid."
    )
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
    # Ask for JSON directly, with room for ten full takes, so the reply is not cut off part way.
    body = {"contents": [{"role": "user", "parts": [{"text": prompt}]}],
            "generationConfig": {"responseMimeType": "application/json", "maxOutputTokens": 8192,
                                 "temperature": 0.9}}
    data = None
    for parse_try in range(3):
        r = None
        # The model is sometimes briefly overloaded (429 or 503). Wait and try again rather than failing the video.
        # Demand spikes can last several minutes, so keep trying for about six minutes in total.
        for attempt in range(8):
            r = requests.post(url, headers={"x-goog-api-key": key, "Content-Type": "application/json"},
                              json=body, timeout=120)
            if r.ok or r.status_code not in (429, 500, 502, 503, 504):
                break
            wait = min(15 * (attempt + 1), 60)
            print(f"Gemini is busy ({r.status_code}); trying again in {wait}s (attempt {attempt + 2} of 8)")
            time.sleep(wait)
        if not r.ok:
            sys.exit(f"Gemini refused the request ({r.status_code}): {r.text[:300]}")
        cand = r.json()["candidates"][0]
        text = cand["content"]["parts"][0]["text"]
        try:
            data = json.loads(text.replace("```json", "").replace("```", "").strip())
            break
        except json.JSONDecodeError:
            print(f"Gemini returned unreadable JSON (finish: {cand.get('finishReason')}); asking again "
                  f"(attempt {parse_try + 2} of 3)")
            time.sleep(5)
    if data is None:
        sys.exit("Gemini kept returning unreadable JSON")
    data["lines"] = clean_lines(data.get("lines"), count, seconds)
    if not data.get("narration") and not data["lines"]:
        sys.exit("Gemini returned no dialogue or narration")
    if not data.get("narration"):
        data["narration"] = " ".join(line["text"] for line in data["lines"])
    if data.get("style") not in ("orbit", "push"):
        data["style"] = "orbit"
    takes = clean_takes(data.get("takes"))
    if takes:
        # The code, not the model, picks the winner: the highest score wins, and the earliest take breaks ties.
        best = max(takes, key=lambda t: t["score"])
        data["shots"] = best["shots"]
        data["take_selection"] = {"total_takes_generated": len(takes), "selected_take_id": best["take_id"],
                                  "winner_score": best["score"],
                                  "candidates": [{"take_id": t["take_id"], "setup": t["setup"], "score": t["score"]} for t in takes]}
        print("TAKE SCORECARD:")
        for t in takes:
            print(f"  {t['take_id']} {t['score']:>3} {t['setup']}" + ("  <- selected" if t is best else ""))
    else:
        data["shots"] = clean_shots(data.get("shots"))
        data["take_selection"] = None
    data["profiles"] = clean_profiles(data.get("characters"))
    data["weather"] = clean_weather(data.get("weather"))
    return data


def clean_takes(raw):
    """Keep up to 10 valid candidate takes, each with a scored, cleaned shot list."""
    if not isinstance(raw, list):
        return []
    out = []
    for t in raw[:10]:
        if not isinstance(t, dict):
            continue
        shots = clean_shots(t.get("shots"))
        try:
            score = min(100.0, max(0.0, float(t.get("score", 0))))
        except (TypeError, ValueError):
            continue
        if not shots:
            continue
        out.append({"take_id": str(t.get("take_id", f"Take_{len(out) + 1:02d}"))[:20],
                    "setup": str(t.get("setup", ""))[:80], "score": score, "shots": shots})
    return out


def clean_lines(raw, count, seconds):
    """Keep only lines that name a real character and have text. Lines are sorted by start time."""
    if not isinstance(raw, list):
        return []
    out = []
    for s in raw[:MAX_LINES]:
        if not isinstance(s, dict):
            continue
        try:
            who = int(s.get("character", -1))
            start = float(s.get("start", 0))
        except (TypeError, ValueError):
            continue
        text = str(s.get("text", "")).strip()[:160]
        if not text or not (0 <= who < count):
            continue
        out.append({"character": who, "text": text, "start": min(max(start, 0.0), max(seconds - 1.0, 0.0))})
    return sorted(out, key=lambda line: line["start"])


def clip_seconds(path):
    res = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path],
                         capture_output=True, text=True, check=True)
    return float(res.stdout.strip() or 0)


def build_dialogue(lines, voices, work, seconds):
    """Speak each line in its character's voice and lay the lines out back to back.

    Gemini's start times only set the order. Each clip is placed right after the previous one using its
    measured length, so there are no silent gaps. Characters are panned: the first left, the second right.
    A change of speaker overlaps the lines slightly (a J-cut). Returns (audio path, speech intervals per
    character), or (None, {}) if no line fits."""
    gap, jcut = 0.2, 0.15
    cmd = ["ffmpeg", "-y"]
    filters, labels = [], []
    speech = {}
    t, k, prev = 0.3, 0, None
    last_end = 0.0
    for i, line in enumerate(lines):
        path = os.path.join(work, f"line{i}.mp3")
        who = line["character"]
        asyncio.run(make_voice(line["text"], path, voices[who]))
        dur = clip_seconds(path)
        if prev is not None and who != prev:
            t = max(0.0, t - jcut)
        if t + dur > seconds:
            print("DIALOGUE DROPPED (out of time):", line["text"][:60])
            continue
        cmd += ["-i", path]
        ms = int(t * 1000)
        pan = {0: "c0=c0|c1=0*c0", 1: "c0=0*c0|c1=c0"}.get(who, "c0=c0|c1=c0")
        filters.append(f"[{k}:a]aformat=channel_layouts=mono,pan=stereo|{pan},volume=-8dB,"
                       f"adelay={ms}|{ms},apad=whole_dur={seconds}[a{k}]")
        labels.append(f"[a{k}]")
        speech.setdefault(who, []).append([round(t, 2), round(t + dur, 2)])
        last_end = max(last_end, t + dur)
        prev = who
        t += dur + gap
        k += 1
    if not labels:
        return None, {}
    filters.append("".join(labels) + f"amix=inputs={k}:normalize=0:dropout_transition=0[aout]")
    print(f"DIALOGUE: {k} lines, speech ends at {last_end:.1f}s of {seconds}s")
    out = os.path.join(work, "dialogue.m4a")
    cmd += ["-filter_complex", ";".join(filters), "-map", "[aout]", "-t", f"{seconds:.2f}",
            "-ar", "44100", "-ac", "2", "-c:a", "aac", "-b:a", "128k", out]
    subprocess.run(cmd, check=True, capture_output=True)
    return out, speech


def build_soundtrack(dialogue, seconds, weather, work):
    """Dialogue over a generated ambient bed. The bed ducks under speech (sidechain). Rain adds a noise bed."""
    out = os.path.join(work, "mix.m4a")
    bed = (f"aevalsrc=0.05*sin(2*PI*55*t)+0.035*sin(2*PI*82.5*t)"
           f"+0.02*sin(2*PI*110*t)*(0.5+0.5*sin(2*PI*0.2*t)):s=44100:d={seconds}:c=stereo")
    cmd = ["ffmpeg", "-y", "-i", dialogue, "-f", "lavfi", "-i", bed]
    duck = "[bgm0][dk]sidechaincompress=threshold=0.02:ratio=10:attack=15:release=350[bgm]"
    head = "[0:a]aformat=channel_layouts=stereo:sample_rates=44100,asplit=2[dl][dk];[1:a]volume=0.4[bgm0];"
    if weather == "rain":
        cmd += ["-f", "lavfi", "-i", f"anoisesrc=color=pink:amplitude=0.6:d={seconds}:s=44100"]
        fc = (head + duck + ";[2:a]aformat=channel_layouts=stereo,volume=0.05[amb];"
              "[dl][bgm][amb]amix=inputs=3:normalize=0:duration=first[aout]")
    else:
        fc = head + duck + ";[dl][bgm]amix=inputs=2:normalize=0:duration=first[aout]"
    cmd += ["-filter_complex", fc, "-map", "[aout]", "-c:a", "aac", "-b:a", "128k", out]
    subprocess.run(cmd, check=True, capture_output=True)
    return out


def clean_weather(raw):
    return "rain" if str(raw or "").strip().lower() == "rain" else "clear"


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
    for s in raw[:14]:
        try:
            seconds = min(4.0, max(1.0, float(s.get("seconds", 2.5))))
            focus = min(2, max(0, int(s.get("focus", 0))))
        except (TypeError, ValueError, AttributeError):
            return []
        out.append({
            "seconds": seconds,
            "shot": s.get("shot") if s.get("shot") in SHOT_SIZES else "MS",
            "focus": focus,
            "move": s.get("move") if s.get("move") in SHOT_MOVES else "orbit",
            "hit": s.get("hit") is True,
            "smear": s.get("smear") is True,
            "lightning": s.get("lightning") is True,
        })
    hits = 0
    for shot in out:
        if shot["hit"]:
            hits += 1
            if hits > 2:
                shot["hit"] = False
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
    # A slightly quicker speaking rate keeps the dialogue moving. The voice service sometimes drops a
    # connection before sending audio, so a failed line is tried again after a short wait.
    last = None
    for attempt in range(4):
        try:
            await edge_tts.Communicate(text, voice or VOICE, rate="+10%").save(path)
            return
        except Exception as e:
            last = e
            print(f"Voice service failed ({type(e).__name__}); trying again (attempt {attempt + 2} of 4)")
            await asyncio.sleep(5 * (attempt + 1))
    raise last


STATUS_KEYS = ("EVAL", "CAMERA", "VIEW", "PLACED", "OBJ", "SKELETON", "PROFILE", "SHAPE", "CAST", "SHOTS", "TOON", "OUTLINE", "EFFECTS", "EMOTE", "RAIN", "RENDERING", "RENDER DONE")


def run_blender(cast_file, background, frames_dir, frames, style, scale=1.0, shots_file="", plain=False, weather="clear", plain_figures=False):
    scene = HERE / "studio_scene.py"
    cmd = ["blender", "-b", "-P", str(scene), "--", cast_file, background or "-", frames_dir,
           str(frames), str(FPS), style, str(scale), shots_file or "-"]
    env = dict(os.environ)
    env["STUDIO_WEATHER"] = weather
    if plain:
        env["STUDIO_ANIME"] = "0"
    if plain_figures:
        env["STUDIO_PLAIN_FIGURES"] = "1"
    res = subprocess.run(cmd, capture_output=True, text=True, timeout=5 * 3600, env=env)
    # Print every status line the scene reports (the log tail alone hides the early cast lines).
    for line in res.stdout.splitlines():
        if any(key in line for key in STATUS_KEYS) or "FAILED" in line:
            print(line)
    if res.returncode != 0 or "RENDER DONE" not in res.stdout:
        print(res.stderr[-2000:])
        sys.exit("Blender could not render the scene. The log above shows where it stopped.")


def pink_pixels(frames_dir, frames):
    """Counts figure-coloured pixels in a few frames. Zero means the figures are not being drawn at all."""
    counts = []
    for q in (0.25, 0.5, 0.75):
        path = os.path.join(frames_dir, f"frame_{max(1, int(frames * q)):04d}.png")
        if not os.path.exists(path):
            continue
        arr = np.asarray(Image.open(path).convert("RGB"), dtype=np.int16)
        r, g, b = arr[..., 0], arr[..., 1], arr[..., 2]
        mask = (r > 180) & (b > 140) & (r - g > 60) & (b - g > 40)
        counts.append(int(mask.sum()))
    return counts


def mean_brightness(frames_dir, frames):
    """Average brightness (0-255) of a few sampled frames, so a black or empty render is caught."""
    samples = []
    for q in (0.25, 0.5, 0.75):
        path = os.path.join(frames_dir, f"frame_{max(1, int(frames * q)):04d}.png")
        res = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-vf", "scale=1:1:flags=area,format=gray",
                              "-f", "rawvideo", "-"], capture_output=True)
        if res.stdout:
            samples.append(res.stdout[0])
    return sum(samples) / len(samples) if samples else 0.0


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


def clean_text(text):
    """YouTube rejects angle brackets and control characters in titles and descriptions."""
    return "".join(ch for ch in str(text).replace("<", "").replace(">", "") if ch == "\n" or ch >= " ")


def upload(path, title, description):
    owner = need("OWNER_UID")
    t = requests.post(f"{BASE}/api/youtube/token", headers={**auth(), "Content-Type": "application/json"},
                      json={"uid": owner}, timeout=60)
    t.raise_for_status()
    access = t.json()["access_token"]
    size = os.path.getsize(path)
    meta = {
        "snippet": {"title": clean_text(title)[:95], "description": clean_text(description)[:4000], "categoryId": "22"},
        "status": {"privacyStatus": "private", "selfDeclaredMadeForKids": False, "containsSyntheticMedia": True},
    }
    start = requests.post(UPLOAD_URL, headers={
        "Authorization": "Bearer " + access,
        "Content-Type": "application/json; charset=UTF-8",
        "X-Upload-Content-Length": str(size),
        "X-Upload-Content-Type": "video/mp4",
    }, json=meta, timeout=60)
    if not start.ok:
        raise RuntimeError(f"YouTube refused the upload ({start.status_code}): {start.text[:400]}")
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
        cast = (job.get("cast") or [{"path": job["character"]}])[:3]
        script = gemini_script(job["story"], seconds, len(cast))
        title = script["title"].strip()[:85]
        if "#Shorts" not in title:
            title = (title + " #Shorts")[:100]
        print("Title:", title, "| style:", script["style"], "| weather:", script["weather"], "| seconds:", seconds)
        with tempfile.TemporaryDirectory() as work:
            # Up to three characters. Each has its own voice, movement profile and emote.
            voices = [c.get("voice") or DEFAULT_VOICES[i] for i, c in enumerate(cast)]
            # The dialogue comes first: its timing tells each character's mouth when to move.
            dialogue, speech = None, {}
            if script["lines"]:
                dialogue, speech = build_dialogue(script["lines"], voices, work, seconds)
            if not dialogue:
                dialogue = os.path.join(work, "voice.mp3")
                asyncio.run(make_voice(script["narration"], dialogue, voices[0]))
            soundtrack = build_soundtrack(dialogue, seconds, script["weather"], work)
            cast_files = []
            for i, c in enumerate(cast):
                ext = os.path.splitext(c["path"])[1].lower() or ".glb"
                path = download("character", os.path.join(work, f"character{i}{ext}"), index=i)
                profiles = script.get("profiles", [])
                cast_files.append({"file": path, "emote": c.get("emote", ""),
                                   "profile": profiles[i] if i < len(profiles) else {},
                                   "speech": speech.get(i, [])})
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
            run_blender(cast_json, background, frames_dir, frames, script["style"], scale, shots_json,
                        weather=script["weather"])
            bright = mean_brightness(frames_dir, frames)
            figs = pink_pixels(frames_dir, frames)
            print("FIGURE PIXELS (pink, sampled frames):", figs)
            if sum(figs) < 2000:
                # The figures are barely in the picture: draw them plain and bright, and render again.
                print("FIGURES FAINT: re-rendering with plain bright figures")
                for name in os.listdir(frames_dir):
                    os.remove(os.path.join(frames_dir, name))
                run_blender(cast_json, background, frames_dir, frames, script["style"], scale, shots_json,
                            weather=script["weather"], plain_figures=True)
                print("FIGURE PIXELS after plain figures:", pink_pixels(frames_dir, frames))
            print("FRAME BRIGHTNESS:", round(bright, 1))
            if bright < 12:
                # Nearly black frames mean the stylised look failed; render again with the plain look.
                print("FRAMES TOO DARK: re-rendering with the plain look")
                for name in os.listdir(frames_dir):
                    os.remove(os.path.join(frames_dir, name))
                run_blender(cast_json, background, frames_dir, frames, script["style"], scale, shots_json,
                            plain=True, weather=script["weather"])
            post_dir = os.path.join(work, "post")
            postprocess(frames_dir, post_dir, frames, script.get("shots") or [], FPS)
            final = os.path.join(work, "final.mp4")
            join(post_dir, soundtrack, final, seconds)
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
