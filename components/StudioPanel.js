"use client";
import {useEffect,useState} from "react";
import {upload} from "@vercel/blob/client";

// Studio: upload 3D characters and backgrounds for the video maker. Files go straight to private storage.
const box={marginTop:12,padding:"16px",borderRadius:16,border:"1px solid #1E2A44",background:"#0E1424",color:"#EEF3FF",fontFamily:"system-ui,-apple-system,Segoe UI,Roboto,sans-serif",boxSizing:"border-box",width:"100%"};
const field={width:"100%",boxSizing:"border-box",padding:"10px 12px",borderRadius:10,border:"1px solid #223",background:"#070B16",color:"#EEF3FF",fontSize:14,marginTop:6,marginBottom:12};
const label={display:"block",fontSize:13,color:"#8FA0C4"};
const button={width:"100%",padding:"12px",borderRadius:12,border:"none",background:"linear-gradient(90deg,#FF7A1A,#FFB067)",color:"#111",fontWeight:700,fontSize:15,cursor:"pointer"};
const MAX=500*1024*1024;

function kind(name){
  const n=name.toLowerCase();
  if(n.endsWith(".glb")||n.endsWith(".gltf"))return "model";
  if(/\.(png|jpe?g|webp)$/.test(n))return "image";
  return null;
}

export default function StudioPanel({onClose}){
  const [files,setFiles]=useState([]);
  const [busy,setBusy]=useState("");
  const [error,setError]=useState("");
  const [done,setDone]=useState("");
  const [uid,setUid]=useState("");

  async function refresh(){
    try{
      const r=await fetch("/api/studio/list",{credentials:"same-origin"});
      const j=await r.json();
      if(r.ok){setFiles(j.files||[]);setUid(j.uid||"");}
      else setError(j.error||"Could not load your files.");
    }catch{setError("Could not load your files. Check your connection.")}
  }
  useEffect(()=>{refresh()},[]);

  async function send(file,role){
    setError("");setDone("");
    if(!uid)return setError("Still loading your account. Try again in a moment.");
    const type=kind(file.name);
    if(role==="character"&&type!=="model")return setError("A character must be a .glb or .gltf file.");
    if(role==="background"&&type!=="image"&&type!=="model")return setError("A background must be an image or a .glb/.gltf scene.");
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

  return (
    <div style={box}>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}>
        <strong style={{fontSize:16}}>Studio</strong>
        <button onClick={onClose} style={{background:"none",border:"none",color:"#8FA0C4",cursor:"pointer",fontSize:14}}>Close</button>
      </div>
      <p style={{fontSize:13,color:"#8FA0C4",margin:"8px 0 0"}}>Upload 3D characters (.glb or .gltf) and backgrounds (an image, or a .glb/.gltf scene). Files up to 500 MB.</p>

      <label style={label}>Character</label>
      <input type="file" accept=".glb,.gltf" style={field} disabled={!!busy}
        onChange={e=>{const f=e.target.files?.[0];if(f)send(f,"character");e.target.value="";}}/>

      <label style={label}>Background</label>
      <input type="file" accept=".glb,.gltf,image/png,image/jpeg,image/webp" style={field} disabled={!!busy}
        onChange={e=>{const f=e.target.files?.[0];if(f)send(f,"background");e.target.value="";}}/>

      {busy&&<div style={{fontSize:14,color:"#3CC8FF",marginBottom:8}}>{busy}</div>}
      {done&&<div style={{fontSize:14,color:"#7CE38B",marginBottom:8}}>{done}</div>}
      {error&&<div style={{fontSize:14,color:"#FF8A8A",marginBottom:8}}>{error}</div>}

      <div style={{marginTop:12}}>
        <div style={{fontSize:13,color:"#8FA0C4",marginBottom:6}}>Your files</div>
        {files.length===0&&<div style={{fontSize:14,color:"#8FA0C4"}}>No files yet.</div>}
        {files.map(f=>(
          <div key={f.pathname} style={{fontSize:14,padding:"6px 0",borderTop:"1px solid #1E2A44"}}>
            {f.pathname.replace(/^studio\/[^/]+\//,"")} <span style={{color:"#8FA0C4"}}>· {(f.size/1048576).toFixed(1)} MB</span>
          </div>
        ))}
      </div>
    </div>
  );
}
