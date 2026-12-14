"use client";
import {useEffect,useState} from "react";
import {upload} from "@vercel/blob/client";
import {readJson,friendlyError} from "../lib/client";

// Studio: upload 3D characters and backgrounds, then make a narrated YouTube Short from them.
// Files go straight to private storage. Each signed-in user can make one Studio video a day.
const box={marginTop:12,padding:"16px",borderRadius:16,border:"1px solid var(--line-2)",background:"var(--panel)",color:"var(--ink)",fontFamily:"system-ui,-apple-system,Segoe UI,Roboto,sans-serif",boxSizing:"border-box",width:"100%"};
const field={width:"100%",boxSizing:"border-box",padding:"10px 12px",borderRadius:10,border:"1px solid var(--line)",background:"var(--void)",color:"var(--ink)",fontSize:14,marginTop:6,marginBottom:12};
const mini={background:"none",border:"1px solid var(--line)",color:"var(--ink)",cursor:"pointer",padding:"2px 7px",fontFamily:"var(--mono)",fontSize:12};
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
  const [files,setFiles]=useState([]);
  const [uid,setUid]=useState("");
  const [busy,setBusy]=useState("");
  const [error,setError]=useState("");
  const [done,setDone]=useState("");
  const [character,setCharacter]=useState("");
  const [background,setBackground]=useState("");
  const [story,setStory]=useState("");
  const [rendering,setRendering]=useState(false);
  const [shots,setShots]=useState([]);
  const [planning,setPlanning]=useState(false);
  const totalSec=shots.reduce((a,s)=>a+(Number(s.seconds)||0),0);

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

  function setShot(i,patch){setShots(list=>list.map((s,k)=>k===i?{...s,...patch}:s))}
  function moveShot(i,d){setShots(list=>{const j=i+d;if(j<0||j>=list.length)return list;const n=[...list];[n[i],n[j]]=[n[j],n[i]];return n})}
  function removeShot(i){setShots(list=>list.filter((_,k)=>k!==i))}
  async function planShots(){
    setError("");setDone("");
    if(story.trim().length<10)return setError("Write a short story idea of at least a few words first.");
    setPlanning(true);
    try{
      const r=await fetch("/api/studio/storyboard",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({story})});
      const j=await readJson(r);
      if(!r.ok)setError(j.error||"Could not plan the shots.");
      else setShots(j.shots||[]);
    }catch(e){setError(friendlyError(e))}
    finally{setPlanning(false)}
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
        body:JSON.stringify({character,background,story,shots}),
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
        <a href="/studio" style={{color:"var(--cyan)",fontSize:14,textDecoration:"none"}}>Open showcase →</a>
        <button onClick={onClose} style={{background:"none",border:"none",color:"var(--dim)",cursor:"pointer",fontSize:14}}>Close</button>
      </div>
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
        <button style={{...button,background:"transparent",color:"var(--cyan)",border:"1px solid var(--line)",marginTop:8}} onClick={planShots} disabled={planning||rendering}>
          {planning?"Planning shots…":shots.length?"Re-plan shots":"Plan shots with AI"}
        </button>
        {shots.length>0&&<div style={{marginTop:12}}>
          <div style={{fontSize:13,color:"var(--dim)",marginBottom:6,fontFamily:"var(--mono)"}}>TIMELINE · {totalSec} s · {shots.length} shot{shots.length===1?"":"s"}</div>
          <div style={{display:"flex",gap:2,height:8,marginBottom:10}}>
            {shots.map((s,i)=><div key={i} style={{flex:Math.max(Number(s.seconds)||1,1),background:i%2?"var(--amber)":"var(--cyan)",opacity:.85}}/>)}
          </div>
          {shots.map((s,i)=><div key={i} style={{border:"1px solid var(--line-2)",padding:10,marginBottom:8,background:"var(--void)"}}>
            <div style={{display:"flex",justifyContent:"space-between",gap:8,alignItems:"center",flexWrap:"wrap",fontFamily:"var(--mono)",fontSize:12,color:"var(--amber)"}}>
              <span>SHOT {String(i+1).padStart(2,"0")}</span>
              <span style={{display:"flex",gap:6,alignItems:"center",flexWrap:"wrap"}}>
                <select value={s.camera} onChange={e=>setShot(i,{camera:e.target.value})} disabled={rendering} style={{...field,marginTop:0,width:"auto",padding:"4px 6px",fontSize:12}}>
                  <option value="orbit">orbit</option><option value="push">push</option><option value="static">static</option>
                </select>
                <input type="number" min={2} max={10} value={s.seconds} onChange={e=>setShot(i,{seconds:Number(e.target.value)})} disabled={rendering} style={{...field,marginTop:0,width:64,padding:"4px 6px",fontSize:12}}/>
                <button type="button" aria-label={"Move shot "+(i+1)+" up"} onClick={()=>moveShot(i,-1)} disabled={rendering||i===0} style={mini}>↑</button>
                <button type="button" aria-label={"Move shot "+(i+1)+" down"} onClick={()=>moveShot(i,1)} disabled={rendering||i===shots.length-1} style={mini}>↓</button>
                <button type="button" aria-label={"Remove shot "+(i+1)} onClick={()=>removeShot(i)} disabled={rendering} style={mini}>✕</button>
              </span>
            </div>
            <textarea style={{...field,marginTop:6,minHeight:56}} value={s.line} maxLength={300} onChange={e=>setShot(i,{line:e.target.value})} disabled={rendering}/>
          </div>)}
        </div>}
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
  );
}
