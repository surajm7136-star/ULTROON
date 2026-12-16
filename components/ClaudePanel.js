"use client";
// Studio panel that connects the signed-in user's Claude to their own Studio.
// The Claude logo loads from /claude-logo.jpg when that file exists; otherwise a "C" badge is shown.
import {useEffect,useState} from "react";
import {usePanelOpen,PanelToggle} from "./Panel";
import {Icon} from "./Icon";

const css=`
.cp{position:relative;overflow:hidden}
.cp-head{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
.cp-brand{flex:none;width:44px;height:44px;display:grid;place-items:center;border:1px solid var(--border-strong);clip-path:var(--chamfer);background:linear-gradient(135deg,rgba(245,158,11,.22),rgba(34,211,238,.10));overflow:hidden}
.cp-brand img{width:34px;height:34px;object-fit:contain;display:block;image-rendering:pixelated}
.cp-mono{font-family:var(--head);font-size:22px;font-weight:700;color:var(--amber);letter-spacing:.04em}
.cp-titles{min-width:0;flex:1 1 160px}
.cp-title{font-family:var(--head);font-size:18px;letter-spacing:.08em;text-transform:uppercase;color:var(--text)}
.cp-sub{color:var(--dim);font-size:13px}
.cp-pill{display:inline-flex;align-items:center;gap:7px;font-family:var(--mono);font-size:11px;letter-spacing:.08em;text-transform:uppercase;padding:5px 10px;border:1px solid var(--line);clip-path:var(--chamfer)}
.cp-pill i{width:7px;height:7px;border-radius:50%;background:var(--dim)}
.cp-pill.on{color:var(--ok);border-color:rgba(74,222,128,.45)}
.cp-pill.on i{background:var(--ok);box-shadow:0 0 8px var(--ok);animation:cpPulse 2.2s ease-in-out infinite}
.cp-body{margin-top:16px;display:grid;gap:16px;animation:cpIn .35s ease both}
.cp-lede{margin:0;color:var(--body);font-size:14px}
.cp-caps{list-style:none;margin:0;padding:0;display:grid;gap:8px}
.cp-caps li{display:flex;gap:10px;align-items:center;color:var(--body);font-size:14px;padding:8px 10px;border:1px solid var(--line);background:rgba(34,211,238,.03);clip-path:var(--chamfer)}
.cp-caps .ico{color:var(--cyan);display:inline-flex}
.cp-steps{list-style:none;margin:0;padding:0;display:grid;gap:8px;counter-reset:cps}
.cp-steps li{counter-increment:cps;display:flex;gap:12px;align-items:flex-start;color:var(--body);font-size:14px}
.cp-steps li::before{content:counter(cps);flex:none;width:26px;height:26px;display:grid;place-items:center;font-family:var(--mono);font-size:12px;color:var(--cyan);border:1px solid var(--line);clip-path:var(--chamfer)}
.cp-label{font-family:var(--mono);font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:var(--dim);margin-bottom:6px;display:flex;align-items:center;gap:8px}
.cp-code{display:flex;gap:8px;align-items:stretch}
.cp-code code{flex:1;min-width:0;display:block;padding:10px 12px;font-family:var(--mono);font-size:12px;color:var(--ice);background:rgba(0,0,0,.35);border:1px solid var(--line);word-break:break-all;clip-path:var(--chamfer)}
.cp-btn{display:inline-flex;align-items:center;gap:7px;font-family:var(--head);font-size:13px;letter-spacing:.08em;text-transform:uppercase;padding:9px 14px;color:var(--ice);background:transparent;border:1px solid var(--border-strong);cursor:pointer;clip-path:var(--chamfer);transition:border-color .2s,color .2s,background .2s;white-space:nowrap}
.cp-btn:hover:not(:disabled){border-color:var(--cyan);color:var(--cyan)}
.cp-btn:disabled{opacity:.45;cursor:default}
.cp-btn.primary{color:var(--void);background:var(--cyan);border-color:var(--cyan)}
.cp-btn.primary:hover:not(:disabled){color:var(--void);box-shadow:0 0 20px rgba(34,211,238,.45);filter:brightness(1.05)}
.cp-btn.danger{color:var(--danger);border-color:rgba(255,107,107,.45)}
.cp-btn.danger:hover:not(:disabled){color:var(--danger);border-color:var(--danger);background:rgba(255,107,107,.08)}
.cp-btn.ok{color:var(--ok);border-color:rgba(74,222,128,.5)}
.cp-row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.cp-warn{display:flex;gap:10px;align-items:flex-start;padding:10px 12px;font-size:13px;color:var(--warning);border:1px solid rgba(245,158,11,.45);background:rgba(245,158,11,.07);clip-path:var(--chamfer)}
.cp-err{display:flex;gap:10px;align-items:flex-start;padding:10px 12px;font-size:13px;color:var(--danger);border:1px solid rgba(255,107,107,.45);background:rgba(255,107,107,.07);clip-path:var(--chamfer)}
.cp details{border:1px solid var(--line);clip-path:var(--chamfer);background:rgba(255,255,255,.015)}
.cp summary{cursor:pointer;list-style:none;display:flex;align-items:center;gap:10px;padding:10px 12px;font-family:var(--head);font-size:14px;letter-spacing:.06em;text-transform:uppercase;color:var(--ice)}
.cp summary::-webkit-details-marker{display:none}
.cp summary .chev{margin-left:auto;transition:transform .25s;color:var(--dim)}
.cp details[open] summary .chev{transform:rotate(180deg)}
.cp details>div{padding:0 12px 12px;display:grid;gap:10px}
.cp-foot{font-size:12px;color:var(--dim);margin:0;display:flex;gap:8px;align-items:flex-start}
.cp-skel{height:14px;background:linear-gradient(90deg,rgba(34,211,238,.05),rgba(34,211,238,.14),rgba(34,211,238,.05));background-size:200% 100%;animation:cpShim 1.4s linear infinite;clip-path:var(--chamfer)}
.cp:focus-within{outline:none}
.cp button:focus-visible,.cp summary:focus-visible{outline:2px solid var(--amber);outline-offset:3px}
@keyframes cpPulse{0%,100%{opacity:1}50%{opacity:.35}}
@keyframes cpIn{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
@keyframes cpShim{to{background-position:-200% 0}}
@media (prefers-reduced-motion:reduce){.cp *{animation:none!important;transition:none!important}}
`;

function CopyButton({text,label,name,copied,onCopy,primary}){
  const done=copied===name;
  return (
    <button type="button" className={"cp-btn"+(done?" ok":"")+(primary?" primary":"")} onClick={()=>onCopy(text,name)} aria-live="polite">
      <Icon name={done?"check":"copy"} size={14}/>{done?"Copied":label}
    </button>
  );
}

export default function ClaudePanel(){
  const [open,toggle]=usePanelOpen("studio-claude");
  const [state,setState]=useState(null);       // {signedIn, connected}
  const [key,setKey]=useState("");             // shown once, right after it is made
  const [url,setUrl]=useState("");
  const [busy,setBusy]=useState(false);
  const [err,setErr]=useState("");
  const [copied,setCopied]=useState("");
  const [confirming,setConfirming]=useState(false);
  const [logoOk,setLogoOk]=useState(true);

  useEffect(()=>{
    fetch("/api/mcp/token",{cache:"no-store"}).then(r=>r.json()).then(setState).catch(()=>setState({signedIn:false}));
  },[]);

  // Clears the "Copied" state after a moment.
  useEffect(()=>{if(!copied)return;const t=setTimeout(()=>setCopied(""),1600);return()=>clearTimeout(t)},[copied]);

  if(!state||!state.signedIn)return null;
  const connected=!!state.connected;

  async function createKey(){
    setBusy(true);setErr("");setConfirming(false);
    try{
      const r=await fetch("/api/mcp/token",{method:"POST"});
      const j=await r.json();
      if(!r.ok)throw new Error(j.error||"Could not make a key.");
      setKey(j.key);setUrl(j.url);
      setState({signedIn:true,connected:true});
    }catch(e){setErr(e.message)}
    finally{setBusy(false)}
  }

  async function disconnect(){
    setBusy(true);setErr("");setConfirming(false);
    try{
      const r=await fetch("/api/mcp/token",{method:"DELETE"});
      if(!r.ok)throw new Error("Could not disconnect. Try again.");
      setKey("");setUrl("");
      setState({signedIn:true,connected:false});
    }catch(e){setErr(e.message)}
    finally{setBusy(false)}
  }

  async function copy(text,name){
    try{
      await navigator.clipboard.writeText(text);
      setCopied(name);
    }catch{setErr("Could not copy. Select the text and copy it by hand.")}
  }

  const command=key&&url?`claude mcp add --transport http ultron-studio ${url} --header "Authorization: Bearer ${key}"`:"";

  return (
    <section className="glass cp" style={{marginTop:18}} aria-labelledby="cp-title">
      <style dangerouslySetInnerHTML={{__html:css}}/>
      <div className="cp-head">
        <div className="cp-brand" aria-hidden="true">
          {logoOk
            ? <img src="/claude-logo.jpg" alt="" onError={()=>setLogoOk(false)}/>
            : <span className="cp-mono">C</span>}
        </div>
        <div className="cp-titles">
          <div className="cp-title" id="cp-title">Claude</div>
          <div className="cp-sub">Connect Claude to your ULTRON Studio</div>
        </div>
        <span className={"cp-pill "+(connected?"on":"")} role="status"><i/>{connected?"Connected":"Not connected"}</span>
        <PanelToggle open={open} onToggle={toggle} name="claude"/>
      </div>

      <div hidden={!open}>
        {state.connected===undefined&&<div className="cp-skel" style={{marginTop:16}}/>}
        <div className="cp-body">
          {!connected&&!key&&(
            <>
              <p className="cp-lede">Let Claude work with your Studio. Once connected, you can ask Claude to:</p>
              <ul className="cp-caps">
                <li><span className="ico"><Icon name="film" size={16}/></span>List your characters and backgrounds</li>
                <li><span className="ico"><Icon name="grid" size={16}/></span>Check your recent videos and their status</li>
                <li><span className="ico"><Icon name="sparkles" size={16}/></span>Render a Short with up to three characters</li>
              </ul>
              <ol className="cp-steps">
                <li>Create a key below. It is shown once.</li>
                <li>Add it to Claude as a connector or with Claude Code.</li>
                <li>Ask Claude to render a Short in your Studio.</li>
              </ol>
              <div className="cp-row">
                <button type="button" className="cp-btn primary" onClick={createKey} disabled={busy}>
                  <Icon name="key" size={14}/>{busy?"Creating…":"Create a key"}
                </button>
              </div>
            </>
          )}

          {connected&&!key&&(
            <>
              <p className="cp-lede">Claude is connected to your Studio. Claude can list your files and videos, and render Shorts when you ask.</p>
              <ul className="cp-caps">
                <li><span className="ico"><Icon name="check" size={16}/></span>Connected with one active key</li>
                <li><span className="ico"><Icon name="shield" size={16}/></span>Only your own Studio is reachable</li>
              </ul>
              <div className="cp-row">
                <button type="button" className="cp-btn" onClick={createKey} disabled={busy}>
                  <Icon name="refresh" size={14}/>{busy?"Working…":"Make a new key"}
                </button>
                {!confirming
                  ? <button type="button" className="cp-btn danger" onClick={()=>setConfirming(true)} disabled={busy}>
                      <Icon name="power" size={14}/>Disconnect
                    </button>
                  : <>
                      <button type="button" className="cp-btn danger" onClick={disconnect} disabled={busy}>
                        <Icon name="trash" size={14}/>Confirm disconnect
                      </button>
                      <button type="button" className="cp-btn" onClick={()=>setConfirming(false)}>Cancel</button>
                    </>}
              </div>
            </>
          )}

          {key&&(
            <>
              <div className="cp-warn" role="note"><Icon name="info" size={16}/><span>This key is shown only now. Copy it before you leave this page. Making a new key replaces it.</span></div>
              <div>
                <div className="cp-label">Your key</div>
                <div className="cp-code"><code>{key}</code><CopyButton text={key} label="Copy" name="key" copied={copied} onCopy={copy}/></div>
              </div>
              <div>
                <div className="cp-label">Server address</div>
                <div className="cp-code"><code>{url}</code><CopyButton text={url} label="Copy" name="url" copied={copied} onCopy={copy}/></div>
              </div>
              <details>
                <summary>Claude Code <Icon name="chevron-down" size={14} className="chev"/></summary>
                <div>
                  <div className="cp-label">Run this in a terminal</div>
                  <div className="cp-code"><code>{command}</code><CopyButton text={command} label="Copy" name="cmd" copied={copied} onCopy={copy} primary/></div>
                </div>
              </details>
              <details>
                <summary>Claude apps <Icon name="chevron-down" size={14} className="chev"/></summary>
                <div>
                  <p className="cp-lede" style={{margin:0}}>In the app's settings, add a custom connector. Paste the server address, then enter <b>Bearer</b> followed by your key if it asks for a header. If the app only offers sign-in with an account, it cannot connect yet.</p>
                </div>
              </details>
              <div className="cp-row">
                <button type="button" className="cp-btn" onClick={()=>{setKey("");setUrl("")}}><Icon name="check" size={14}/>Done</button>
              </div>
            </>
          )}

          {err&&<div className="cp-err" role="alert"><Icon name="x" size={16}/><span>{err}</span></div>}

          <p className="cp-foot"><Icon name="shield" size={14}/>Only a hash of your key is stored. Disconnecting revokes every key.</p>
        </div>
      </div>
    </section>
  );
}
