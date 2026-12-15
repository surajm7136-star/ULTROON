"use client";
import {useEffect,useState} from "react";
import {readJson,friendlyError} from "../../../lib/client";
import {usePanelOpen,PanelToggle} from "../../../components/Panel";
import {Icon} from "../../../components/Icon";

// The video library: every Short made in Studio, with its status and a player for finished ones.
const CSS=`
*{box-sizing:border-box}
html,body{margin:0;background:var(--void);color:var(--ink);font-family:var(--body)}
.lib{position:relative;min-height:100vh;overflow-x:hidden;padding:20px 16px 60px;background:radial-gradient(ellipse at 50% -10%,rgba(34,211,238,.12),transparent 60%),var(--void)}
.wrap{position:relative;z-index:1;max-width:980px;margin:0 auto}
.topnav{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px}
.back{display:inline-block;color:var(--ice);font-family:var(--head);font-size:14px;letter-spacing:.1em;text-transform:uppercase;text-decoration:none;border:1px solid var(--line);padding:6px 10px;clip-path:var(--chamfer)}
.back:hover{border-color:var(--cyan);color:var(--cyan)}
.title{font-family:var(--head);font-size:28px;font-weight:700;letter-spacing:.22em;text-transform:uppercase;margin:8px 0 4px;color:var(--cyan);text-shadow:0 0 14px rgba(34,211,238,.45)}
.sub{margin:0 0 18px;color:var(--dim);font-size:14px}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:16px}
.vid{background:linear-gradient(180deg,rgba(13,25,34,.94),rgba(10,19,26,.9));border:1px solid var(--line-2);padding:12px;display:flex;flex-direction:column;gap:8px}
.frame{position:relative;aspect-ratio:9/16;max-height:420px;width:100%;background:#000;border:1px solid var(--line-2);overflow:hidden;display:grid;place-items:center}
.frame iframe{position:absolute;inset:0;width:100%;height:100%;border:0}
.placeholder{font-family:var(--mono);font-size:12px;color:var(--dim);padding:12px;text-align:center}
.vtitle{font-family:var(--head);font-size:17px;font-weight:600;margin:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.story{margin:0;font-size:13px;color:var(--dim);line-height:1.4;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.row{display:flex;justify-content:space-between;align-items:center;gap:8px;font-family:var(--mono);font-size:11px;color:var(--dim)}
.badge{padding:3px 8px;border:1px solid var(--line);text-transform:uppercase;letter-spacing:.08em}
.badge.uploaded{color:var(--ok);border-color:var(--ok)}
.badge.running,.badge.queued{color:var(--amber);border-color:var(--amber)}
.badge.failed{color:var(--danger);border-color:var(--danger)}
.open{color:var(--cyan);font-family:var(--head);font-size:14px;letter-spacing:.08em;text-transform:uppercase;text-decoration:none}
.open:hover{color:var(--amber)}
.err{color:var(--danger);font-size:13px;margin:0}
.empty{padding:26px;color:var(--dim);text-align:center;font-family:var(--mono);font-size:14px;border:1px dashed var(--line)}
`;

const ytId=url=>{const m=String(url||"").match(/(?:youtu\.be\/|[?&]v=)([\w-]{6,})/);return m?m[1]:""};
const LABEL={queued:"Queued",running:"Rendering",uploaded:"Ready",failed:"Failed"};

export default function VideoLibrary(){
  const [videos,setVideos]=useState(null);
  const [err,setErr]=useState("");
  const [open,toggle]=usePanelOpen("studio-videos");

  async function load(){
    try{
      const r=await fetch("/api/studio/videos",{credentials:"same-origin"});
      const j=await readJson(r);
      if(!r.ok)throw new Error(j.error||"Could not load your videos.");
      setErr("");
      setVideos(j.videos||[]);
    }catch(e){
      setErr(friendlyError(e));
      setVideos(v=>v||[]);
    }
  }

  useEffect(()=>{load();},[]);
  // While a render is running, the list refreshes on its own.
  useEffect(()=>{
    const busy=(videos||[]).some(v=>v.status==="queued"||v.status==="running");
    if(!busy)return;
    const t=setInterval(load,15000);
    return()=>clearInterval(t);
  },[videos]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <main className="lib">
      <style>{CSS}</style>
      <div className="wrap">
        <nav className="topnav">
          <a className="back" href="/studio"><Icon name="arrow-left" size={14}/> Studio</a>
          <a className="back" href="/"><Icon name="arrow-left" size={14}/> Ultron chat</a>
        </nav>
        <h1 className="title">Video library</h1>
        <p className="sub">Every Short you made in Studio. Finished videos are on your YouTube channel as private videos.</p>
        {err&&<p className="err">{err}</p>}
        {videos===null&&<div className="empty">Loading…</div>}
        {videos&&videos.length===0&&!err&&<div className="empty">No videos yet. Make a Short in Studio and it will appear here.</div>}
        <div className="panelbar"><span className="sub">Videos</span><PanelToggle open={open} onToggle={toggle} name="videos"/></div>
        <div hidden={!open}>
        {videos&&videos.length>0&&(
          <div className="grid">
            {videos.map(v=>{
              const id=ytId(v.videoUrl);
              return (
                <article key={v.id} className="vid">
                  <div className="frame">
                    {v.status==="uploaded"&&id
                      ? <iframe src={`https://www.youtube.com/embed/${id}`} title={v.title||"Studio video"}
                          allow="accelerometer; autoplay; encrypted-media; picture-in-picture" allowFullScreen/>
                      : <div className="placeholder">{v.status==="failed"?(v.error||"This render failed."):"Preview appears when the video is ready."}</div>}
                  </div>
                  <p className="vtitle">{v.title||(v.status==="failed"?"Failed render":"Untitled Short")}</p>
                  {v.story&&<p className="story">{v.story}</p>}
                  <div className="row">
                    <span className={`badge ${v.status}`}>{LABEL[v.status]||v.status||"Unknown"}</span>
                    <span>{v.cast} on stage · {v.updatedAt?new Date(v.updatedAt).toLocaleDateString("en-IN",{timeZone:"Asia/Kolkata",day:"numeric",month:"short"}):""}</span>
                  </div>
                  {v.videoUrl&&<a className="open" href={v.videoUrl} target="_blank" rel="noreferrer">Open on YouTube <Icon name="external" size={14}/></a>}
                </article>
              );
            })}
          </div>
        )}
        </div>
      </div>
    </main>
  );
}
