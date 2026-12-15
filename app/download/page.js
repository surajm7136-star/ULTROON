// Download page for the Ultron Android app and the web app.
import fs from "fs";
import path from "path";
import { Icon } from "../../components/Icon";
import { SITE_URL, SITE_NAME } from "../../lib/site";

const TITLE = "Download ULTRON";
const DESCRIPTION = "Get the ULTRON Android app: a voice and chat assistant with a floating orb, memories, Google integration and Shorts studio.";
export const metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/download" },
  openGraph: { type: "website", url: "/download", siteName: SITE_NAME, title: TITLE, description: DESCRIPTION },
};

// Where the Android APK is downloaded from. Upload the signed APK to public/ultron.apk,
// or set NEXT_PUBLIC_APK_URL to a hosted copy (for example a GitHub release asset).
const APK_URL = process.env.NEXT_PUBLIC_APK_URL || "/ultron.apk";
const APP_VERSION = "1.1";
const APP_SIZE_NOTE = "Size is shown by your browser when the download starts.";

// Screenshots: drop PNG or JPG files into public/download/ named screenshot-1.png,
// screenshot-2.png and so on. Only files that exist are shown, checked at build time.
const SCREENSHOT_CAPTIONS = ["Home", "Chat", "Floating orb", "Studio"];
const SCREENSHOTS = SCREENSHOT_CAPTIONS.map((caption, i) => {
  const name = `screenshot-${i + 1}`;
  const ext = [".png", ".jpg", ".jpeg", ".webp"].find((e) =>
    fs.existsSync(path.join(process.cwd(), "public", "download", name + e))
  );
  return ext ? { src: `/download/${name}${ext}`, caption: caption } : null;
}).filter(Boolean);

const FEATURES = [
  { icon: "chat", title: "Chat and voice", text: "Type or speak to Ultron. Replies can be read aloud in the voice you pick." },
  { icon: "ear", title: "Wake word", text: 'Say "Hey Ultron" to give a command, in Chrome or the Android app.' },
  { icon: "orb", title: "Floating orb", text: "A small orb stays on top of other apps so Ultron is one tap away. You can set its transparency, edge snapping and animations." },
  { icon: "layers", title: "Memory", text: "Save the things Ultron should always remember about you, and review or remove them at any time." },
  { icon: "link", title: "Google account", text: "Sign in with Google to see your YouTube channel videos, your calendar and nearby places." },
  { icon: "bell", title: "Notifications", text: "Ultron can read your notifications aloud when you allow notification access. You can turn this off at any time." },
  { icon: "paperclip", title: "Files and archives", text: "Attach PDFs, images, text files and ZIP or TAR archives. Ultron reads them and answers questions about them." },
  { icon: "film", title: "Studio", text: "Make short videos from your own characters and backgrounds, then see every video you made in the video library." },
  { icon: "folder", title: "Your history", text: "Chat history is kept in your browser. Export it as a file, or clear it in Settings." },
  { icon: "shield", title: "You stay in control", text: "Delete your account from Settings. This removes your memories, Google connection and saved data." },
];

const SPECS = [
  ["Product", "ULTRON, voice and chat assistant"],
  ["Version", APP_VERSION],
  ["Android package", "com.ultron.app"],
  ["Platform", "Android 8.0 (Oreo) or later, API 26+"],
  ["Built for", "Android 14 (API 34)"],
  ["Web app", "Runs in modern browsers; can be added to your home screen"],
  ["Sign-in", "Google account (optional, needed for YouTube and calendar)"],
];

const PERMISSIONS = [
  ["Internet", "Talk to Ultron's servers and the services that answer your requests."],
  ["Microphone", "Listen to your voice commands and the wake word."],
  ["Camera (optional)", "Only if you use camera features. The app works without it."],
  ["Display over other apps", "Show the floating orb on top of other apps."],
  ["Notifications", "Show Ultron alerts, such as approval requests."],
  ["Notification access (optional)", "Read your notifications aloud. Off unless you turn it on."],
  ["Biometrics", "Confirm sensitive actions with your fingerprint or face."],
  ["Start on boot", "Bring the floating orb back after your phone restarts."],
];

const STEPS = [
  "Tap Download the Android app and wait for the file to finish.",
  "Open the downloaded file from your notifications or your Downloads folder.",
  "If Android asks, allow installs from this source (your browser) for this one time.",
  "Tap Install, then Open. Sign in with Google to unlock YouTube, calendar and memories.",
];

const css = `
.dl{max-width:960px;margin:0 auto;padding:28px 16px 64px;font-family:var(--body);color:var(--ink);background:var(--void);min-height:100vh;line-height:1.6}
.dl a{color:var(--cyan)}
.dl-hero{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,340px);gap:24px;align-items:center}
.dl-title{font-family:var(--head);font-size:clamp(32px,6vw,54px);letter-spacing:.12em;text-transform:uppercase;margin:0;color:var(--info);line-height:1.05}
.dl-sub{color:var(--dim);font-size:17px;margin:12px 0 0}
.dl-card{padding:20px;clip-path:var(--chamfer)}
.dl-btn{display:flex;align-items:center;justify-content:center;gap:10px;width:100%;box-sizing:border-box;min-height:52px;padding:12px 18px;font-family:var(--head);font-size:17px;font-weight:700;letter-spacing:.1em;text-transform:uppercase;text-decoration:none;color:var(--void);background:var(--cyan);clip-path:var(--chamfer);border:0;cursor:pointer}
.dl-btn.alt{background:transparent;color:var(--ice);border:1px solid var(--border-strong)}
.dl-btn:hover{filter:brightness(1.08)}
.dl-btn:focus-visible{outline:2px solid var(--cyan);outline-offset:3px}
.dl-meta{color:var(--dim);font-size:13px;margin:10px 0 0;text-align:center}
.dl-sec{margin-top:44px}
.dl-h2{font-family:var(--head);font-size:22px;letter-spacing:.1em;text-transform:uppercase;color:var(--text);margin:0 0 16px}
.dl-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:14px}
.dl-feat{padding:16px;clip-path:var(--chamfer)}
.dl-feat h3{font-family:var(--head);font-size:17px;letter-spacing:.06em;text-transform:uppercase;margin:10px 0 4px;color:var(--text)}
.dl-feat p{margin:0;color:var(--dim);font-size:15px}
.dl-ico{display:inline-grid;place-items:center;width:38px;height:38px;color:var(--cyan);border:1px solid var(--line);background:rgba(34,211,238,.06);clip-path:var(--chamfer)}
table.dl-tbl{width:100%;border-collapse:collapse;font-size:15px}
.dl-tbl th,.dl-tbl td{text-align:left;padding:10px 12px;border-bottom:1px solid var(--line);vertical-align:top}
.dl-tbl th{color:var(--dim);font-weight:600;width:38%}
.dl-steps{margin:0;padding:0;list-style:none;counter-reset:s}
.dl-steps li{counter-increment:s;display:flex;gap:12px;padding:10px 0;border-bottom:1px solid var(--line);color:var(--body)}
.dl-steps li::before{content:counter(s);flex:none;width:28px;height:28px;display:grid;place-items:center;font-family:var(--mono);color:var(--cyan);border:1px solid var(--line);clip-path:var(--chamfer)}
.dl-note{color:var(--dim);font-size:14px;margin-top:12px}
.dl-logo{display:block;width:96px;height:96px;margin:0 0 16px;border-radius:50%;box-shadow:0 0 28px rgba(34,211,238,.25)}
.dl-shots{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:14px}
.dl-shot{margin:0;padding:10px;clip-path:var(--chamfer);background:var(--glass);border:1px solid var(--border)}
.dl-shot img{display:block;width:100%;height:auto;border-radius:6px}
.dl-shot figcaption{margin-top:8px;color:var(--dim);font-size:14px;text-align:center}
.dl-links{display:flex;flex-wrap:wrap;gap:16px;margin-top:28px;font-size:15px}
@media (max-width:760px){.dl-hero{grid-template-columns:1fr}.dl-tbl th{width:44%}}
@media (prefers-reduced-motion:reduce){.dl-btn{transition:none}}
`;

export default function Download() {
  const appUrl = SITE_URL ? `${SITE_URL}/` : "/";
  return (
    <main className="dl">
      <style dangerouslySetInnerHTML={{ __html: css }} />

      <section className="dl-hero">
        <div>
          <img className="dl-logo" src="/icon-512.png" width="96" height="96" alt="Ultron logo" />
          <h1 className="dl-title">Ultron</h1>
          <p className="dl-sub">A voice and chat assistant with a floating orb, your memories, your Google account and a studio for short videos. Free to download for Android, and it also works in your browser.</p>
        </div>
        <div className="dl-card ul-glass">
          <a className="dl-btn" href={APK_URL} download>
            <Icon name="download" size={20} /> Download Android app
          </a>
          <p className="dl-meta">Version {APP_VERSION} · Android 8.0+ · {APP_SIZE_NOTE}</p>
          <div style={{ height: 12 }} />
          <a className="dl-btn alt" href={appUrl}>
            <Icon name="globe" size={20} /> Open web app
          </a>
          <p className="dl-meta">No install needed for the web app. Add it to your home screen from your browser menu.</p>
        </div>
      </section>

      {SCREENSHOTS.length > 0 && (
        <section className="dl-sec" aria-labelledby="shots">
          <h2 id="shots" className="dl-h2">Screenshots</h2>
          <div className="dl-shots">
            {SCREENSHOTS.map((s) => (
              <figure key={s.src} className="dl-shot">
                <img src={s.src} alt={`Ultron ${s.caption} screen`} loading="lazy" />
                <figcaption>{s.caption}</figcaption>
              </figure>
            ))}
          </div>
        </section>
      )}

      <section className="dl-sec" aria-labelledby="features">
        <h2 id="features" className="dl-h2">Features</h2>
        <div className="dl-grid">
          {FEATURES.map((f) => (
            <article key={f.title} className="dl-feat ul-glass">
              <span className="dl-ico"><Icon name={f.icon} size={20} /></span>
              <h3>{f.title}</h3>
              <p>{f.text}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="dl-sec" aria-labelledby="specs">
        <h2 id="specs" className="dl-h2">Specifications</h2>
        <div className="dl-card ul-glass">
          <table className="dl-tbl">
            <tbody>
              {SPECS.map(([k, v]) => (
                <tr key={k}><th scope="row">{k}</th><td>{v}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="dl-sec" aria-labelledby="perms">
        <h2 id="perms" className="dl-h2">Permissions, in plain words</h2>
        <div className="dl-card ul-glass">
          <table className="dl-tbl">
            <tbody>
              {PERMISSIONS.map(([k, v]) => (
                <tr key={k}><th scope="row">{k}</th><td>{v}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="dl-note">Ultron asks for each optional permission only when the feature needs it. You can decline any of them.</p>
      </section>

      <section className="dl-sec" aria-labelledby="install">
        <h2 id="install" className="dl-h2">How to install</h2>
        <div className="dl-card ul-glass">
          <ol className="dl-steps">
            {STEPS.map((s) => <li key={s}>{s}</li>)}
          </ol>
        </div>
      </section>

      <nav className="dl-links" aria-label="More information">
        <a href="/privacy">Privacy policy</a>
        <a href="/">Back to Ultron</a>
      </nav>
    </main>
  );
}
