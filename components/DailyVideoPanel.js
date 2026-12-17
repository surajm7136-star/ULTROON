"use client";
// Studio panel for the daily Short: last run, the next scheduled run, and an optional topic for the next one.
import {useEffect,useState} from "react";
import {usePanelOpen,PanelToggle} from "./Panel";
import {Icon} from "./Icon";

const css=`
.dv-head{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
.dv-title{font-family:var(--head);font-size:18px;letter-spacing:.08em;text-transform:uppercase;color:var(--text);flex:1 1 160px}
.dv-pill{display:inline-flex;align-items:center;gap:7px;font-family:var(--mono);font-size:11px;letter-spacing:.08em;text-transform:uppercase;padding:5px 10px;border:1px solid var(--line);clip-path:var(--chamfer);color:var(--dim)}
.dv-pill i{width:7px;height:7px;border-radius:50%;background:var(--dim)}
.dv-pill.ok{color:var(--ok);border-color:rgba(74,222,128,.45)}.dv-pill.ok i{background:var(--ok)}
.dv-pill.bad{color:var(--danger);border-color:rgba(255,107,107,.45)}.dv-pill.bad i{background:var(--danger)}
.dv-pill.run{color:var(--amber);border-color:rgba(245,158,11,.45)}.dv-pill.run i{background:var(--amber)}
.dv-grid{display:grid;gap:10px;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));margin-top:16px}
.dv-tile{padding:12px;border:1px solid var(--line);background:rgba(34,211,238,.03);clip-path:var(--chamfer);min-width:0}
.dv-k{font-family:var(--mono);font-size:10px;letter-spacing:.1em;text-transform:uppercase;color:var(--dim)}
.dv-v{margin-top:6px;color:var(--ice);font-size:14px;overflow-wrap:anywhere}
.dv-lede{margin:14px 0 0;color:var(--body);font-size:13px}
.dv-label{display:block;font-family:var(--mono);font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:var(--dim);margin:16px 0 6px}
.dv-input{width:100%;box-sizing:border-box;min-height:64px;resize:vertical;padding:10px 12px;font:inherit;font-size:14px;color:var(--text);background:rgba(0,0,0,.35);border:1px solid var(--line);clip-path:var(--chamfer)}
.dv-row{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:12px}
.dv-btn{display:inline-flex;align-items:center;gap:7px;font-family:var(--head);font-size:13px;letter-spacing:.08em;text-transform:uppercase;padding:9px 14px;color:var(--ice);background:transparent;border:1px solid var(--border-strong);cursor:pointer;clip-path:var(--chamfer)}
.dv-btn:hover:not(:disabled){border-color:var(--cyan);color:var(--cyan)}
.dv-btn:disabled{opacity:.45;cursor:default}
.dv-btn.primary{color:var(--void);background:var(--cyan);border-color:var(--cyan)}
.dv-note{margin-top:12px;padding:10px 12px;font-size:13px;border:1px solid var(--line);clip-path:var(--chamfer)}
.dv-note.err{color:var(--danger);border-color:rgba(255,107,107,.45)}
.dv-note.ok{color:var(--ok);border-color:rgba(74,222,128,.45)}
.dv a{color:var(--cyan)}
`;

function ago(iso){
  if(!iso)return "Never";
  const s=Math.max(0,(Date.now()-new Date(iso).getTime())/1000);
  if(s<90)return "Just now";
  if(s<3600)return Math.round(s/60)+" min ago";
  if(s<86400)return Math.round(s/3600)+" h ago";
  return Math.round(s/86400)+" days ago";
}

export default function DailyVideoPanel(){
  const [open,toggle]=usePanelOpen("studio-daily");
  const [state,setState]=useState({loading:true,owner:false,signedIn:false,status:"",title:"",videoUrl:"",error:"",reportedAt:""});
  const [topic,setTopic]=useState("");
  const [busy,setBusy]=useState(false);
  const [note,setNote]=useState(null);

  async function load(){
    try{
      const r=await fetch("/api/video/daily",{credentials:"same-origin"});
      const d=await r.json().catch(()=>({}));
      if(r.status===401){setState(s=>({...s,loading:false,signedIn:false}));return;}
      setState(s=>({...s,loading:false,signedIn:true,owner:!!d.owner,status:d.status||"",title:d.title||"",videoUrl:d.videoUrl||"",error:d.error||"",reportedAt:d.reportedAt||""}));
    }catch(e){
      setState(s=>({...s,loading:false}));
    }
  }
  useEffect(()=>{load();},[]);

  async function start(){
    setBusy(true);setNote(null);
    try{
      const r=await fetch("/api/video/daily",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({topic:topic.trim()})});
      const d=await r.json().catch(()=>({}));
      if(!r.ok){setNote({tone:"err",text:d.error||"Could not start the Short."});return;}
      setNote({tone:"ok",text:`Started a Short about ${d.topic}. It takes a few minutes and uploads to your channel as a Short.`});
      setTopic("");
    }catch(e){
      setNote({tone:"err",text:"Could not reach Ultron. Try again."});
    }finally{setBusy(false);}
  }

  if(state.loading||!state.signedIn||!state.owner)return null;

  const pill=state.status==="uploaded"?{cls:"ok",text:"Last run uploaded"}
    :state.status==="failed"?{cls:"bad",text:"Last run failed"}
    :state.status?{cls:"run",text:state.status}:{cls:"",text:"No runs yet"};

  return (
    <section className="glass dv" style={{marginTop:18,padding:18}}>
      <style>{css}</style>
      <div className="dv-head">
        <Icon name="film" size={18}/>
        <div className="dv-title">Daily Short</div>
        <span className={`dv-pill ${pill.cls}`}><i/>{pill.text}</span>
        <button className="dv-btn" onClick={load}><Icon name="refresh" size={14}/>Refresh</button>
        <PanelToggle open={open} onToggle={toggle} name="daily short"/>
      </div>
      {open&&(
        <>
          <div className="dv-grid">
            <div className="dv-tile"><div className="dv-k">Next run</div><div className="dv-v">Every day, 10:00 IST</div></div>
            <div className="dv-tile"><div className="dv-k">Last run</div><div className="dv-v">{ago(state.reportedAt)}</div></div>
            <div className="dv-tile"><div className="dv-k">Last title</div><div className="dv-v">{state.title||"None yet"}</div></div>
            <div className="dv-tile"><div className="dv-k">Video</div><div className="dv-v">{state.videoUrl?<a href={state.videoUrl} target="_blank" rel="noreferrer">Open on YouTube</a>:"None yet"}</div></div>
          </div>
          {state.error&&<div className="dv-note err">Last error: {state.error}</div>}
          <p className="dv-lede">Shorts are vertical (9:16) and uploaded to your channel with the #Shorts tag.</p>
          <label className="dv-label" htmlFor="dv-topic">Next Short (optional)</label>
          <textarea id="dv-topic" className="dv-input" value={topic} maxLength={200}
            onChange={e=>setTopic(e.target.value)}
            placeholder="Leave empty to use the saved topic, or describe the next Short"/>
          <div className="dv-row">
            <button className="dv-btn primary" onClick={start} disabled={busy}>
              <Icon name="play" size={14}/>{busy?"Starting…":"Make the Short now"}
            </button>
          </div>
          {note&&<div className={`dv-note ${note.tone}`}>{note.text}</div>}
        </>
      )}
    </section>
  );
}
