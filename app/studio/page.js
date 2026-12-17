"use client";
import {useEffect,useMemo,useRef,useState} from "react";
import StudioShowcase from "../../components/StudioShowcase";
import {PanelGroup,usePanelOpen,PanelToggle} from "../../components/Panel";
import {Icon} from "../../components/Icon";
import ClaudePanel from "../../components/ClaudePanel";
import ClaudeDashboard from "../../components/ClaudeDashboard";
import DailyVideoPanel from "../../components/DailyVideoPanel";
import {upload} from "@vercel/blob/client";
import {readJson,friendlyError} from "../../lib/client";
import {renderCharacterThumb} from "../../lib/thumbs";
import {loadJSZip} from "../../lib/jszip";
import {VOICES,DEFAULT_VOICE} from "../../lib/studioVoices";

const CSS=`
*{box-sizing:border-box}
html,body{margin:0;background:var(--void);color:var(--ink);font-family:var(--body)}
.studio{position:relative;min-height:100vh;overflow-x:hidden;padding:20px 16px 120px;background:repeating-linear-gradient(0deg,var(--grid) 0 1px,transparent 1px 28px),repeating-linear-gradient(90deg,var(--grid) 0 1px,transparent 1px 28px),radial-gradient(ellipse at 50% -10%,rgba(34,211,238,.12),transparent 60%),var(--void)}
.aurora{position:fixed;inset:0;z-index:0;pointer-events:none;background:linear-gradient(180deg,transparent 0,rgba(34,211,238,.06) 50%,transparent 100%);background-size:100% 220px;animation:scan 7s linear infinite}
@keyframes scan{from{background-position:0 -220px}to{background-position:0 220px}}
.stars{display:none}
.wrap{position:relative;z-index:1;max-width:980px;margin:0 auto}
.head{display:flex;justify-content:space-between;align-items:flex-end;gap:12px;margin:8px 0 18px;animation:rise .7s ease both}
.title{font-family:var(--head);font-size:28px;font-weight:700;letter-spacing:.22em;text-transform:uppercase;margin:0;color:var(--cyan);text-shadow:0 0 14px rgba(34,211,238,.45)}
.title::before{content:"[ ";color:var(--amber);text-shadow:none}
.title::after{content:" ]";color:var(--amber);text-shadow:none}
.sub{margin:6px 0 0;color:var(--dim);font-size:14px}
.glass{position:relative;background:linear-gradient(180deg,rgba(13,25,34,.94),rgba(10,19,26,.9));border:1px solid var(--line-2);box-shadow:0 20px 60px rgba(0,0,0,.45),inset 0 0 0 1px rgba(34,211,238,.03);animation:rise .8s ease both}
.glass::before,.glass::after{content:"";position:absolute;width:14px;height:14px;border:0 solid var(--cyan);pointer-events:none}
.glass::before{top:-1px;left:-1px;border-top-width:2px;border-left-width:2px}
.glass::after{bottom:-1px;right:-1px;border-bottom-width:2px;border-right-width:2px}
@keyframes rise{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:none}}
.showcase{position:relative;height:min(62vh,560px);overflow:hidden;border:1px solid var(--line-2);background:radial-gradient(60% 60% at 50% 40%,rgba(34,211,238,.14),transparent 70%),linear-gradient(180deg,#0A131A,#05080B)}
.showcase-canvas{position:absolute;inset:0}
.showcase-canvas canvas{width:100%!important;height:100%!important;display:block;cursor:grab}
.showcase-hint{position:absolute;left:12px;bottom:12px;font-family:var(--mono);font-size:11px;color:var(--dim);background:rgba(5,8,11,.8);padding:6px 10px;border:1px solid var(--line)}
.showcase-status{position:absolute;right:12px;top:12px;font-family:var(--mono);font-size:11px;color:var(--amber);background:rgba(245,158,11,.1);padding:6px 10px;border:1px solid rgba(245,158,11,.4)}
.tabs{display:flex;gap:8px;margin:22px 0 12px;flex-wrap:wrap}
.tab{padding:10px 16px;border:1px solid var(--line);background:rgba(34,211,238,.04);color:var(--ink);cursor:pointer;font-family:var(--head);font-size:15px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;clip-path:var(--chamfer);transition:transform .2s,box-shadow .2s,background .2s,border-color .2s}
.tab:hover{border-color:var(--cyan);box-shadow:0 0 14px rgba(34,211,238,.25)}
.tab.on{background:rgba(34,211,238,.16);border-color:var(--cyan);color:var(--cyan)}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:14px;padding:14px}
.card{position:relative;padding:12px;cursor:pointer;background:rgba(5,8,11,.6);border:1px solid var(--line-2);transition:transform .25s,box-shadow .25s,border-color .25s;animation:rise .6s ease both;overflow:hidden}
.card:hover{transform:translateY(-3px);border-color:var(--cyan);box-shadow:0 10px 30px rgba(34,211,238,.18)}
.card.on{border-color:var(--amber);box-shadow:0 0 0 1px var(--amber),0 0 26px rgba(245,158,11,.3)}
.thumb{height:110px;display:grid;place-items:center;background:repeating-linear-gradient(45deg,rgba(34,211,238,.06) 0 6px,transparent 6px 12px),var(--panel-2);border:1px solid var(--line-2);font-family:var(--head);font-size:34px;font-weight:700;color:rgba(230,251,255,.7);overflow:hidden}
.thumb img{width:100%;height:100%;object-fit:cover}
.name{margin:10px 2px 0;font-size:13px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.meta{margin:2px;font-family:var(--mono);font-size:11px;color:var(--dim)}
.empty{padding:26px;color:var(--dim);text-align:center;font-size:14px;font-family:var(--mono)}
.make{margin-top:18px;padding:18px}
.make h3{margin:0 0 4px;font-family:var(--head);font-size:18px;letter-spacing:.12em;text-transform:uppercase;color:var(--cyan)}
.field{width:100%;margin-top:8px;padding:12px 14px;border:1px solid var(--line);border-radius:0;background:rgba(5,8,11,.88);color:var(--ink);font-size:16px;outline:none;transition:border-color .2s,box-shadow .2s}
.field:focus{border-color:var(--cyan);box-shadow:0 0 0 1px var(--cyan),0 0 16px rgba(34,211,238,.22)}
textarea.field{min-height:90px;resize:vertical}
.row{display:grid;grid-template-columns:1fr 1fr;gap:10px}
@media (max-width:600px){.row{grid-template-columns:1fr}.title{font-size:22px;letter-spacing:.16em}}
.btn{position:relative;display:inline-flex;align-items:center;justify-content:center;gap:8px;padding:14px 22px;border:0;color:var(--void);font-family:var(--head);font-weight:700;font-size:17px;letter-spacing:.12em;text-transform:uppercase;cursor:pointer;background:var(--amber-grad);clip-path:var(--chamfer);box-shadow:0 0 18px rgba(245,158,11,.35);animation:pulse 2.8s ease-in-out infinite;transition:transform .2s}
.btn:hover{transform:translateY(-2px)}
.btn:disabled{opacity:.5;cursor:not-allowed;animation:none;transform:none}
@keyframes pulse{0%,100%{box-shadow:0 0 14px rgba(245,158,11,.3)}50%{box-shadow:0 0 28px rgba(245,158,11,.55)}}
.fab{position:fixed;right:18px;bottom:22px;z-index:5;padding:14px 20px;border:1px solid var(--cyan);background:rgba(5,8,11,.88);color:var(--cyan);font-family:var(--head);font-weight:700;font-size:15px;letter-spacing:.1em;text-transform:uppercase;cursor:pointer;clip-path:var(--chamfer);box-shadow:0 0 22px rgba(34,211,238,.3);transition:box-shadow .2s,color .2s,border-color .2s}
.fab:hover{box-shadow:0 0 34px rgba(245,158,11,.4);color:var(--amber);border-color:var(--amber)}
.note{font-size:13px;margin-top:10px}
.ok{color:var(--ok)}.bad{color:var(--danger)}
.upload{display:inline-flex;align-items:center;gap:8px;padding:10px 14px;border:1px dashed var(--cyan);color:var(--cyan);cursor:pointer;font-family:var(--head);font-weight:600;font-size:15px;letter-spacing:.08em;text-transform:uppercase;transition:background .2s,box-shadow .2s}
.upload:hover{background:rgba(34,211,238,.08);box-shadow:0 0 18px rgba(34,211,238,.25)}
.upload input{display:none}
.thumb img{image-rendering:auto}
.cardbtn{margin-top:8px;width:100%;padding:8px;border:1px solid var(--danger);background:transparent;color:var(--danger);font-family:var(--head);font-size:14px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;cursor:pointer;clip-path:var(--chamfer);transition:background .2s,color .2s}
.cardbtn:hover{background:rgba(255,107,107,.12)}
.sizebar{display:flex;align-items:center;gap:10px;margin-top:10px;flex-wrap:wrap}
.sizebar input{flex:1;min-width:140px;accent-color:var(--cyan)}
.sizeval{font-family:var(--mono);font-size:13px;color:var(--ink);min-width:52px;text-align:right}
.sizereset{padding:6px 10px;border:1px solid var(--line);background:transparent;color:var(--ice);font-family:var(--head);font-size:13px;letter-spacing:.08em;text-transform:uppercase;cursor:pointer;clip-path:var(--chamfer)}
.sizereset:disabled{opacity:.4;cursor:default}
.cardbtn.arm{background:var(--danger);color:var(--void)}
@media (prefers-reduced-motion:reduce){.aurora,.title,.btn,.fab,.glass,.card,.head{animation:none!important}}

.back{display:inline-block;color:var(--ice);font-family:var(--head);font-size:14px;letter-spacing:.1em;text-transform:uppercase;text-decoration:none;border:1px solid var(--line);padding:6px 10px;clip-path:var(--chamfer);background:none;cursor:pointer}
.back:hover{border-color:var(--cyan);color:var(--cyan)}
.topnav{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px}
.castbar{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}
.chip{display:inline-flex;align-items:center;gap:8px;padding:6px 10px;border:1px solid var(--line);background:rgba(34,211,238,.05);color:var(--ink);font-family:var(--head);font-size:15px;letter-spacing:.05em;cursor:pointer;clip-path:var(--chamfer)}
.chip.on{border-color:var(--amber);color:var(--amber);box-shadow:0 0 12px rgba(245,158,11,.25)}
.chip .pos{font-family:var(--mono);font-size:11px;color:var(--dim)}
.chip .x{background:none;border:0;color:var(--danger);cursor:pointer;font-size:16px;line-height:1;padding:0 2px}
.stagectl{margin-top:12px;display:grid;grid-template-columns:1fr 1fr;gap:12px}
@media (max-width:600px){.stagectl{grid-template-columns:1fr}}
.stagectl label{display:block}
.sel{width:100%;margin-top:6px;padding:10px 12px;background:rgba(5,8,11,.88);color:var(--ink);border:1px solid var(--line);font-size:15px;font-family:var(--body)}
.talkrow{grid-column:1/-1;display:flex;gap:8px}
.talkrow .field{margin-top:0}
.minibtn{padding:10px 14px;border:1px solid var(--cyan);background:rgba(34,211,238,.08);color:var(--cyan);font-family:var(--head);font-size:14px;letter-spacing:.08em;text-transform:uppercase;cursor:pointer;clip-path:var(--chamfer);white-space:nowrap}
.minibtn:disabled{opacity:.4;cursor:default}
.cardrow{display:flex;gap:6px;margin-top:8px}
.cardrow .cardbtn{margin-top:0;flex:1}
.cardbtn.ghost{border-color:var(--line);color:var(--ice)}
.cardbtn.ghost:hover{background:rgba(34,211,238,.08)}
.badge{font-family:var(--mono);font-size:11px;color:var(--amber)}
.renamebox{display:flex;gap:6px;margin-top:8px}
.renamebox input{flex:1;min-width:0;padding:7px 8px;background:rgba(5,8,11,.9);border:1px solid var(--cyan);color:var(--ink);font-size:14px}
.renamebox button{padding:6px 8px;border:1px solid var(--cyan);background:transparent;color:var(--cyan);font-family:var(--head);font-size:12px;letter-spacing:.06em;text-transform:uppercase;cursor:pointer}
`;

const pathName=p=>p.replace(/^studio\/[^/]+\/(character|background)\//,"");
const isImage=p=>/\.(png|jpe?g|webp)$/i.test(p);
const MAX_CAST=3;
const SIZE_KEY="ul-size";

export default function StudioPage(){
  const [files,setFiles]=useState([]);
  const [uid,setUid]=useState("");
  const [tab,setTab]=useState("character");
  const [cast,setCast]=useState([]);          // character paths on stage, in order (up to 3)
  const [focus,setFocus]=useState("");        // the character whose voice and emote are edited
  const [clips,setClips]=useState({});        // path -> emote (animation clip) names
  const [background,setBackground]=useState("");
  const [story,setStory]=useState("");
  const [writing,setWriting]=useState(false);
  const [talk,setTalk]=useState("");
  const [status,setStatus]=useState("");
  const [msg,setMsg]=useState({text:"",ok:true});
  // Messages clear themselves after 8 seconds, so an old one cannot stay on screen.
  useEffect(()=>{if(!msg.text)return;const t=setTimeout(()=>setMsg({text:"",ok:true}),8000);return()=>clearTimeout(t)},[msg.text]);
  const [busy,setBusy]=useState(false);
  const [uploading,setUploading]=useState("");
  const [openMake,setOpenMake]=useState(false);
  const [thumbs,setThumbs]=useState({});
  const [armed,setArmed]=useState("");
  const [editing,setEditing]=useState(null);  // { path, text } while renaming a file
  const [size,setSize]=useState(1);
  const stageRef=useRef(null);
  const [stageOpen,toggleStage]=usePanelOpen("studio-stage");
  const [listOpen,toggleList]=usePanelOpen("studio-list");

  async function refresh(){
    try{
      const r=await fetch("/api/studio/list",{credentials:"same-origin"});
      const j=await readJson(r);
      if(r.ok){setFiles(j.files||[]);setUid(j.uid||"");}
      else setMsg({text:j.error||"Could not load your files.",ok:false});
    }catch(e){setMsg({text:friendlyError(e),ok:false});}
  }
  useEffect(()=>{setMsg({text:"",ok:true});refresh();},[]);

  // The size is remembered on this device. A failure just means the default.
  useEffect(()=>{
    let v=1;
    try{v=Number(localStorage.getItem(SIZE_KEY))||1}catch{}
    setSize(Math.min(3,Math.max(0.3,v)));
  },[]);
  function changeSize(v){
    setSize(v);
    try{localStorage.setItem(SIZE_KEY,String(v))}catch{}
  }

  // Keep the focused character on stage: if it was removed, focus the first one left.
  useEffect(()=>{if(!cast.includes(focus))setFocus(cast[0]||"");},[cast]); // eslint-disable-line react-hooks/exhaustive-deps

  // Character pictures: drawn once in the browser, then kept on this device so they show without redrawing.
  useEffect(()=>{
    let cancelled=false;
    (async()=>{
      for(const f of files){
        if(cancelled)return;
        if(!f.pathname.includes("/character/")||!/\.(glb|gltf)$/i.test(f.pathname))continue;
        const key="ul-thumb2:"+f.pathname;
        let src=null;
        try{src=localStorage.getItem(key)}catch{}
        if(!src){
          try{
            src=await renderCharacterThumb(`/api/studio/file?path=${encodeURIComponent(f.pathname)}`);
            try{localStorage.setItem(key,src)}catch{}
          }catch{src=null}
        }
        if(src&&!cancelled)setThumbs(t=>({...t,[f.pathname]:src}));
      }
    })();
    return()=>{cancelled=true};
  },[files]);

  const characters=useMemo(()=>files.filter(f=>f.pathname.includes("/character/")),[files]);
  const backgrounds=useMemo(()=>files.filter(f=>f.pathname.includes("/background/")),[files]);
  const list=tab==="character"?characters:backgrounds;
  const fileBy=p=>files.find(f=>f.pathname===p);
  const labelOf=f=>f?.name||pathName(f?.pathname||"");

  // Saves a name, voice or emote for one file and updates the list at once.
  async function saveMeta(path,patch){
    try{
      const r=await fetch("/api/studio/meta",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({path,...patch})});
      const j=await readJson(r);
      if(!r.ok)throw new Error(j.error||"Could not save that.");
      setFiles(fs=>fs.map(f=>f.pathname!==path?f:{
        ...f,
        ...("name" in patch?{name:j.saved.name||""}:{}),
        ...("voice" in patch?{voice:j.saved.voice||""}:{}),
        ...("emote" in patch?{emote:j.saved.emote||""}:{}),
      }));
    }catch(e){setMsg({text:friendlyError(e),ok:false});}
  }

  async function saveName(path){
    const text=editing?.text||"";
    setEditing(null);
    await saveMeta(path,{name:text});
  }

  async function removeFile(path){
    setMsg({text:"",ok:true});
    setArmed("");
    try{
      const r=await fetch("/api/studio/delete",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({path})});
      const j=await readJson(r);
      if(!r.ok)throw new Error(j.error||"Could not delete that file.");
      setCast(c=>c.filter(p=>p!==path));
      if(background===path)setBackground("");
      try{localStorage.removeItem("ul-thumb2:"+path)}catch{}
      setMsg({text:`${labelOf(fileBy(path))} was deleted.`,ok:true});
      await refresh();
    }catch(e){setMsg({text:friendlyError(e),ok:false});}
  }

  function toggleCast(path){
    if(cast.includes(path)){setCast(c=>c.filter(p=>p!==path));return;}
    if(cast.length>=MAX_CAST)return setMsg({text:`Up to ${MAX_CAST} characters on stage. Take one off first.`,ok:false});
    setCast(c=>[...c,path]);
    setFocus(path);
  }

  // A zip folder: every .glb (or image, for backgrounds) inside it is uploaded as its own item.
  async function addZip(file,role){
    if(file.size>300*1024*1024)return setMsg({text:"That zip is larger than 300 MB. Split it into smaller zips.",ok:false});
    setUploading(`Opening ${file.name}…`);
    try{
      const JSZip=await loadJSZip();
      const zip=await JSZip.loadAsync(file);
      const want=role==="character"?/\.glb$/i:/\.(glb|png|jpe?g|webp)$/i;
      const picks=Object.values(zip.files).filter(e=>{
        if(e.dir||e.name.startsWith("__MACOSX/"))return false;
        const base=e.name.split("/").pop();
        return base&&!base.startsWith(".")&&want.test(base);
      });
      if(!picks.length){
        setMsg({text:role==="character"?"No .glb model found in that zip. Export the character as .glb, then zip it again.":"No image or .glb found in that zip.",ok:false});
        return;
      }
      const mime=n=>{const l=n.toLowerCase();return l.endsWith(".glb")?"model/gltf-binary":l.endsWith(".png")?"image/png":l.endsWith(".webp")?"image/webp":"image/jpeg"};
      let added=0;
      for(const e of picks){
        const name=e.name.split("/").pop();
        setUploading(`Uploading ${name} (${added+1} of ${picks.length})…`);
        const blob=await e.async("blob");
        await upload(`studio/${uid}/${role}/${name}`,new Blob([blob],{type:mime(name)}),{access:"private",handleUploadUrl:"/api/studio/upload",contentType:mime(name)});
        added++;
      }
      setMsg({text:`Added ${added} file${added===1?"":"s"} from ${file.name}.`,ok:true});
      await refresh();
    }catch(e){setMsg({text:e.message||"Could not open that zip.",ok:false});}
    finally{setUploading("");}
  }

  async function addFile(file,role){
    setMsg({text:"",ok:true});
    if(!uid)return setMsg({text:"Still loading your account. Try again in a moment.",ok:false});
    if(file.size===0)return setMsg({text:"That file is empty. Save it to your phone's Downloads folder first, then choose it again.",ok:false});
    if(file.size>500*1024*1024)return setMsg({text:"That file is larger than 500 MB.",ok:false});
    const lower=file.name.toLowerCase();
    if(lower.endsWith(".zip"))return addZip(file,role);
    if(/\.(rar|7z)$/.test(lower))return setMsg({text:"Rar and 7z folders are not supported in Studio yet. Zip the folder and try again.",ok:false});
    const model=/\.(glb|gltf)$/.test(lower), image=/\.(png|jpe?g|webp)$/.test(lower);
    if(role==="character"&&!model)return setMsg({text:"A character must be a .glb or .gltf file.",ok:false});
    if(role==="background"&&!model&&!image)return setMsg({text:"A background must be an image, or a .glb/.gltf scene.",ok:false});
    setUploading(`Uploading ${file.name}…`);
    try{
      await upload(`studio/${uid}/${role}/${file.name}`,file,{access:"private",handleUploadUrl:"/api/studio/upload",contentType:file.type||"application/octet-stream"});
      setMsg({text:`${file.name} is in your ${role} inventory.`,ok:true});
      await refresh();
    }catch(e){setMsg({text:e.message||"Upload failed. Try again.",ok:false});}
    finally{setUploading("");}
  }

  // Ultron's preview of the focused character's voice and emote.
  const focusFile=fileBy(focus);
  const focusClips=clips[focus]||[];
  const emoteChoice=focusFile?.emote||"";
  const emoteOptions=[...new Set([...focusClips,...(emoteChoice?[emoteChoice]:[])])];

  function playEmote(){ if(focus)stageRef.current?.play(focus,emoteChoice||undefined); }
  function say(){
    const t=talk.trim();
    if(!focus||!t)return;
    stageRef.current?.say(focus,t);
    setTalk("");
  }

  // Lets Claude write the story text from the idea already in the box. The user can still edit it.
  async function askClaude(){
    setMsg({text:"",ok:true});
    setWriting(true);
    try{
      const r=await fetch("/api/studio/claude-story",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({idea:story,characters:cast.map(p=>labelOf(fileBy(p))),background:background?labelOf(fileBy(background)):""})});
      const j=await r.json();
      if(!r.ok)throw new Error(j.error||"Claude could not write the story.");
      setStory(j.story);
      setMsg({text:"Claude wrote the story. Edit it if you like, then render.",ok:true});
    }catch(e){setMsg({text:e.message,ok:false})}
    finally{setWriting(false)}
  }

  async function makeShort(){
    setMsg({text:"",ok:true});
    if(!cast.length||!background)return setMsg({text:"Put at least one character on stage and choose a background first.",ok:false});
    if(story.trim().length<10)return setMsg({text:"Write a short story idea of at least a few words.",ok:false});
    setBusy(true);
    try{
      const r=await fetch("/api/studio/render",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({characters:cast,background,story,scale:size})});
      const j=await readJson(r);
      setMsg(r.ok?{text:"Rendering started. Your Short will appear in the video library when it's ready.",ok:true}:{text:j.error||"Could not start the video.",ok:false});
    }catch(e){setMsg({text:friendlyError(e),ok:false});}
    finally{setBusy(false);}
  }

  return (
    <PanelGroup><main className="studio">
      <style>{CSS}</style>
      <div className="aurora"/>
      <div className="stars"/>
      <div className="wrap">
        <nav className="topnav">
          <a className="back" href="/"><Icon name="arrow-left" size={14}/> Ultron chat</a>
          <a className="back" href="/studio/videos"><Icon name="grid" size={14}/> Video library</a>
        </nav>
        <div className="head">
          <div>
            <h1 className="title">Ultron Studio</h1>
            <p className="sub">Put up to three characters on stage, choose a world, then make a Short.</p>
          </div>
          <label className="upload">
            + Add file
            <input type="file" accept="*/*" disabled={!!uploading}
              onChange={e=>{const f=e.target.files?.[0];if(f)addFile(f,tab);e.target.value="";}}/>
          </label>
        </div>

        <section className="glass" style={{padding:12}}>
          <div className="panelbar"><span className="sub">Stage</span><PanelToggle open={stageOpen} onToggle={toggleStage} name="stage"/></div>
          <div hidden={!stageOpen}>
          <StudioShowcase ref={stageRef} cast={cast} focus={focus} background={background} status={status}
            onStatus={setStatus} scale={size} onClips={(p,names)=>setClips(c=>({...c,[p]:names}))}/>

          {cast.length>0&&(
            <>
              <div className="castbar">
                {cast.map((p,i)=>(
                  <span key={p} className={`chip ${focus===p?"on":""}`}>
                    <button type="button" onClick={()=>setFocus(p)} style={{all:"unset",cursor:"pointer"}}>
                      {labelOf(fileBy(p))} <span className="pos">#{i+1}</span>
                    </button>
                    <button type="button" className="x" aria-label="Take off stage" onClick={()=>setCast(c=>c.filter(x=>x!==p))}><Icon name="x" size={12}/></button>
                  </span>
                ))}
              </div>

              {focus&&(
                <div className="stagectl">
                  <label className="sub">Voice for {labelOf(focusFile)}
                    <select className="sel" value={focusFile?.voice||DEFAULT_VOICE}
                      onChange={e=>saveMeta(focus,{voice:e.target.value})}>
                      {VOICES.map(v=><option key={v.id} value={v.id}>{v.label}</option>)}
                    </select>
                  </label>
                  <label className="sub">Emote
                    <select className="sel" value={emoteChoice} onChange={e=>saveMeta(focus,{emote:e.target.value})}>
                      <option value="">Random or tap to react</option>
                      {emoteOptions.map(n=><option key={n} value={n}>{n}</option>)}
                    </select>
                  </label>
                  <div className="talkrow" style={{gridColumn:"1/-1"}}>
                    <button type="button" className="minibtn" onClick={playEmote}><Icon name="play" size={14}/> Play emote</button>
                    <input className="field" maxLength={200} value={talk} placeholder="Type a line for this character to say"
                      onChange={e=>setTalk(e.target.value)} onKeyDown={e=>{if(e.key==="Enter")say();}}/>
                    <button type="button" className="minibtn" onClick={say} disabled={!talk.trim()}>Say</button>
                  </div>
                </div>
              )}
            </>
          )}

          {cast.length>0&&(
            <div className="sizebar">
              <span className="sub">Size</span>
              <input type="range" min="0.3" max="3" step="0.05" value={size} aria-label="Size of everyone on stage"
                onChange={e=>changeSize(Number(e.target.value))}/>
              <span className="sizeval">{size.toFixed(2)}×</span>
              <button type="button" className="sizereset" onClick={()=>changeSize(1)} disabled={size===1}>Reset</button>
            </div>
          )}
          </div>
        </section>

        <div className="tabs">
          <button className={`tab ${tab==="character"?"on":""}`} onClick={()=>setTab("character")}>Characters ({characters.length})</button>
          <button className={`tab ${tab==="background"?"on":""}`} onClick={()=>setTab("background")}>Backgrounds ({backgrounds.length})</button>
        </div>

        <section className="glass">
          <div className="panelbar"><span className="sub">{tab==="character"?"Characters":"Backgrounds"}</span><PanelToggle open={listOpen} onToggle={toggleList} name="list"/></div>
          <div hidden={!listOpen}>
          {uploading&&<div className="note" style={{padding:"12px 16px",color:"var(--cyan)"}}>{uploading}</div>}
          {list.length===0&&<div className="empty">No {tab==="character"?"characters":"backgrounds"} yet. Use “+ Add file” to upload one.</div>}
          <div className="grid">
            {list.map((f,i)=>{
              const isChar=tab==="character";
              const pos=cast.indexOf(f.pathname);
              const on=isChar?pos>=0:background===f.pathname;
              const pic=!isChar&&isImage(f.pathname);
              const renaming=editing?.path===f.pathname;
              return (
                <div key={f.pathname} className={`card ${on?"on":""}`} style={{animationDelay:`${i*60}ms`}}
                  onClick={()=>isChar?toggleCast(f.pathname):setBackground(f.pathname)}>
                  <div className="thumb">
                    {pic?<img alt="" src={`/api/studio/file?path=${encodeURIComponent(f.pathname)}`}/>
                      :thumbs[f.pathname]?<img alt="" src={thumbs[f.pathname]}/>
                      :(isChar?"3D":<Icon name="image" size={28}/>)}
                  </div>
                  {renaming?(
                    <div className="renamebox" onClick={e=>e.stopPropagation()}>
                      <input autoFocus maxLength={40} value={editing.text} aria-label="New name"
                        onChange={e=>setEditing({path:f.pathname,text:e.target.value})}
                        onKeyDown={e=>{if(e.key==="Enter")saveName(f.pathname);if(e.key==="Escape")setEditing(null);}}/>
                      <button type="button" onClick={()=>saveName(f.pathname)}>Save</button>
                    </div>
                  ):(
                    <div className="name">{labelOf(f)}</div>
                  )}
                  <div className="meta">
                    {(f.size/1048576).toFixed(1)} MB
                    {isChar&&pos>=0?<span className="badge"> · on stage #{pos+1}</span>:null}
                    {!isChar&&on?<span className="badge"> · in use</span>:null}
                  </div>
                  <div className="cardrow" onClick={e=>e.stopPropagation()}>
                    <button type="button" className="cardbtn ghost"
                      onClick={()=>setEditing({path:f.pathname,text:f.name||pathName(f.pathname)})}>Rename</button>
                    <button type="button" className={`cardbtn ${armed===f.pathname?"arm":""}`}
                      onClick={()=>{if(armed===f.pathname)removeFile(f.pathname);else setArmed(f.pathname);}}>
                      {armed===f.pathname?"Tap again":"Delete"}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
          </div>
        </section>

        <DailyVideoPanel />
        <ClaudePanel />
        <ClaudeDashboard />

        {openMake&&(
          <section className="glass make" style={{marginTop:18}}>
            <h3>Make a Short</h3>
            <p className="sub" style={{margin:"0 0 6px"}}>Uses the characters on stage and the background you picked. One Short per day.</p>
            <div className="row">
              <div>
                <div className="sub">Characters</div>
                <div className="name" style={{padding:"8px 0"}}>{cast.length?cast.map(p=>labelOf(fileBy(p))).join(", "):"None on stage"}</div>
              </div>
              <div>
                <div className="sub">Background</div>
                <div className="name" style={{padding:"8px 0"}}>{background?labelOf(fileBy(background)):"None selected"}</div>
              </div>
            </div>
            <textarea className="field" maxLength={600} value={story} onChange={e=>setStory(e.target.value)}
              placeholder="For example: a small robot walks through a forest and finds a glowing flower."/>
            <div style={{marginTop:12,display:"flex",gap:8,flexWrap:"wrap"}}>
              <button className="minibtn" onClick={askClaude} disabled={writing||busy} title="Claude writes the story from your idea">{writing?"Claude is writing…":"Claude writes the story"}</button>
              <button className="btn" onClick={makeShort} disabled={busy}>{busy?"Starting…":"Render the Short"}</button>
            </div>
          </section>
        )}
        {msg.text&&<div className={`note ${msg.ok?"ok":"bad"}`}>{msg.text}</div>}
      </div>

      <button className="fab" onClick={()=>setOpenMake(o=>!o)}>{openMake?"Hide Short maker":<><Icon name="sparkles" size={18}/> Make a Short</>}</button>
    </main></PanelGroup>
  );
}
