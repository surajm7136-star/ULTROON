"use client";
// Studio panel that connects the signed-in user's Claude to their own Studio.
import {useEffect,useState} from "react";
import {usePanelOpen,PanelToggle} from "./Panel";

export default function ClaudePanel(){
  const [open,toggle]=usePanelOpen("studio-claude");
  const [state,setState]=useState(null);   // {signedIn, connected}
  const [key,setKey]=useState("");         // shown once, right after it is made
  const [url,setUrl]=useState("");
  const [busy,setBusy]=useState(false);
  const [err,setErr]=useState("");
  const [copied,setCopied]=useState("");

  useEffect(()=>{
    fetch("/api/mcp/token",{cache:"no-store"}).then(r=>r.json()).then(setState).catch(()=>setState({signedIn:false}));
  },[]);

  if(!state||!state.signedIn)return null;

  async function createKey(){
    setBusy(true);setErr("");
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
    setBusy(true);setErr("");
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
      setCopied(name);setTimeout(()=>setCopied(""),1500);
    }catch{setErr("Could not copy. Select the text and copy it by hand.")}
  }

  const command=key&&url?`claude mcp add --transport http ultron-studio ${url} --header "Authorization: Bearer ${key}"`:"";

  return (
    <section className="glass" style={{marginTop:18}}>
      <div className="panelbar"><span className="sub">Connect to Claude</span><PanelToggle open={open} onToggle={toggle} name="claude"/></div>
      <div hidden={!open}>
        <p className="sub" style={{margin:"8px 0 12px"}}>
          {state.connected?"Claude is connected to your Studio. It can list your files, list your videos and render Shorts when you ask.":"Connect Claude so it can list your Studio files and render Shorts for you."}
        </p>
        {!key&&(
          <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
            <button className="minibtn" onClick={createKey} disabled={busy}>{state.connected?"Make a new key":"Create a key"}</button>
            {state.connected&&<button className="minibtn" onClick={disconnect} disabled={busy}>Disconnect</button>}
          </div>
        )}
        {key&&(
          <div style={{display:"grid",gap:10}}>
            <div>
              <div className="sub">Your key (shown only now)</div>
              <code style={{display:"block",wordBreak:"break-all",padding:8}}>{key}</code>
              <button className="minibtn" style={{marginTop:6}} onClick={()=>copy(key,"key")}>{copied==="key"?"Copied":"Copy key"}</button>
            </div>
            <div>
              <div className="sub">Server address</div>
              <code style={{display:"block",wordBreak:"break-all",padding:8}}>{url}</code>
            </div>
            <div>
              <div className="sub">Claude Code: run this in a terminal</div>
              <code style={{display:"block",wordBreak:"break-all",padding:8}}>{command}</code>
              <button className="minibtn" style={{marginTop:6}} onClick={()=>copy(command,"cmd")}>{copied==="cmd"?"Copied":"Copy command"}</button>
            </div>
            <p className="sub" style={{margin:0}}>
              Claude apps that let you add a custom connector with a key can use the server address and key above. If an app only offers sign-in with an account, it cannot connect yet.
            </p>
            <div><button className="minibtn" onClick={()=>{setKey("");setUrl("")}}>Done</button></div>
          </div>
        )}
        {err&&<p role="alert" style={{color:"var(--danger)",marginTop:10}}>{err}</p>}
      </div>
    </section>
  );
}
