"""Daily short story video: a narrated ~30 second story with text cards, uploaded to YouTube in one attempt.

Pipeline (runs once, from GitHub Actions):
  1. Gemini writes a short story narration and five caption lines for the topic.
  2. edge-tts reads the narration (free, no key).
  3. ffmpeg renders five 6-second text cards on coloured backgrounds (no GPU needed).
  4. ffmpeg joins the cards, cuts them to the narration length and adds the voice.
  5. The video is uploaded to the owner's channel with a synthetic-media label.
Any failure stops the run. There are no retries, so the daily quota is never used twice.
"""
import asyncio, json, os, subprocess, sys, tempfile, textwrap, time
from pathlib import Path

import edge_tts
import requests

ROOT = Path(__file__).resolve().parent.parent
TOPIC = os.environ.get("TOPIC", "").strip() or (ROOT / "video" / "topic.txt").read_text(encoding="utf-8").strip()
CARDS = 5
CARD_SECONDS = 6
VOICE = "en-US-AndrewNeural"
PRIVACY = "private"  # test run: change to "public" once the test video looks right
FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
COLORS = ["0x1d3557", "0x2a9d8f", "0x6d597a", "0xb5542d", "0x264653"]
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
        f"Write a 30-second short story (about 75 words) about: {topic}. "
        f"Split the story into exactly {CARDS} short lines, one per on-screen card, each under 12 words. "
        "Return only JSON: "
        '{"title": "under 80 characters", "narration": "the full story in one paragraph", '
        '"cards": ["line 1", "line 2", "line 3", "line 4", "line 5"]}. '
        "Keep the story calm, warm and easy to follow."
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
    if len(data.get("cards", [])) != CARDS or not data.get("narration"):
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


def make_cards(lines, workdir):
    """One text card per line: a coloured background with the line centred on it."""
    clips = []
    for i, line in enumerate(lines):
        text_file = Path(workdir) / f"card{i}.txt"
        text_file.write_text(textwrap.fill(line, width=30), encoding="utf-8")
        dest = Path(workdir) / f"card{i}.mp4"
        subprocess.run(
            ["ffmpeg", "-y", "-f", "lavfi",
             "-i", f"color=c={COLORS[i % len(COLORS)]}:s=704x512:r=24:d={CARD_SECONDS}",
             "-vf", f"drawtext=fontfile={FONT}:textfile={text_file}:fontsize=34:fontcolor=white"
                    ":x=(w-text_w)/2:y=(h-text_h)/2:line_spacing=12",
             "-c:v", "libx264", "-pix_fmt", "yuv420p", str(dest)],
            check=True, capture_output=True,
        )
        clips.append(dest)
    return clips


def join(clips, voice, seconds, out):
    listfile = Path(out).with_suffix(".txt")
    listfile.write_text("".join(f"file '{c}'\n" for c in clips), encoding="utf-8")
    joined = Path(out).with_name("joined.mp4")
    subprocess.run(
        ["ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", str(listfile),
         "-vf", "scale=704:512,fps=24", "-c:v", "libx264", "-pix_fmt", "yuv420p", str(joined)],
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
        "status": {"privacyStatus": PRIVACY, "selfDeclaredMadeForKids": False, "containsSyntheticMedia": True},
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
            seconds = min(audio_seconds(voice), CARDS * CARD_SECONDS)
            clips = make_cards(script["cards"], work)
            final = str(Path(work) / "final.mp4")
            join(clips, voice, seconds, final)
            video_id = upload(final, title, script["narration"])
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
