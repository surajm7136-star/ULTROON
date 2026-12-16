"use client";
// Interactive download page: animated orb, draggable floating orb, screens, a user guide,
// filterable features and an install checklist. Home and Chat use real screenshots with
// personal details cropped out. Orb and Studio screens are illustrations built from the
// app's design tokens.
import { useRef, useState } from "react";
import { Icon } from "./Icon";

const FEATURES = [
  { icon: "chat", cat: "Voice", title: "Chat and voice", text: "Type or speak to Ultron. Replies can be read aloud in the voice you pick." },
  { icon: "ear", cat: "Voice", title: "Wake word", text: 'Say "Hey Ultron" to give a command, in Chrome or the Android app.' },
  { icon: "orb", cat: "Screen", title: "Floating orb", text: "A small orb stays on top of other apps so Ultron is one tap away. Set its transparency, edge snapping and animations." },
  { icon: "bell", cat: "Screen", title: "Notifications", text: "Ultron can read your notifications aloud once you allow notification access. Turn it off at any time." },
  { icon: "paperclip", cat: "Files", title: "Files and archives", text: "Attach PDFs, images, text files and ZIP or TAR archives. Ultron reads them and answers questions about them." },
  { icon: "link", cat: "Google", title: "Google account", text: "Sign in with Google to see your YouTube channel videos, your calendar and nearby places." },
  { icon: "film", cat: "Studio", title: "Studio", text: "Make short videos from your own characters and backgrounds, then see every video you made in the library." },
  { icon: "layers", cat: "Privacy", title: "Memory", text: "Save what Ultron should always remember, and review or remove any of it at any time." },
  { icon: "folder", cat: "Privacy", title: "Your history", text: "Chat history is kept in your browser. Export it as a file, or clear it in Settings." },
  { icon: "shield", cat: "Privacy", title: "You stay in control", text: "Delete your account from Settings. This removes your memories, Google connection and saved data." },
];
const CATEGORIES = ["All", "Voice", "Screen", "Files", "Google", "Studio", "Privacy"];

const SPECS = [
  ["Product", "ULTRON, voice and chat assistant"],
  ["Version", "1.1"],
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
  "Tap Download and wait for the file to finish.",
  "Open the file from your notifications or Downloads folder.",
  "If Android asks, allow installs from your browser, just this once.",
  "Tap Install, then Open. Sign in with Google to unlock YouTube, calendar and memories.",
];

const SCREENS = [
  { id: "home", label: "Home", real: true, text: "Your status at a glance: mode, voice, memory and link, around the orb." },
  { id: "chat", label: "Chat", real: true, text: "Type or speak. Filter the conversation, then copy, replay or ask again on any reply." },
  { id: "orb", label: "Floating orb", real: false, text: "The floating orb sits over other apps so Ultron is one tap away." },
  { id: "studio", label: "Studio", real: false, text: "Make shorts from your own characters and backgrounds, then find them in the library." },
];

const GUIDE = [
  { id: "signin", icon: "key", title: "Sign in", body: "Open Ultron and sign in with your Google account. Your memories, Google connection and voice choice are saved to your account.", todo: ["Open Settings, then Account", "Tap Sign in and pick your Google account"], note: "Signing in is what lets Ultron keep your memories and use Google features." },
  { id: "talk", icon: "chat", title: "Talk or type", body: "Use the Chat screen to type a message, or tap the mic and speak. Replies can be read aloud.", todo: ["Open Chat", "Type a question, or tap the mic and speak", "Tap the speaker on a reply to hear it read aloud"] },
  { id: "wake", icon: "ear", title: "Turn on the wake word", body: 'Say "Hey Ultron" to give a command without opening the app. It works in Chrome or the Android app.', todo: ["Open Settings, then Voice", "Switch on Wake word", "Allow microphone access when asked"] },
  { id: "orb", icon: "orb", title: "Show the floating orb", body: "In the Android app, the orb stays on top of other apps so Ultron is one tap away.", todo: ["Open Settings, then Floating orb", "Switch it on and allow Display over other apps", "Drag the orb to any edge. It snaps into place"], note: "You can change its transparency, its animations and whether it snaps to edges." },
  { id: "memory", icon: "layers", title: "Save memories", body: "Tell Ultron what it should always remember. Review or remove any memory at any time.", todo: ["Open Memory", "Add something Ultron should always remember", "Remove anything you no longer want saved"] },
  { id: "google", icon: "link", title: "Connect Google", body: "Connect your Google account to see your YouTube videos, your calendar and nearby places.", todo: ["Open Settings, then Account", "Connect your Google account", "Open Home to see your Videos and Upcoming cards"] },
  { id: "studio", icon: "film", title: "Make a Short", body: "Pick a character and a background, write a short story, and Ultron renders it into a video. Every video you make is kept in the library.", todo: ["Open Studio", "Add a character and a background", "Write a short story and start the render", "Find finished videos later in the library"] },
  { id: "data", icon: "shield", title: "Manage your data", body: "Export your chat history as a file, read what is stored, or delete your account.", todo: ["Open Settings, then Data, to export your history", "Open the privacy policy to see what is stored", "Delete your account from Settings if you want everything removed"] },
];

const FAQ = [
  ["The orb does not appear", "Open Settings in the Android app and switch on the floating orb. When Android asks, allow Display over other apps."],
  ["The wake word does not respond", "Check that Wake word is on in Settings, and that microphone access is allowed. In a browser, use Chrome."],
  ["YouTube or calendar is empty", "Connect your Google account in Settings. Then tap Refresh on the Videos card on Home."],
  ["My file will not attach", "Files must not be empty. Save the file to your phone's Downloads folder first, then attach it again."],
];

const SECTIONS = [
  ["screens", "Screens"],
  ["try", "Try the orb"],
  ["guide", "How to use"],
  ["features", "Features"],
  ["specs", "Specs"],
  ["install", "Install"],
];

const css = `
.dl{max-width:980px;margin:0 auto;padding:28px 16px 40px;font-family:var(--body);color:var(--ink);background:var(--void);min-height:100vh;line-height:1.6;box-sizing:border-box;overflow-x:hidden}
.dl a:not(.dl-btn){color:var(--cyan)}
.dl-sec{margin-top:52px;scroll-margin-top:20px}
.dl-h2{font-family:var(--head);font-size:22px;letter-spacing:.1em;text-transform:uppercase;color:var(--text);margin:0 0 6px}
.dl-lede{color:var(--dim);margin:0 0 18px}
.dl-card{padding:20px;clip-path:var(--chamfer)}
.dl-hero{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,360px);gap:28px;align-items:center}
.dl-hero>div{min-width:0}
.dl-title{font-family:var(--head);font-size:clamp(36px,6vw,58px);letter-spacing:.14em;text-transform:uppercase;margin:0;color:var(--info);line-height:1}
.dl-sub{color:var(--dim);font-size:17px;margin:14px 0 22px;max-width:52ch}
.dl-badges{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:22px}
.dl-badge{font-family:var(--mono);font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:var(--ice);border:1px solid var(--line);padding:4px 10px;clip-path:var(--chamfer)}
.dl-btns{display:flex;flex-wrap:wrap;gap:12px}
.dl-btn,.dl-btn:visited{display:inline-flex;align-items:center;justify-content:center;gap:10px;min-height:52px;padding:12px 20px;font-family:var(--head);font-size:17px;font-weight:700;letter-spacing:.1em;text-transform:uppercase;text-decoration:none;color:var(--void);background:var(--cyan);clip-path:var(--chamfer);border:0;cursor:pointer;transition:transform .15s,box-shadow .2s,filter .2s}
.dl-btn:hover{transform:translateY(-2px);box-shadow:0 0 24px rgba(34,211,238,.45);filter:brightness(1.06)}
.dl-btn.alt,.dl-btn.alt:visited{background:transparent;color:var(--ice);border:1px solid var(--border-strong)}
.dl-btn.alt:hover{box-shadow:0 0 18px rgba(125,211,252,.25)}
.dl-btn:focus-visible,.dl-tab:focus-visible,.dl-chip:focus-visible,.dl-step:focus-visible,.dl-gstep:focus-visible,.dl-orbbtn:focus-visible,.dl-drag:focus-visible,.dl-qlink:focus-visible{outline:2px solid var(--amber);outline-offset:3px}
.dl-meta{color:var(--dim);font-size:13px;margin:12px 0 0}
.dl-copied{color:var(--ok);font-size:13px;margin-left:4px}
.dl-logo-orb{width:76px;height:76px;margin:0 0 16px}
.dl-logo-orb .dl-orbbtn{width:76px}
.dl-orbbtn{all:unset;box-sizing:border-box;position:relative;display:block;margin:0 auto;cursor:pointer;width:min(300px,70vw);aspect-ratio:1/1;border-radius:50%;z-index:1}
.dl-orb{position:absolute;inset:0;width:100%;height:100%;display:block;overflow:visible;filter:drop-shadow(0 0 16px rgba(34,211,238,.35));transition:filter .4s}
.dl-orb .dl-spin{transform-box:view-box;transform-origin:200px 200px;animation:dlSpin 40s linear infinite}
.dl-orb .dl-rev{transform-box:view-box;transform-origin:200px 200px;animation:dlSpinRev 26s linear infinite}
.dl-orb .dl-core{transform-box:fill-box;transform-origin:center;animation:dlPulse 3.5s ease-in-out infinite}
.dl-orb.boost{filter:drop-shadow(0 0 22px rgba(245,158,11,.5))}
.dl-orb.boost .dl-spin{animation-duration:8s}
.dl-orb.boost .dl-rev{animation-duration:5s}
.dl-orb.boost .dl-core{animation-duration:1.1s}
.dl-hint{font-family:var(--mono);font-size:12px;color:var(--dim);text-align:center;margin:10px 0 0;letter-spacing:.06em}
.dl-stage{position:relative;display:grid;place-items:center;min-width:0;max-width:100%;overflow:hidden;padding:12px 0}
.dl-stage::before{content:"";position:absolute;left:50%;top:50%;width:120%;aspect-ratio:1/1;transform:translate(-50%,-50%);border-radius:50%;background:radial-gradient(circle,rgba(34,211,238,.18),transparent 60%);animation:dlPulse 5s ease-in-out infinite;pointer-events:none}
@keyframes dlSpin{to{transform:rotate(360deg)}}
@keyframes dlSpinRev{to{transform:rotate(-360deg)}}
@keyframes dlPulse{0%,100%{opacity:.7;transform:scale(1)}50%{opacity:1;transform:scale(1.06)}}
@keyframes dlBob2{0%,100%{translate:0 0}50%{translate:0 -6px}}
@keyframes dlFade{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
.dl-quick{display:flex;flex-wrap:wrap;gap:8px;margin-top:28px}
.dl-qlink{font-family:var(--head);font-size:13px;letter-spacing:.08em;text-transform:uppercase;text-decoration:none;color:var(--ice);border:1px solid var(--line);padding:6px 12px;clip-path:var(--chamfer);transition:border-color .2s,color .2s}
.dl-qlink:hover{border-color:var(--cyan);color:var(--cyan)}
.dl-tabs{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:18px}
.dl-tab{font-family:var(--head);font-size:14px;letter-spacing:.08em;text-transform:uppercase;padding:8px 14px;background:transparent;color:var(--dim);border:1px solid var(--line);cursor:pointer;clip-path:var(--chamfer);transition:color .2s,border-color .2s,background .2s}
.dl-tab:hover{color:var(--text)}
.dl-tab[aria-selected="true"]{color:var(--void);background:var(--cyan);border-color:var(--cyan)}
.dl-shotwrap{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,260px);gap:24px;align-items:start}
.dl-phone{position:relative;width:100%;max-width:260px;aspect-ratio:9/19;margin:0 auto;border:2px solid var(--border-strong);border-radius:30px;background:var(--panel);overflow:hidden;box-shadow:0 18px 50px rgba(0,0,0,.5),0 0 30px rgba(34,211,238,.12);transition:box-shadow .3s}
.dl-phone:hover{box-shadow:0 18px 50px rgba(0,0,0,.5),0 0 40px rgba(34,211,238,.22)}
.dl-phone-in{position:absolute;inset:0;padding:34px 14px 14px;display:flex;flex-direction:column;gap:10px;animation:dlFade .45s ease both}
.dl-real{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:top center;display:block;animation:dlFade .45s ease both}
.dl-sbar{font-family:var(--mono);font-size:11px;color:var(--dim);display:flex;justify-content:space-between}
.dl-h{font-family:var(--head);font-size:18px;letter-spacing:.06em;color:var(--text);margin:4px 0 0}
.dl-mini-card{border:1px solid var(--line);padding:10px;background:rgba(34,211,238,.04);clip-path:var(--chamfer);font-size:12px;color:var(--body)}
.dl-mini-card b{display:block;font-family:var(--head);color:var(--info);letter-spacing:.05em;font-size:12px;text-transform:uppercase}
.dl-bub{max-width:82%;padding:8px 10px;font-size:12px;line-height:1.4;clip-path:var(--chamfer)}
.dl-bub.u{align-self:flex-end;background:rgba(34,211,238,.14);border:1px solid rgba(34,211,238,.35)}
.dl-bub.a{align-self:flex-start;background:rgba(125,211,252,.06);border:1px solid var(--line)}
.dl-tiles{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.dl-tile{aspect-ratio:1;border:1px solid var(--line);background:linear-gradient(160deg,rgba(34,211,238,.18),rgba(5,8,11,.2));display:grid;place-items:end start;padding:6px;font-size:10px;color:var(--ice);font-family:var(--mono);clip-path:var(--chamfer)}
.dl-tile.t2{background:linear-gradient(200deg,rgba(245,158,11,.18),rgba(5,8,11,.2))}
.dl-tile.t3{background:linear-gradient(120deg,rgba(125,211,252,.2),rgba(5,8,11,.2))}
.dl-appbg{position:absolute;inset:0;background:linear-gradient(180deg,#132033,#0b1220 60%,#070b12)}
.dl-appline{position:absolute;left:14px;right:14px;height:9px;border-radius:4px;background:rgba(255,255,255,.07)}
.dl-sheet{position:absolute;left:10px;right:10px;bottom:10px;padding:12px;border:1px solid var(--border-strong);background:rgba(5,8,11,.88);clip-path:var(--chamfer);font-size:12px}
.dl-mini{position:absolute;width:44px;height:44px;cursor:grab;touch-action:none;user-select:none;animation:dlBob2 3.2s ease-in-out infinite}
.dl-mini.dragging{cursor:grabbing;animation:none}
.dl-minisvg{display:block;width:100%;height:100%;overflow:visible;animation:dlPulse 2.8s ease-in-out infinite}
.dl-mini.dragging .dl-minisvg{animation:none}
.dl-shotcopy{color:var(--body);font-size:15px}
.dl-shotcopy h3{font-family:var(--head);text-transform:uppercase;letter-spacing:.08em;font-size:18px;margin:0 0 8px;color:var(--text);display:flex;align-items:center;flex-wrap:wrap;gap:8px}
.dl-tagreal{font-family:var(--mono);font-size:11px;letter-spacing:.06em;color:var(--ice);border:1px solid var(--line);padding:2px 8px;clip-path:var(--chamfer)}
.dl-tagill{font-family:var(--mono);font-size:11px;letter-spacing:.06em;color:var(--dim);border:1px solid var(--line);padding:2px 8px;clip-path:var(--chamfer)}
.dl-wideshot{margin:16px 0 0;padding:10px;background:var(--glass);border:1px solid var(--border);clip-path:var(--chamfer)}
.dl-wideshot img{display:block;width:100%;height:auto;border-radius:6px}
.dl-wideshot figcaption{margin-top:8px;color:var(--dim);font-size:13px}
.dl-drag-zone{position:relative;height:250px;border:1px dashed var(--border-strong);clip-path:var(--chamfer);background:repeating-linear-gradient(0deg,rgba(34,211,238,.04) 0 1px,transparent 1px 26px),repeating-linear-gradient(90deg,rgba(34,211,238,.04) 0 1px,transparent 1px 26px);overflow:hidden;touch-action:none}
.dl-drag-label{position:absolute;top:12px;left:14px;font-family:var(--mono);font-size:12px;color:var(--dim);pointer-events:none}
.dl-filters{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 16px}
.dl-chip{font-family:var(--head);font-size:13px;letter-spacing:.08em;text-transform:uppercase;padding:6px 12px;background:transparent;color:var(--dim);border:1px solid var(--line);cursor:pointer;clip-path:var(--chamfer);transition:color .2s,border-color .2s}
.dl-chip[aria-pressed="true"]{color:var(--cyan);border-color:var(--cyan);background:rgba(34,211,238,.08)}
.dl-chip:disabled{opacity:.4;cursor:default}
.dl-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:14px}
.dl-feat{padding:16px;clip-path:var(--chamfer);background:var(--glass);border:1px solid var(--border);transition:transform .25s,border-color .25s,box-shadow .25s;animation:dlFade .35s ease both}
.dl-feat:hover{transform:translateY(-3px);border-color:var(--cyan);box-shadow:0 10px 30px rgba(34,211,238,.12)}
.dl-feat h3{font-family:var(--head);font-size:17px;letter-spacing:.06em;text-transform:uppercase;margin:10px 0 4px;color:var(--text)}
.dl-feat p{margin:0;color:var(--dim);font-size:15px}
.dl-ico{display:inline-grid;place-items:center;width:38px;height:38px;color:var(--cyan);border:1px solid var(--line);background:rgba(34,211,238,.06);clip-path:var(--chamfer)}
.dl-tag{float:right;font-family:var(--mono);font-size:11px;color:var(--ice);letter-spacing:.06em;text-transform:uppercase}
table.dl-tbl{width:100%;border-collapse:collapse;font-size:15px}
.dl-tbl th,.dl-tbl td{text-align:left;padding:10px 12px;border-bottom:1px solid var(--line);vertical-align:top}
.dl-tbl th{color:var(--dim);font-weight:600;width:38%}
details.dl-details{margin-top:14px}
details.dl-details summary{cursor:pointer;font-family:var(--head);letter-spacing:.08em;text-transform:uppercase;color:var(--ice);padding:8px 0}
details.dl-details summary:focus-visible{outline:2px solid var(--amber)}
.dl-step{all:unset;box-sizing:border-box;display:flex;align-items:flex-start;gap:12px;width:100%;padding:12px 4px;border-bottom:1px solid var(--line);color:var(--body);cursor:pointer}
.dl-step .n{flex:none;width:30px;height:30px;display:grid;place-items:center;font-family:var(--mono);color:var(--cyan);border:1px solid var(--line);clip-path:var(--chamfer);transition:background .2s,color .2s}
.dl-step[aria-pressed="true"] .n{background:var(--cyan);color:var(--void)}
.dl-step[aria-pressed="true"] span.t{text-decoration:line-through;color:var(--dim)}
.dl-progress{height:6px;background:var(--line);margin:0 0 14px;clip-path:var(--chamfer);overflow:hidden}
.dl-progress i{display:block;height:100%;background:linear-gradient(90deg,var(--cyan),var(--ice));transition:width .4s ease}
.dl-guide{display:grid;grid-template-columns:minmax(0,260px) minmax(0,1fr);gap:20px;align-items:start}
.dl-gsteps{margin:0;padding:0;list-style:none;display:grid;gap:6px}
.dl-gstep{all:unset;box-sizing:border-box;display:flex;align-items:center;gap:12px;width:100%;padding:10px 12px;border:1px solid var(--line);clip-path:var(--chamfer);cursor:pointer;color:var(--dim);font-family:var(--head);font-size:15px;letter-spacing:.06em;text-transform:uppercase;transition:color .2s,border-color .2s,background .2s}
.dl-gstep:hover{color:var(--text);border-color:var(--border-strong)}
.dl-gstep[aria-current="step"]{color:var(--void);background:var(--cyan);border-color:var(--cyan)}
.dl-gstep .n{flex:none;width:28px;height:28px;display:grid;place-items:center;font-family:var(--mono);border:1px solid var(--line);clip-path:var(--chamfer)}
.dl-gpanel{padding:24px;clip-path:var(--chamfer);min-height:320px;animation:dlFade .35s ease both}
.dl-gicon{position:relative;width:76px;height:76px;display:grid;place-items:center;color:var(--cyan);margin-bottom:14px}
.dl-gicon::before{content:"";position:absolute;inset:0;border-radius:50%;border:1px dashed var(--cyan);animation:dlSpin 18s linear infinite}
.dl-gicon::after{content:"";position:absolute;inset:8px;border-radius:50%;background:radial-gradient(circle,rgba(34,211,238,.22),transparent 70%);animation:dlPulse 3s ease-in-out infinite}
.dl-gicon svg{position:relative;z-index:1}
.dl-gpanel h3{font-family:var(--head);text-transform:uppercase;letter-spacing:.08em;font-size:20px;margin:0 0 8px;color:var(--text)}
.dl-gpanel p{margin:0 0 12px;color:var(--body)}
.dl-todo{margin:0 0 14px;padding:0;list-style:none;display:grid;gap:8px}
.dl-todo li{display:flex;gap:10px;align-items:flex-start;color:var(--body)}
.dl-todo li::before{content:"";flex:none;width:8px;height:8px;margin-top:9px;background:var(--cyan);clip-path:polygon(50% 0,100% 50%,50% 100%,0 50%)}
.dl-gnav{display:flex;justify-content:space-between;gap:10px;margin-top:18px;flex-wrap:wrap}
.dl-note{color:var(--dim);font-size:14px}
.dl-h3{font-family:var(--head);font-size:17px;letter-spacing:.08em;text-transform:uppercase;color:var(--ice);margin:34px 0 8px}
.dl-faq-a{color:var(--body);margin:6px 0 0 0}
.dl-foot{margin-top:56px;padding-top:22px;border-top:1px solid var(--line);display:grid;gap:12px;color:var(--dim);font-size:14px}
.dl-foot-links{display:flex;flex-wrap:wrap;gap:16px}
@media (max-width:780px){.dl-hero{grid-template-columns:1fr}.dl-shotwrap{grid-template-columns:1fr}.dl-guide{grid-template-columns:1fr}.dl-tbl th{width:44%}}
@media (prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition:none!important}.dl-feat{animation:none}}
`;

// The Ultron orb. Used big in the hero and small as the logo.
function MainOrb({ boost, onClick, uid }) {
  const g = `dlGlow-${uid}`;
  return (
    <button type="button" className="dl-orbbtn" onClick={onClick} aria-label="Ultron orb. Tap to wake it up.">
      <svg viewBox="0 0 400 400" className={"dl-orb" + (boost ? " boost" : "")} aria-hidden="true">
        <defs>
          <radialGradient id={g}>
            <stop offset="0" stopColor="#E6FBFF" stopOpacity=".95" />
            <stop offset=".35" stopColor="#22D3EE" stopOpacity=".55" />
            <stop offset="1" stopColor="#22D3EE" stopOpacity="0" />
          </radialGradient>
        </defs>
        <circle cx="200" cy="200" r="196" fill="none" stroke="#164E63" strokeWidth="1" />
        <g className="dl-spin">
          <circle cx="200" cy="200" r="182" fill="none" stroke="#22D3EE" strokeWidth="1.5" strokeDasharray="2 7" />
          {Array.from({ length: 72 }, (_, i) => (
            <line key={i} x1="200" x2="200" y1="18" y2={i % 6 ? 26 : 32} stroke={i % 6 ? "#22D3EE" : "#F59E0B"} strokeOpacity={i % 6 ? 0.5 : 1} strokeWidth={i % 6 ? 1 : 2} transform={`rotate(${i * 5} 200 200)`} />
          ))}
        </g>
        <g className="dl-rev">
          <circle cx="200" cy="200" r="158" fill="none" stroke="#22D3EE" strokeWidth="6" strokeDasharray="120 40 60 40" opacity=".75" />
        </g>
        <circle cx="200" cy="200" r="138" fill="none" stroke="#22D3EE" strokeWidth="1" strokeDasharray="2 10" opacity=".7" />
        <g className="dl-spin">
          <path d="M200 200 L200 62 A138 138 0 0 1 297.6 102.4 Z" fill="rgba(34,211,238,.16)" />
        </g>
        <circle cx="200" cy="200" r="104" fill="none" stroke="#22D3EE" strokeWidth="1" opacity=".45" />
        <circle cx="200" cy="200" r="92" fill={`url(#${g})`} className="dl-core" />
        <circle cx="200" cy="200" r="40" fill="#E6FBFF" className="dl-core" />
      </svg>
    </button>
  );
}

// Small orb used for the floating-orb demo and the illustrated phone screen.
function MiniOrb() {
  return (
    <svg viewBox="0 0 44 44" className="dl-minisvg" aria-hidden="true">
      <defs>
        <radialGradient id="dlMiniGlow">
          <stop offset="0" stopColor="#E6FBFF" stopOpacity="1" />
          <stop offset=".45" stopColor="#22D3EE" stopOpacity=".85" />
          <stop offset="1" stopColor="#22D3EE" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx="22" cy="22" r="22" fill="url(#dlMiniGlow)" />
      <circle cx="22" cy="22" r="15" fill="none" stroke="#22D3EE" strokeOpacity=".6" strokeDasharray="3 4" />
      <circle cx="22" cy="22" r="8" fill="#E6FBFF" />
    </svg>
  );
}

// Illustrated screens (drawn, not captured). Home and Chat use real screenshots instead.
function IllustratedScreen({ id }) {
  if (id === "chat") {
    return (
      <div className="dl-phone-in">
        <div className="dl-sbar"><span>Chat</span><span>VOICE ON</span></div>
        <div className="dl-bub u">Summarise this document for me.</div>
        <div className="dl-bub a">Here are the three main points, in order of importance. Want the short version?</div>
        <div className="dl-bub u">Yes, keep it short.</div>
        <div className="dl-bub a">Done. Tap the speaker to hear it read aloud.</div>
      </div>
    );
  }
  if (id === "orb") {
    return (
      <div className="dl-phone-in" style={{ padding: 0 }}>
        <div className="dl-appbg" />
        <div className="dl-appline" style={{ top: 44 }} />
        <div className="dl-appline" style={{ top: 66, width: "60%" }} />
        <div className="dl-appline" style={{ top: 88 }} />
        <div className="dl-mini" style={{ top: 120, right: 14 }}><MiniOrb /></div>
        <div className="dl-sheet">
          <div style={{ fontFamily: "var(--head)", color: "var(--info)", letterSpacing: ".06em", textTransform: "uppercase", fontSize: 12 }}>Ask Ultron</div>
          <div style={{ color: "var(--dim)", marginTop: 4 }}>Shown over another app. Tap the orb to speak.</div>
        </div>
      </div>
    );
  }
  return (
    <div className="dl-phone-in">
      <div className="dl-sbar"><span>Studio</span><span>3 VIDEOS</span></div>
      <div className="dl-tiles">
        <div className="dl-tile">Character 1</div>
        <div className="dl-tile t2">Background</div>
        <div className="dl-tile t3">Short · 0:30</div>
        <div className="dl-tile">Library</div>
      </div>
      <div className="dl-mini-card"><b>Render</b>Your short is rendered and saved to the library.</div>
    </div>
  );
}

function FloatingDemo() {
  const boxRef = useRef(null);
  const drag = useRef(null);
  const SIZE = 44;
  const [pos, setPos] = useState({ x: 24, y: 96 });
  const [dragging, setDragging] = useState(false);

  const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);
  const bounds = () => {
    const r = boxRef.current.getBoundingClientRect();
    return { w: r.width, h: r.height, left: r.left, top: r.top };
  };

  function onDown(e) {
    const b = bounds();
    drag.current = { ox: e.clientX - b.left - pos.x, oy: e.clientY - b.top - pos.y };
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
  }
  function onMove(e) {
    if (!drag.current) return;
    const b = bounds();
    setPos({
      x: clamp(e.clientX - b.left - drag.current.ox, 0, b.w - SIZE),
      y: clamp(e.clientY - b.top - drag.current.oy, 0, b.h - SIZE),
    });
  }
  function onUp() {
    if (!drag.current) return;
    drag.current = null;
    setDragging(false);
    const b = bounds();
    // Snap to the nearest side, like the Android orb does after a drag.
    setPos((p) => ({ x: p.x + SIZE / 2 < b.w / 2 ? 10 : b.w - SIZE - 10, y: p.y }));
  }
  function onKey(e) {
    const step = e.shiftKey ? 30 : 10;
    const map = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (!map[e.key]) return;
    e.preventDefault();
    const b = bounds();
    setPos((p) => ({ x: clamp(p.x + map[e.key][0], 0, b.w - SIZE), y: clamp(p.y + map[e.key][1], 0, b.h - SIZE) }));
  }

  return (
    <div ref={boxRef} className="dl-drag-zone" aria-label="Drag the floating orb to any edge">
      <div className="dl-drag-label">DRAG THE ORB · IT SNAPS TO THE NEAREST EDGE</div>
      <div
        className={"dl-mini" + (dragging ? " dragging" : "")}
        role="slider"
        tabIndex={0}
        aria-label="Floating orb demo. Use arrow keys to move it."
        aria-valuetext={pos.x < 100 ? "Left edge" : "Right edge"}
        style={{ left: pos.x, top: pos.y }}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onKeyDown={onKey}
      >
        <MiniOrb />
      </div>
    </div>
  );
}

function ScreensSection() {
  const [screen, setScreen] = useState("home");
  const cur = SCREENS.find((s) => s.id === screen);
  function tabKey(e) {
    const i = SCREENS.findIndex((s) => s.id === screen);
    if (e.key === "ArrowRight") { e.preventDefault(); setScreen(SCREENS[(i + 1) % SCREENS.length].id); }
    if (e.key === "ArrowLeft") { e.preventDefault(); setScreen(SCREENS[(i - 1 + SCREENS.length) % SCREENS.length].id); }
  }
  return (
    <section className="dl-sec" id="screens" aria-labelledby="shots">
      <h2 id="shots" className="dl-h2">See it in action</h2>
      <p className="dl-lede">Pick a screen. Home and Chat are real screenshots of the app, with personal details removed.</p>
      <div className="dl-shotwrap">
        <div>
          <div className="dl-tabs" role="tablist" aria-label="App screens" onKeyDown={tabKey}>
            {SCREENS.map((s) => (
              <button
                key={s.id}
                type="button"
                role="tab"
                id={`tab-${s.id}`}
                aria-selected={screen === s.id}
                aria-controls="screen-panel"
                tabIndex={screen === s.id ? 0 : -1}
                className="dl-tab"
                onClick={() => setScreen(s.id)}
              >
                {s.label}
              </button>
            ))}
          </div>
          <div className="dl-shotcopy">
            <h3>
              {cur.label}
              <span className={cur.real ? "dl-tagreal" : "dl-tagill"}>{cur.real ? "Real screenshot" : "Illustration"}</span>
            </h3>
            <p>{cur.text}</p>
          </div>
          {screen === "chat" && (
            <figure className="dl-wideshot">
              <img src="/download/screenshot-chat.jpg" alt="Ultron chat filter chips: All, General, Channel, Calendar, Device, Memory" loading="lazy" />
              <figcaption>From the app: filter the conversation by topic.</figcaption>
            </figure>
          )}
        </div>
        <div className="dl-phone" style={screen === "home" ? { aspectRatio: "1080 / 1934" } : undefined} role="tabpanel" id="screen-panel" aria-labelledby={`tab-${screen}`} key={screen}>
          {screen === "home" ? (
            <img className="dl-real" src="/download/screenshot-home.jpg" alt="Ultron home screen: status tiles and the orb" loading="lazy" />
          ) : (
            <IllustratedScreen id={screen} />
          )}
        </div>
      </div>
    </section>
  );
}

function GuideSection() {
  const [i, setI] = useState(0);
  const g = GUIDE[i];
  function onListKey(e) {
    if (e.key === "ArrowDown") { e.preventDefault(); setI((x) => Math.min(x + 1, GUIDE.length - 1)); }
    if (e.key === "ArrowUp") { e.preventDefault(); setI((x) => Math.max(x - 1, 0)); }
  }
  return (
    <section className="dl-sec" id="guide" aria-labelledby="guide-h">
      <h2 id="guide-h" className="dl-h2">How to use Ultron</h2>
      <p className="dl-lede">{GUIDE.length} short steps, from sign-in to your first Short. Pick a step, or use Next.</p>
      <div className="dl-progress" aria-hidden="true"><i style={{ width: `${((i + 1) / GUIDE.length) * 100}%` }} /></div>
      <div className="dl-guide">
        <ol className="dl-gsteps" aria-label="Guide steps" onKeyDown={onListKey}>
          {GUIDE.map((s, n) => (
            <li key={s.id}>
              <button type="button" className="dl-gstep" aria-current={n === i ? "step" : undefined} onClick={() => setI(n)}>
                <span className="n">{n + 1}</span>
                <span>{s.title}</span>
              </button>
            </li>
          ))}
        </ol>
        <article className="dl-gpanel ul-glass" key={g.id} aria-live="polite">
          <div className="dl-gicon"><Icon name={g.icon} size={30} /></div>
          <h3>Step {i + 1}: {g.title}</h3>
          <p>{g.body}</p>
          <ul className="dl-todo">
            {g.todo.map((t) => <li key={t}>{t}</li>)}
          </ul>
          {g.note && <p className="dl-note">{g.note}</p>}
          <div className="dl-gnav">
            <button type="button" className="dl-chip" onClick={() => setI((x) => x - 1)} disabled={i === 0}>
              <Icon name="arrow-left" size={14} /> Previous
            </button>
            <button type="button" className="dl-chip" onClick={() => setI((x) => x + 1)} disabled={i === GUIDE.length - 1}>
              Next <Icon name="arrow-right" size={14} />
            </button>
          </div>
        </article>
      </div>
      <h3 className="dl-h3">Common questions</h3>
      {FAQ.map(([q, a]) => (
        <details key={q} className="dl-details">
          <summary>{q}</summary>
          <p className="dl-faq-a">{a}</p>
        </details>
      ))}
    </section>
  );
}

export default function DownloadPage({ apkUrl, version }) {
  const [boost, setBoost] = useState(false);
  const boostTimer = useRef(null);
  const [filter, setFilter] = useState("All");
  const [done, setDone] = useState([]);
  const [copied, setCopied] = useState(false);

  const shown = FEATURES.filter((f) => filter === "All" || f.cat === filter);

  function wake() {
    setBoost(true);
    clearTimeout(boostTimer.current);
    boostTimer.current = setTimeout(() => setBoost(false), 3000);
  }
  function toggleStep(i) {
    setDone((d) => (d.includes(i) ? d.filter((x) => x !== i) : [...d, i]));
  }
  async function copyLink() {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/download`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <main className="dl" id="top">
      <style dangerouslySetInnerHTML={{ __html: css }} />

      <section className="dl-hero">
        <div>
          <div className="dl-logo-orb">
            <MainOrb boost={boost} onClick={wake} uid="logo" />
          </div>
          <h1 className="dl-title">Ultron</h1>
          <p className="dl-sub">A voice and chat assistant with a floating orb, your memories, your Google account and a studio for short videos. Free to download for Android, and it also works in your browser.</p>
          <div className="dl-badges" aria-label="Highlights">
            <span className="dl-badge">Voice</span>
            <span className="dl-badge">Floating orb</span>
            <span className="dl-badge">Google</span>
            <span className="dl-badge">Studio</span>
          </div>
          <div className="dl-btns">
            <a className="dl-btn" href={apkUrl} download>
              <Icon name="download" size={20} /> Download Android app
            </a>
            <a className="dl-btn alt" href="/">
              <Icon name="globe" size={20} /> Open web app
            </a>
          </div>
          <p className="dl-meta">
            Version {version} · Android 8.0+
            <button type="button" className="dl-chip" style={{ marginLeft: 12 }} onClick={copyLink}>
              <Icon name="copy" size={14} /> Copy link
            </button>
            {copied && <span className="dl-copied" role="status">Copied</span>}
          </p>
          <nav className="dl-quick" aria-label="Jump to section">
            {SECTIONS.map(([id, label]) => (
              <a key={id} className="dl-qlink" href={`#${id}`}>{label}</a>
            ))}
          </nav>
        </div>
        <div className="dl-stage">
          <MainOrb boost={boost} onClick={wake} uid="main" />
        </div>
      </section>
      <p className="dl-hint">TAP THE ORB · {boost ? "WAKING UP" : "IDLE"}</p>

      <ScreensSection />

      <section className="dl-sec" id="try" aria-labelledby="try-h">
        <h2 id="try-h" className="dl-h2">Try the floating orb</h2>
        <p className="dl-lede">Drag it anywhere. Let go and it snaps to the nearest edge. On a keyboard, focus it and use the arrow keys.</p>
        <FloatingDemo />
      </section>

      <GuideSection />

      <section className="dl-sec" id="features" aria-labelledby="features-h">
        <h2 id="features-h" className="dl-h2">Features</h2>
        <p className="dl-lede">Filter by what you want to do.</p>
        <div className="dl-filters" role="group" aria-label="Filter features">
          {CATEGORIES.map((c) => (
            <button key={c} type="button" className="dl-chip" aria-pressed={filter === c} onClick={() => setFilter(c)}>{c}</button>
          ))}
        </div>
        <div className="dl-grid">
          {shown.map((f) => (
            <article key={f.title} className="dl-feat">
              <span className="dl-ico"><Icon name={f.icon} size={20} /></span>
              <span className="dl-tag">{f.cat}</span>
              <h3>{f.title}</h3>
              <p>{f.text}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="dl-sec" id="specs" aria-labelledby="specs-h">
        <h2 id="specs-h" className="dl-h2">Specifications</h2>
        <div className="dl-card ul-glass">
          <table className="dl-tbl">
            <tbody>
              {SPECS.map(([k, v]) => (
                <tr key={k}><th scope="row">{k}</th><td>{v}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
        <details className="dl-details">
          <summary>Permissions, in plain words</summary>
          <div className="dl-card ul-glass">
            <table className="dl-tbl">
              <tbody>
                {PERMISSIONS.map(([k, v]) => (
                  <tr key={k}><th scope="row">{k}</th><td>{v}</td></tr>
                ))}
              </tbody>
            </table>
            <p className="dl-meta">Ultron asks for each optional permission only when the feature needs it. You can decline any of them.</p>
          </div>
        </details>
      </section>

      <section className="dl-sec" id="install" aria-labelledby="install-h">
        <h2 id="install-h" className="dl-h2">How to install</h2>
        <p className="dl-lede">Tick the steps off as you go.</p>
        <div className="dl-card ul-glass">
          <div className="dl-progress" aria-hidden="true"><i style={{ width: `${(done.length / STEPS.length) * 100}%` }} /></div>
          <ol style={{ margin: 0, padding: 0, listStyle: "none" }}>
            {STEPS.map((s, i) => (
              <li key={s}>
                <button type="button" className="dl-step" aria-pressed={done.includes(i)} onClick={() => toggleStep(i)}>
                  <span className="n">{done.includes(i) ? <Icon name="check" size={16} /> : i + 1}</span>
                  <span className="t">{s}</span>
                </button>
              </li>
            ))}
          </ol>
          {done.length === STEPS.length && <p className="dl-meta" style={{ color: "var(--ok)" }}>All set. Open Ultron and sign in.</p>}
        </div>
      </section>

      <footer className="dl-foot">
        <div className="dl-foot-links">
          <a href="/privacy">Privacy policy</a>
          <a href="/">Back to Ultron</a>
          <a href="#top">Back to top</a>
        </div>
        <p className="dl-meta" style={{ margin: 0 }}>ULTRON version {version}. Illustrations on this page are drawings, not captures of anyone's device.</p>
      </footer>
    </main>
  );
}
