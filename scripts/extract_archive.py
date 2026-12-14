"""Extracts one archive that was attached in Ultron chat, then sends its contents back.

Runs from the "Extract archive" GitHub Actions workflow with JOB_ID set. 7-Zip reads rar, 7z, zip, tar and more.
The result is a listing of every entry plus the text of the readable files, in the same form the browser uses.
Any failure is reported back to Ultron.
"""
import os, subprocess, sys, tempfile
from pathlib import Path

import requests

JOB = os.environ.get("JOB_ID", "").strip()
BASE = os.environ.get("ULTRON_URL", "").strip().rstrip("/")
SECRET = os.environ.get("CRON_SECRET", "").strip()
LIST_MAX = 400
TEXT_TOTAL = 150000
TEXT_FILE = 200000
TEXT_EXT = {".txt", ".md", ".markdown", ".csv", ".tsv", ".json", ".xml", ".yaml", ".yml", ".log", ".ini", ".cfg",
            ".conf", ".html", ".htm", ".css", ".js", ".jsx", ".ts", ".tsx", ".py", ".java", ".c", ".cpp", ".h", ".cs",
            ".go", ".rs", ".rb", ".php", ".sql", ".sh", ".ps1", ".bat", ".toml", ".env", ".srt", ".vtt"}


def auth():
    return {"Authorization": f"Bearer {SECRET}"}


def report(status, text="", error=""):
    requests.post(f"{BASE}/api/archives/job", headers={**auth(), "Content-Type": "application/json"},
                  json={"id": JOB, "status": status, "text": text, "error": error}, timeout=60)


def fmt(n):
    return f"{n} B" if n < 1024 else f"{n / 1024:.1f} KB" if n < 1048576 else f"{n / 1048576:.1f} MB"


def download(dest):
    r = requests.get(f"{BASE}/api/archives/file", params={"id": JOB}, headers=auth(), stream=True, timeout=600)
    if not r.ok:
        sys.exit(f"Could not download the archive ({r.status_code}).")
    with open(dest, "wb") as fh:
        for chunk in r.iter_content(1 << 20):
            fh.write(chunk)


def readable(path, size):
    if Path(path).suffix.lower() not in TEXT_EXT and Path(path).suffix:
        return None
    with open(path, "rb") as fh:
        head = fh.read(TEXT_FILE)
    if b"\x00" in head[:1000]:
        return None
    return head.decode("utf-8", errors="replace")


def build_text(name, size, label, entries, files_count, folders_count):
    lines = [f"[Archive: {name} ({fmt(size)}, {label}). {files_count} file{'s' if files_count != 1 else ''}, "
             f"{folders_count} folder{'s' if folders_count != 1 else ''}.]", "", "Contents:"]
    for rel, sz, is_dir in entries[:LIST_MAX]:
        lines.append(f"  {rel}{'/' if is_dir else ''}" + ("" if is_dir else f" ({fmt(sz)})"))
    if len(entries) > LIST_MAX:
        lines.append(f"  …and {len(entries) - LIST_MAX} more entries not listed.")
    budget = TEXT_TOTAL
    shown = 0
    for rel, text in readable_files:
        if budget <= 0:
            lines.append("\n[More text files were not included: the archive text limit was reached.]")
            break
        part = text[:min(budget, TEXT_FILE)]
        budget -= len(part)
        shown += 1
        lines.append(f"\n--- {rel} ---\n{part}" + ("\n[This file was cut short.]" if len(text) > len(part) else ""))
    if not shown:
        lines.append("\n[No readable text files in this archive. Only the listing is included.]")
    return "\n".join(lines)


readable_files = []


def main():
    global readable_files
    if not (JOB and BASE and SECRET):
        sys.exit("JOB_ID, ULTRON_URL and CRON_SECRET must be set")
    report("running")
    try:
        job = requests.get(f"{BASE}/api/archives/job", params={"id": JOB}, headers=auth(), timeout=60)
        if not job.ok:
            sys.exit(f"Could not read the job ({job.status_code}): {job.text[:200]}")
        job = job.json()
        name = os.path.basename(job.get("name") or "archive")
        ext = Path(name).suffix.lower()
        label = {".rar": "RAR", ".7z": "7z"}.get(ext, (ext[1:] or "archive").upper())
        with tempfile.TemporaryDirectory() as work:
            arc = os.path.join(work, "archive" + ext)
            out = os.path.join(work, "out")
            os.makedirs(out)
            download(arc)
            size = os.path.getsize(arc)
            # No password is given, and stdin is closed, so an encrypted archive fails instead of waiting.
            res = subprocess.run(["7z", "x", "-y", f"-o{out}", arc], stdin=subprocess.DEVNULL,
                                 capture_output=True, text=True, timeout=900)
            if res.returncode not in (0, 1):
                tail = (res.stdout + res.stderr).strip().splitlines()[-3:]
                sys.exit("7-Zip could not open this archive" + (": " + " ".join(tail) if tail else "")
                         + ". It may be damaged or password-protected.")
            entries = []
            files_count = folders_count = 0
            readable_files = []
            for root, dirs, files in os.walk(out):
                for d in sorted(dirs):
                    rel = os.path.relpath(os.path.join(root, d), out).replace(os.sep, "/")
                    entries.append((rel, 0, True))
                    folders_count += 1
                for f in sorted(files):
                    full = os.path.join(root, f)
                    rel = os.path.relpath(full, out).replace(os.sep, "/")
                    sz = os.path.getsize(full)
                    entries.append((rel, sz, False))
                    files_count += 1
                    text = readable(full, sz)
                    if text is not None:
                        readable_files.append((rel, text))
            entries.sort()
            text = build_text(name, size, label, entries, files_count, folders_count)
        report("done", text=text)
        print(f"Extracted {files_count} files from {name}")
    except SystemExit as e:
        report("failed", error=str(e.code)[:400])
        raise
    except Exception as e:
        report("failed", error=f"{type(e).__name__}: {e}"[:400])
        raise


if __name__ == "__main__":
    main()
