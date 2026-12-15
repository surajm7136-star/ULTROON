"use client";
import {usePanelOpen,PanelToggle} from "./Panel";
import {Icon} from "./Icon";
import {useEffect,useState} from "react";
import {upload} from "@vercel/blob/client";
import {readJson,friendlyError} from "../lib/client";

// Studio: upload 3D characters and backgrounds, then make a narrated YouTube Short from them.
// Files go straight to private storage. Each signed-in user can make one Studio video a day.
const box={marginTop:12,padding:"16px",borderRadius:16,border:"1px solid var(--line-2)",background:"var(--panel)",color:"var(--ink)",fontFamily:"system-ui,-apple-system,Segoe UI,Roboto,sans-serif",boxSizing:"border-box",width:"100%"};
const field={width:"100%",boxSizing:"border-box",padding:"10px 12px",borderRadius:10,border:"1px solid var(--line)",background:"var(--void)",color:"var(--ink)",fontSize:14,marginTop:6,marginBottom:12};
const label={display:"block",fontSize:13,color:"var(--dim)"};
const button={width:"100%",padding:"12px",borderRadius:12,border:"none",background:"var(--amber-grad)",color:"var(--void)",fontWeight:700,fontSize:15,cursor:"pointer"};
const MAX=500*1024*1024;

function kind(name){
  const n=name.toLowerCase();
  if(n.endsWith(".glb")||n.endsWith(".gltf"))return "model";
  if(/\.(png|jpe?g|webp)$/.test(n))return "image";
  return null;
}
const shortName=p=>p.replace(/^studio\/[^/]+\/(character|background)\//,"");

export default function StudioPanel({onClose}){
  const [open,toggle]=usePanelOpen("studio-chat");
  const [files,setFiles]=useState([]);
  const [uid,setUid]=useState("");
  const [busy,setBusy]=useState("");
  const [error,setError]=useState("");
  const [done,setDone]=useState("");
  const [character,setCharacter]=useState("");
  const [background,setBackground]=useState("");
  const [story,setStory]=useState("");
  const [rendering,setRendering]=useState(false);

  async function refresh(){
    try{
      const r=await fetch("/api/studio/list",{credentials:"same-origin"});
      const j=await readJson(r);
      if(r.ok){setFiles(j.files||[]);setUid(j.uid||"");}
      else setError(j.error||"Could not load your files.");
    }catch(e){setError(friendlyError(e))}
  }
  useEffect(()=>{refresh()},[]);

  const characters=files.filter(f=>f.pathname.includes("/character/"));
  const backgrounds=files.filter(f=>f.pathname.includes("/background/"));

  async function sendFile(file,role){
    setError("");setDone("");
    if(!uid)return setError("Still loading your account. Try again in a moment.");
    const type=kind(file.name);
    if(role==="character"&&type!=="model")return setError("A character must be a .glb or .gltf file.");
    if(role==="background"&&!type)return setError("A background must be an image, or a .glb/.gltf scene.");
    if(file.size===0)return setError("That file is empty. Save it to your phone's Downloads folder first, then choose it again.");
    if(file.size>MAX)return setError("That file is larger than 500 MB.");
    setBusy(`Uploading ${file.name}…`);
    try{
      await upload(`studio/${uid}/${role}/${file.name}`,file,{
        access:"private",
        handleUploadUrl:"/api/studio/upload",
        contentType:file.type||"application/octet-stream",
      });
      setDone(`${file.name} uploaded.`);
      await refresh();
    }catch(e){
      setError(e.message||"Upload failed. Try again.");
    }finally{
      setBusy("");
    }
  }

  async function makeVideo(){
    setError("");setDone("");
    if(!character||!background)return setError("Choose a character and a background.");
    if(story.trim().length<10)return setError("Write a short story idea of at least a few words.");
    setRendering(true);
    try{
      const r=await fetch("/api/studio/render",{
        method:"POST",credentials:"same-origin",
        headers:{"Content-Type":"application/json"},
        body:JSON.stringify({character,background,story}),
      });
      const j=await readJson(r);
      if(!r.ok)setError(j.error||"Could not start the video.");
      else setDone("Your Studio video is rendering. It will appear in your YouTube channel as a private Short when it's ready.");
    }catch(e){
      setError(friendlyError(e));
    }finally{
      setRendering(false);
    }
  }

  return (
    <div style={box}>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}>
        <strong style={{fontSize:16}}>Studio</strong>
        <a href="/studio" style={{color:"var(--cyan)",fontSize:14,textDecoration:"none"}}>Open showcase <Icon name="arrow-right" size={14}/></a>
        <span style={{display:"flex",gap:8,alignItems:"center"}}>
          <PanelToggle open={open} onToggle={toggle} name="studio panel"/>
          <button onClick={onClose} style={{background:"none",border:"none",color:"var(--dim)",cursor:"pointer",fontSize:14}}>Close</button>
        </span>
      </div>
      <div hidden={!open}>
      <p style={{fontSize:13,color:"var(--dim)",margin:"8px 0 0"}}>Upload 3D characters (.glb or .gltf) and backgrounds (an image, or a .glb/.gltf scene). Files up to 500 MB.</p>

      <label style={label}>Upload a character</label>
      <input type="file" accept="*/*" style={field} disabled={!!busy}
        onChange={e=>{const f=e.target.files?.[0];if(f)sendFile(f,"character");e.target.value="";}}/>

      <label style={label}>Upload a background</label>
      <input type="file" accept="*/*" style={field} disabled={!!busy}
        onChange={e=>{const f=e.target.files?.[0];if(f)sendFile(f,"background");e.target.value="";}}/>

      {busy&&<div style={{fontSize:14,color:"var(--cyan)",marginBottom:8}}>{busy}</div>}

      <div style={{marginTop:12,paddingTop:12,borderTop:"1px solid var(--line-2)"}}>
        <strong style={{fontSize:15}}>Make a Short</strong>
        <label style={label}>Character</label>
        <select style={field} value={character} onChange={e=>setCharacter(e.target.value)} disabled={rendering}>
          <option value="">Choose a character</option>
          {characters.map(f=><option key={f.pathname} value={f.pathname}>{shortName(f.pathname)}</option>)}
        </select>
        <label style={label}>Background</label>
        <select style={field} value={background} onChange={e=>setBackground(e.target.value)} disabled={rendering}>
          <option value="">Choose a background</option>
          {backgrounds.map(f=><option key={f.pathname} value={f.pathname}>{shortName(f.pathname)}</option>)}
        </select>
        <label style={label}>Story idea</label>
        <textarea style={{...field,minHeight:80,resize:"vertical"}} value={story} onChange={e=>setStory(e.target.value)} maxLength={600} disabled={rendering}
          placeholder="For example: a small robot finds a lost kite and brings it back to a girl on the hill."/>
        <button style={{...button,opacity:rendering?0.6:1}} onClick={makeVideo} disabled={rendering||!!busy}>
          {rendering?"Starting…":"Make the Short"}
        </button>
      </div>

      {done&&<div style={{fontSize:14,color:"var(--ok)",marginTop:10}}>{done}</div>}
      {error&&<div style={{fontSize:14,color:"var(--danger)",marginTop:10}}>{error}</div>}

      <div style={{marginTop:14}}>
        <div style={{fontSize:13,color:"var(--dim)",marginBottom:6}}>Your files</div>
        {files.length===0&&<div style={{fontSize:14,color:"var(--dim)"}}>No files yet.</div>}
        {files.map(f=>(
          <div key={f.pathname} style={{fontSize:14,padding:"6px 0",borderTop:"1px solid var(--line-2)"}}>
            {f.pathname.includes("/character/")?"Character: ":"Background: "}{shortName(f.pathname)} <span style={{color:"var(--dim)"}}>· {(f.size/1048576).toFixed(1)} MB</span>
          </div>
        ))}
      </div>
      </div>
    </div>
  );
}
