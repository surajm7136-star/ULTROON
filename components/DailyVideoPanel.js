"use client";
// Studio panel for a YouTube Short. Each user connects their own video-generator key and their own YouTube channel.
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
.dv-input,.dv-select{width:100%;box-sizing:border-box;padding:10px 12px;font:inherit;font-size:14px;color:var(--text);background:rgba(0,0,0,.35);border:1px solid var(--line);clip-path:var(--chamfer)}
.dv-input.area{min-height:64px;resize:vertical}
.dv-row{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:12px}
.dv-btn{display:inline-flex;align-items:center;gap:7px;font-family:var(--head);font-size:13px;letter-spacing:.08em;text-transform:uppercase;padding:9px 14px;color:var(--ice);background:transparent;border:1px solid var(--border-strong);cursor:pointer;clip-path:var(--chamfer)}
.dv-btn:hover:not(:disabled){border-color:var(--cyan);color:var(--cyan)}
.dv-btn:disabled{opacity:.45;cursor:default}
.dv-btn.primary{color:var(--void);background:var(--cyan);border-color:var(--cyan)}
.dv-btn.danger{color:var(--danger);border-color:rgba(255,107,107,.45)}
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
  const [signedIn,setSignedIn]=useState(null);
  const [providers,setProviders]=useState([]);
  const [saved,setSaved]=useState(null);
  const [run,setRun]=useState({status:"",title:"",videoUrl:"",error:"",reportedAt:"",providerLabel:""});
  const [provider,setProvider]=useState("happyhorse");
  const [keyText,setKeyText]=useState("");
  const [topic,setTopic]=useState("");
  const [busy,setBusy]=useState(false);
  const [note,setNote]=useState(null);

  async function load(){
    try{
      const [k,d]=await Promise.all([
        fetch("/api/video/keys",{credentials:"same-origin"}),
        fetch("/api/video/daily",{credentials:"same-origin"}),
      ]);
      if(k.status===401){setSignedIn(false);return;}
      const kd=await k.json().catch(()=>({}));
      const dd=await d.json().catch(()=>({}));
      setSignedIn(true);
      setProviders(kd.providers||[]);
      setSaved(kd.saved||null);
      if(kd.saved)setProvider(kd.saved.provider);
      setRun({status:dd.status||"",title:dd.title||"",videoUrl:dd.videoUrl||"",error:dd.error||"",reportedAt:dd.reportedAt||"",providerLabel:dd.providerLabel||""});
    }catch(e){
      setSignedIn(true);
    }
  }
  useEffect(()=>{load();},[]);

  async function saveKey(){
    setBusy(true);setNote(null);
    try{
      const r=await fetch("/api/video/keys",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({provider,key:keyText.trim()})});
      const d=await r.json().catch(()=>({}));
      if(!r.ok){setNote({tone:"err",text:d.error||"Could not save the key."});return;}
      setKeyText("");
      setNote({tone:"ok",text:"Key saved. It is stored encrypted and never shown again."});
      await load();
    }finally{setBusy(false);}
  }

  async function removeKey(){
    if(!confirm("Remove your video key? You will need to add it again to make Shorts."))return;
    setBusy(true);setNote(null);
    try{
      await fetch("/api/video/keys",{method:"DELETE",credentials:"same-origin"});
      setNote({tone:"ok",text:"Key removed."});
      await load();
    }finally{setBusy(false);}
  }

  async function start(){
    setBusy(true);setNote(null);
    try{
      const r=await fetch("/api/video/daily",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({topic:topic.trim()})});
      const d=await r.json().catch(()=>({}));
      if(!r.ok){setNote({tone:"err",text:d.error||"Could not start the Short."});return;}
      setNote({tone:"ok",text:`Started a Short about ${d.topic}. It takes a few minutes and uploads to your channel.`});
      setTopic("");
      await load();
    }catch(e){
      setNote({tone:"err",text:"Could not reach Ultron. Try again."});
    }finally{setBusy(false);}
  }

  if(signedIn!==true)return null;

  const pill=run.status==="uploaded"?{cls:"ok",text:"Last Short uploaded"}
    :run.status==="failed"?{cls:"bad",text:"Last Short failed"}
    :run.status==="running"||run.status==="queued"?{cls:"run",text:run.status==="queued"?"Queued":"Making"}
    :{cls:"",text:"No Shorts yet"};

  return (
    <section className="glass dv" style={{marginTop:18,padding:18}}>
      <style>{css}</style>
      <div className="dv-head">
        <Icon name="film" size={18}/>
        <div className="dv-title">YouTube Short</div>
        <span className={`dv-pill ${pill.cls}`}><i/>{pill.text}</span>
        <button className="dv-btn" onClick={load}><Icon name="refresh" size={14}/>Refresh</button>
        <PanelToggle open={open} onToggle={toggle} name="YouTube Short"/>
      </div>
      {open&&(
        <>
          {!saved?(
            <>
              <p className="dv-lede">Connect your own video-generator key to make Shorts. They upload to your own YouTube channel, so connect your Google account in Settings first.</p>
              <label className="dv-label" htmlFor="dv-provider">Video provider</label>
              <select id="dv-provider" className="dv-select" value={provider} onChange={e=>setProvider(e.target.value)}>
                {providers.map(p=><option key={p.id} value={p.id}>{p.label}</option>)}
              </select>
              <label className="dv-label" htmlFor="dv-key">Your API key</label>
              <input id="dv-key" className="dv-input" type="password" autoComplete="off" value={keyText} onChange={e=>setKeyText(e.target.value)} placeholder="Paste your key"/>
              <div className="dv-row">
                <button className="dv-btn primary" onClick={saveKey} disabled={busy||keyText.trim().length<16}>
                  <Icon name="key" size={14}/>{busy?"Saving…":"Save key"}
                </button>
              </div>
            </>
          ):(
            <>
              <div className="dv-grid">
                <div className="dv-tile"><div className="dv-k">Provider</div><div className="dv-v">{saved.provider&&providers.find(p=>p.id===saved.provider)?.label||run.providerLabel||saved.provider}</div></div>
                <div className="dv-tile"><div className="dv-k">Key</div><div className="dv-v">Ending in {saved.hint}</div></div>
                <div className="dv-tile"><div className="dv-k">Last Short</div><div className="dv-v">{ago(run.reportedAt)}</div></div>
                <div className="dv-tile"><div className="dv-k">Last title</div><div className="dv-v">{run.title||"None yet"}</div></div>
                <div className="dv-tile"><div className="dv-k">Video</div><div className="dv-v">{run.videoUrl?<a href={run.videoUrl} target="_blank" rel="noreferrer">Open on YouTube</a>:"None yet"}</div></div>
              </div>
              {run.error&&<div className="dv-note err">Last error: {run.error}</div>}
              <p className="dv-lede">Shorts are vertical (9:16) and tagged #Shorts. You can make one per day.</p>
              <label className="dv-label" htmlFor="dv-topic">Next Short (optional)</label>
              <textarea id="dv-topic" className="dv-input area" value={topic} maxLength={200}
                onChange={e=>setTopic(e.target.value)}
                placeholder="Leave empty to use the default topic, or describe the next Short"/>
              <div className="dv-row">
                <button className="dv-btn primary" onClick={start} disabled={busy}>
                  <Icon name="play" size={14}/>{busy?"Starting…":"Make the Short now"}
                </button>
                <button className="dv-btn danger" onClick={removeKey} disabled={busy}>Remove key</button>
              </div>
            </>
          )}
          {note&&<div className={`dv-note ${note.tone}`}>{note.text}</div>}
        </>
      )}
    </section>
  );
}
