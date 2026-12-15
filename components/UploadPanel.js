"use client";
import {usePanelOpen,PanelToggle} from "./Panel";
import {Icon} from "./Icon";
import {useEffect,useState} from "react";

// Upload a video to the signed-in user's YouTube channel, shown inside the chat page.
// The file goes straight from this browser to YouTube. Leave the publish time empty to choose privacy now;
// set a time and YouTube publishes the video by itself then (India time).
const box={marginTop:12,padding:"16px",borderRadius:16,border:"1px solid var(--line-2)",background:"var(--panel)",color:"var(--ink)",fontFamily:"system-ui,-apple-system,Segoe UI,Roboto,sans-serif",boxSizing:"border-box",width:"100%"};
const field={width:"100%",boxSizing:"border-box",padding:"10px 12px",borderRadius:10,border:"1px solid var(--line)",background:"var(--void)",color:"var(--ink)",fontSize:15,marginTop:6,marginBottom:12};
const label={display:"block",fontSize:13,color:"var(--dim)"};
const button={width:"100%",padding:"12px",borderRadius:12,border:"none",background:"var(--amber-grad)",color:"var(--void)",fontWeight:700,fontSize:16,cursor:"pointer"};
const link={color:"var(--cyan)"};

// Sends the file to YouTube's upload address and reports progress.
function sendFile(url,file,onProgress){
  return new Promise((resolve,reject)=>{
    const x=new XMLHttpRequest();
    x.open("PUT",url);
    x.setRequestHeader("Content-Type",file.type||"video/mp4");
    x.upload.onprogress=e=>{if(e.lengthComputable)onProgress(Math.round(e.loaded/e.total*100))};
    x.onload=()=>{
      if(x.status>=200&&x.status<300){try{resolve(JSON.parse(x.responseText))}catch{resolve({})}}
      else reject(new Error("The video did not finish uploading ("+x.status+"). Try again."));
    };
    x.onerror=()=>reject(new Error("Network error during upload. Check your connection and try again."));
    x.send(file);
  });
}

export default function UploadPanel({onClose}){
  const [open,toggle]=usePanelOpen("upload");
  const [user,setUser]=useState(undefined); // undefined while checking the sign-in
  const [file,setFile]=useState(null);
  const [title,setTitle]=useState("");
  const [description,setDescription]=useState("");
  const [tags,setTags]=useState("");
  const [privacy,setPrivacy]=useState("private");
  const [publishAt,setPublishAt]=useState("");
  const [progress,setProgress]=useState(0);
  const [busy,setBusy]=useState(false);
  const [msg,setMsg]=useState("");
  const [videoUrl,setVideoUrl]=useState("");

  useEffect(()=>{
    fetch("/api/auth/me").then(r=>r.ok?r.json():null).then(d=>setUser(d?.user||null)).catch(()=>setUser(null));
  },[]);

  async function start(e){
    e.preventDefault();
    setMsg("");setVideoUrl("");
    if(!file){setMsg("Choose a video file first.");return}
    if(!title.trim()){setMsg("Give the video a title.");return}
    let publishIso=null;
    if(publishAt){
      const d=new Date(publishAt+":00+05:30");
      if(isNaN(d)){setMsg("That publish time is not valid.");return}
      publishIso=d.toISOString();
    }
    setBusy(true);setProgress(0);
    try{
      const r=await fetch("/api/youtube/upload",{
        method:"POST",
        headers:{"Content-Type":"application/json"},
        body:JSON.stringify({
          title:title.trim(),
          description,
          tags:tags.split(",").map(t=>t.trim()).filter(Boolean),
          privacy,
          publishAt:publishIso,
          size:file.size,
          mimeType:file.type||"video/mp4",
        }),
      });
      const d=await r.json().catch(()=>({}));
      if(!r.ok)throw new Error(d.error||"Upload could not start.");
      const res=await sendFile(d.uploadUrl,file,setProgress);
      setProgress(100);
      setMsg(publishIso?"Uploaded. YouTube will publish it at the time you chose.":"Uploaded.");
      if(res?.id)setVideoUrl("https://youtu.be/"+res.id);
    }catch(err){
      setMsg(err.message);
    }finally{
      setBusy(false);
    }
  }

  return <section style={box}>
    <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:8,gap:8}}>
      <b style={{fontSize:16}}>Upload a video</b>
      <span style={{display:"flex",gap:8,alignItems:"center"}}>
        <PanelToggle open={open} onToggle={toggle} name="upload panel"/>
        <button type="button" onClick={onClose} aria-label="Close upload" style={{background:"none",border:"none",color:"var(--dim)",fontSize:20,cursor:"pointer"}}><Icon name="x" size={18}/></button>
      </span>
    </div>
    <div hidden={!open}>

    {user===undefined&&<p style={{color:"var(--dim)"}}>Checking your sign-in…</p>}

    {user===null&&<p>
      Sign in with Google to upload. <a href="/api/google/login" style={link}>Sign in with Google</a>
    </p>}

    {user&&!user.google&&<p>
      Your Google account is not connected to YouTube. <a href="/api/google/login" style={link}>Sign in with Google again</a> and allow YouTube access.
    </p>}

    {user&&user.google&&<form onSubmit={start}>
      <label style={label}>Video file
        <input type="file" accept="video/*" disabled={busy}
          onChange={e=>setFile(e.target.files?.[0]||null)} style={{...field,padding:"8px"}}/>
      </label>
      {file&&<p style={{fontSize:13,color:"var(--dim)",marginTop:-6}}>{file.name} · {(file.size/1048576).toFixed(1)} MB</p>}

      <label style={label}>Title
        <input value={title} onChange={e=>setTitle(e.target.value)} maxLength={100} disabled={busy} style={field}/>
      </label>

      <label style={label}>Description
        <textarea value={description} onChange={e=>setDescription(e.target.value)} rows={3} maxLength={5000} disabled={busy} style={field}/>
      </label>

      <label style={label}>Tags (comma separated)
        <input value={tags} onChange={e=>setTags(e.target.value)} disabled={busy} style={field}/>
      </label>

      <label style={label}>Privacy
        <select value={privacy} onChange={e=>setPrivacy(e.target.value)} disabled={busy||!!publishAt} style={field}>
          <option value="private">Private (only you)</option>
          <option value="unlisted">Unlisted (anyone with the link)</option>
          <option value="public">Public</option>
        </select>
      </label>

      <label style={label}>Publish automatically at (India time, optional)
        <input type="datetime-local" value={publishAt} onChange={e=>setPublishAt(e.target.value)} disabled={busy} style={field}/>
      </label>
      {publishAt&&<p style={{fontSize:13,color:"var(--dim)",marginTop:-6}}>The video stays private until then, and YouTube publishes it on its own.</p>}

      {busy&&<div style={{height:8,borderRadius:6,background:"var(--void)",overflow:"hidden",marginBottom:12}}>
        <div style={{width:progress+"%",height:"100%",background:"var(--amber)",transition:"width .2s"}}/>
      </div>}

      <button type="submit" disabled={busy} style={{...button,opacity:busy?0.6:1}}>
        {busy?`Uploading… ${progress}%`:"Upload"}
      </button>
    </form>}

    {msg&&<p style={{marginTop:12}}>{msg}</p>}
    {videoUrl&&<p><a href={videoUrl} target="_blank" rel="noreferrer" style={link}>Open on YouTube</a></p>}
    </div>
  </section>;
}
