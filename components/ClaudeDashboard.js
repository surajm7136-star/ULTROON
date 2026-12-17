"use client";
// Activity dashboard: what Claude has done in your Studio, newest first.
import {useCallback,useEffect,useState} from "react";
import {usePanelOpen,PanelToggle} from "./Panel";
import {Icon} from "./Icon";

const css=`
.cd-stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}
.cd-stat{padding:10px;border:1px solid var(--line);background:rgba(34,211,238,.03);clip-path:var(--chamfer)}
.cd-stat b{display:block;font-family:var(--head);font-size:22px;color:var(--text);letter-spacing:.04em;line-height:1.1}
.cd-stat span{font-family:var(--mono);font-size:10px;letter-spacing:.08em;text-transform:uppercase;color:var(--dim)}
.cd-list{list-style:none;margin:0;padding:0;display:grid;gap:6px}
.cd-item{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:10px;align-items:center;padding:10px 12px;border:1px solid var(--line);clip-path:var(--chamfer);animation:cdIn .3s ease both}
.cd-ico{display:grid;place-items:center;width:30px;height:30px;color:var(--cyan);border:1px solid var(--line);clip-path:var(--chamfer)}
.cd-item.bad .cd-ico{color:var(--danger);border-color:rgba(255,107,107,.45)}
.cd-tool{font-family:var(--head);font-size:14px;letter-spacing:.06em;text-transform:uppercase;color:var(--text)}
.cd-sum{color:var(--dim);font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cd-when{font-family:var(--mono);font-size:11px;color:var(--dim);text-align:right;white-space:nowrap}
.cd-badge{display:inline-block;margin-top:3px;font-family:var(--mono);font-size:10px;letter-spacing:.08em;text-transform:uppercase;padding:2px 6px;border:1px solid var(--line)}
.cd-badge.ok{color:var(--ok);border-color:rgba(74,222,128,.45)}
.cd-badge.bad{color:var(--danger);border-color:rgba(255,107,107,.45)}
.cd-empty{color:var(--dim);font-size:14px;margin:0;padding:14px;border:1px dashed var(--border-strong);clip-path:var(--chamfer);text-align:center}
.cd-top{display:flex;align-items:center;gap:8px;justify-content:space-between;flex-wrap:wrap}
.cd-btn{display:inline-flex;align-items:center;gap:6px;font-family:var(--head);font-size:12px;letter-spacing:.08em;text-transform:uppercase;padding:7px 12px;color:var(--ice);background:transparent;border:1px solid var(--border-strong);cursor:pointer;clip-path:var(--chamfer)}
.cd-btn:hover:not(:disabled){border-color:var(--cyan);color:var(--cyan)}
.cd-btn:disabled{opacity:.45;cursor:default}
.cd-btn:focus-visible{outline:2px solid var(--amber);outline-offset:3px}
@keyframes cdIn{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:none}}
@media (max-width:600px){.cd-stats{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media (prefers-reduced-motion:reduce){.cd *{animation:none!important;transition:none!important}}
`;

const TOOL_NAMES={studio_list:"List files",studio_videos:"List videos",studio_render:"Render Short"};
const TOOL_ICONS={studio_list:"folder",studio_videos:"grid",studio_render:"film"};

function ago(ms){
  if(!ms)return "never";
  const s=Math.max(0,Math.round((Date.now()-ms)/1000));
  if(s<60)return "just now";
  if(s<3600)return `${Math.floor(s/60)} min ago`;
  if(s<86400)return `${Math.floor(s/3600)} h ago`;
  return new Date(ms).toLocaleDateString(undefined,{day:"numeric",month:"short"});
}

export default function ClaudeDashboard(){
  const [open,toggle]=usePanelOpen("studio-claude-activity");
  const [data,setData]=useState(null);
  const [signedIn,setSignedIn]=useState(true);
  const [loading,setLoading]=useState(false);
  const [err,setErr]=useState("");

  const load=useCallback(async()=>{
    setLoading(true);setErr("");
    try{
      const r=await fetch("/api/mcp/activity",{cache:"no-store"});
      const j=await r.json();
      if(r.status===401){setSignedIn(false);return}
      if(!r.ok)throw new Error(j.error||"Could not load Claude activity.");
      setData(j);
    }catch(e){setErr(e.message)}
    finally{setLoading(false)}
  },[]);

  useEffect(()=>{load()},[load]);
  // Refresh every 30 seconds while the panel is open.
  useEffect(()=>{if(!open)return;const t=setInterval(load,30000);return()=>clearInterval(t)},[open,load]);

  if(!signedIn)return null;
  const t=data?.totals;

  return (
    <section className="glass" style={{marginTop:18}} aria-labelledby="cd-title">
      <style dangerouslySetInnerHTML={{__html:css}}/>
      <div className="panelbar"><span className="sub" id="cd-title">Claude activity</span><PanelToggle open={open} onToggle={toggle} name="claude-activity"/></div>
      <div hidden={!open} style={{display:"grid",gap:12,marginTop:12}}>
        <div className="cd-top">
          <span className="sub">{t?`Last activity ${ago(t.lastAt)}`:"Loading…"}</span>
          <button type="button" className="cd-btn" onClick={load} disabled={loading}>
            <Icon name="refresh" size={13}/>{loading?"Refreshing…":"Refresh"}
          </button>
        </div>

        {t&&(
          <div className="cd-stats">
            <div className="cd-stat"><b>{t.calls}</b><span>Recent calls</span></div>
            <div className="cd-stat"><b>{t.today}</b><span>Today</span></div>
            <div className="cd-stat"><b>{t.renders}</b><span>Renders</span></div>
            <div className="cd-stat"><b>{t.failed}</b><span>Failed</span></div>
          </div>
        )}

        {err&&<p role="alert" style={{color:"var(--danger)",margin:0}}>{err}</p>}

        {data&&data.items.length===0&&(
          <p className="cd-empty">No Claude activity yet. Once Claude is connected and calls Studio, each call appears here.</p>
        )}

        {data&&data.items.length>0&&(
          <ul className="cd-list" aria-label="Recent Claude activity">
            {data.items.map(x=>(
              <li key={x.id} className={"cd-item"+(x.ok?"":" bad")}>
                <span className="cd-ico"><Icon name={x.ok?(TOOL_ICONS[x.tool]||"sparkles"):"x"} size={15}/></span>
                <div style={{minWidth:0}}>
                  <div className="cd-tool">{TOOL_NAMES[x.tool]||x.tool||"Unknown"}</div>
                  <div className="cd-sum" title={x.summary}>{x.summary}</div>
                  <span className={"cd-badge "+(x.ok?"ok":"bad")}>{x.ok?"Done":"Failed"}</span>
                </div>
                <span className="cd-when">{ago(x.at)}</span>
              </li>
            ))}
          </ul>
        )}

        <p className="sub" style={{margin:0,display:"flex",gap:6,alignItems:"center"}}>
          <Icon name="shield" size={13}/>Only you can see this. Story text and file contents are not stored here.
        </p>
      </div>
    </section>
  );
}
