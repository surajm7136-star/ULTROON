"use client";
import {useEffect,useMemo,useState} from "react";
import StudioShowcase from "../../components/StudioShowcase";
import {upload} from "@vercel/blob/client";

const CSS=`
:root{--bg:#050812;--ink:#EEF3FF;--muted:#8FA0C4;--cyan:#3CC8FF;--amber:#FF9A3C;--glass:rgba(16,24,48,.55);--line:rgba(120,160,255,.18)}
*{box-sizing:border-box}
html,body{margin:0;background:var(--bg);color:var(--ink);font-family:Inter,system-ui,-apple-system,Segoe UI,Roboto,sans-serif}
.studio{position:relative;min-height:100vh;overflow-x:hidden;padding:20px 16px 120px}
.aurora{position:fixed;inset:-20%;z-index:0;pointer-events:none;background:
  radial-gradient(40% 40% at 20% 30%,rgba(60,200,255,.25),transparent 70%),
  radial-gradient(35% 35% at 80% 20%,rgba(255,154,60,.22),transparent 70%),
  radial-gradient(45% 45% at 50% 90%,rgba(140,80,255,.22),transparent 70%);
  filter:blur(30px);animation:drift 18s ease-in-out infinite alternate}
@keyframes drift{0%{transform:translate3d(-2%,0,0) scale(1)}100%{transform:translate3d(3%,-2%,0) scale(1.06)}}
.stars{position:fixed;inset:0;z-index:0;pointer-events:none;opacity:.55;background-image:radial-gradient(1px 1px at 10% 20%,#fff,transparent),radial-gradient(1px 1px at 70% 60%,#9fd8ff,transparent),radial-gradient(1.5px 1.5px at 40% 80%,#fff,transparent),radial-gradient(1px 1px at 90% 10%,#ffd6a6,transparent);background-size:300px 300px;animation:twinkle 6s ease-in-out infinite alternate}
@keyframes twinkle{from{opacity:.35}to{opacity:.75}}
.wrap{position:relative;z-index:1;max-width:980px;margin:0 auto}
.head{display:flex;justify-content:space-between;align-items:flex-end;gap:12px;margin:8px 0 18px;animation:rise .7s ease both}
.title{font-size:28px;font-weight:800;letter-spacing:.2px;margin:0;background:linear-gradient(90deg,#fff,var(--cyan),var(--amber));-webkit-background-clip:text;background-clip:text;color:transparent;background-size:200% 100%;animation:shine 6s linear infinite}
@keyframes shine{to{background-position:200% 0}}
.sub{margin:4px 0 0;color:var(--muted);font-size:14px}
.glass{background:var(--glass);border:1px solid var(--line);border-radius:22px;backdrop-filter:blur(18px) saturate(140%);-webkit-backdrop-filter:blur(18px) saturate(140%);box-shadow:0 20px 60px rgba(0,0,0,.45),inset 0 1px 0 rgba(255,255,255,.06);animation:rise .8s ease both}
@keyframes rise{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:none}}
.showcase{position:relative;height:min(62vh,560px);border-radius:22px;overflow:hidden;background:radial-gradient(60% 60% at 50% 40%,rgba(60,200,255,.18),transparent 70%),linear-gradient(180deg,#0b1430,#050812)}
.showcase-canvas{position:absolute;inset:0}
.showcase-canvas canvas{width:100%!important;height:100%!important;display:block;cursor:grab}
.showcase-hint{position:absolute;left:12px;bottom:12px;font-size:12px;color:var(--muted);background:rgba(5,8,18,.6);padding:6px 10px;border-radius:999px;border:1px solid var(--line)}
.showcase-status{position:absolute;right:12px;top:12px;font-size:12px;color:#FFD9B0;background:rgba(255,154,60,.12);padding:6px 10px;border-radius:999px;border:1px solid rgba(255,154,60,.3)}
.tabs{display:flex;gap:8px;margin:22px 0 12px;flex-wrap:wrap}
.tab{padding:10px 16px;border-radius:999px;border:1px solid var(--line);background:rgba(255,255,255,.03);color:var(--ink);cursor:pointer;font-weight:600;transition:transform .2s,box-shadow .2s,background .2s}
.tab:hover{transform:translateY(-2px);box-shadow:0 0 22px rgba(60,200,255,.25)}
.tab.on{background:linear-gradient(90deg,rgba(60,200,255,.35),rgba(255,154,60,.3));box-shadow:0 0 26px rgba(60,200,255,.35)}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:14px;padding:14px}
.card{position:relative;border-radius:18px;padding:12px;cursor:pointer;background:rgba(255,255,255,.03);border:1px solid var(--line);transition:transform .25s,box-shadow .25s,border-color .25s;animation:rise .6s ease both;overflow:hidden}
.card:hover{transform:translateY(-4px);border-color:rgba(60,200,255,.6);box-shadow:0 14px 40px rgba(60,200,255,.18)}
.card.on{border-color:var(--amber);box-shadow:0 0 0 1px var(--amber),0 0 30px rgba(255,154,60,.35)}
.thumb{height:110px;border-radius:12px;display:grid;place-items:center;background:linear-gradient(135deg,rgba(60,200,255,.18),rgba(255,154,60,.12));font-size:34px;font-weight:800;color:rgba(255,255,255,.85);overflow:hidden}
.thumb img{width:100%;height:100%;object-fit:cover}
.name{margin:10px 2px 0;font-size:13px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.meta{margin:2px;font-size:11px;color:var(--muted)}
.empty{padding:26px;color:var(--muted);text-align:center;font-size:14px}
.make{margin-top:18px;padding:18px}
.make h3{margin:0 0 4px;font-size:17px}
.field{width:100%;margin-top:8px;padding:12px 14px;border-radius:14px;border:1px solid var(--line);background:rgba(5,8,18,.7);color:var(--ink);font-size:14px;outline:none;transition:border-color .2s,box-shadow .2s}
.field:focus{border-color:var(--cyan);box-shadow:0 0 0 3px rgba(60,200,255,.18)}
textarea.field{min-height:90px;resize:vertical}
.row{display:grid;grid-template-columns:1fr 1fr;gap:10px}
@media (max-width:600px){.row{grid-template-columns:1fr}.title{font-size:23px}}
.btn{position:relative;display:inline-flex;align-items:center;justify-content:center;gap:8px;padding:14px 22px;border-radius:16px;border:1px solid rgba(255,255,255,.18);color:#111;font-weight:800;font-size:15px;cursor:pointer;background:linear-gradient(90deg,var(--cyan),#8ee8ff 45%,var(--amber));box-shadow:0 10px 30px rgba(60,200,255,.35),0 0 0 0 rgba(60,200,255,.6);animation:pulse 2.8s ease-in-out infinite;transition:transform .2s}
.btn:hover{transform:translateY(-3px) scale(1.01)}
.btn:disabled{opacity:.55;cursor:not-allowed;animation:none}
@keyframes pulse{0%,100%{box-shadow:0 10px 30px rgba(60,200,255,.35),0 0 0 0 rgba(60,200,255,.5)}50%{box-shadow:0 14px 44px rgba(255,154,60,.35),0 0 0 10px rgba(60,200,255,0)}}
.fab{position:fixed;right:18px;bottom:22px;z-index:5;padding:14px 20px;border-radius:999px;border:1px solid rgba(255,255,255,.2);background:rgba(16,24,48,.6);color:var(--ink);font-weight:700;cursor:pointer;backdrop-filter:blur(14px);box-shadow:0 0 30px rgba(60,200,255,.35);animation:float 4s ease-in-out infinite;transition:box-shadow .2s}
.fab:hover{box-shadow:0 0 44px rgba(255,154,60,.45)}
@keyframes float{0%,100%{transform:translateY(0)}50%{transform:translateY(-6px)}}
.note{font-size:13px;margin-top:10px}
.ok{color:#7CE38B}.bad{color:#FF8A8A}
.upload{display:inline-flex;align-items:center;gap:8px;padding:10px 14px;border-radius:14px;border:1px dashed rgba(60,200,255,.5);color:var(--cyan);cursor:pointer;font-weight:600;font-size:14px;transition:background .2s,box-shadow .2s}
.upload:hover{background:rgba(60,200,255,.08);box-shadow:0 0 22px rgba(60,200,255,.25)}
.upload input{display:none}
`;

const pathName=p=>p.replace(/^studio\/[^/]+\/(character|background)\//,"");
const isImage=p=>/\.(png|jpe?g|webp)$/i.test(p);

export default function StudioPage(){
  const [files,setFiles]=useState([]);
  const [uid,setUid]=useState("");
  const [tab,setTab]=useState("character");
  const [character,setCharacter]=useState("");
  const [background,setBackground]=useState("");
  const [story,setStory]=useState("");
  const [status,setStatus]=useState("");
  const [msg,setMsg]=useState({text:"",ok:true});
  const [busy,setBusy]=useState(false);
  const [uploading,setUploading]=useState("");
  const [openMake,setOpenMake]=useState(false);

  async function refresh(){
    try{
      const r=await fetch("/api/studio/list",{credentials:"same-origin"});
      const j=await r.json();
      if(r.ok){setFiles(j.files||[]);setUid(j.uid||"");}
      else setMsg({text:j.error||"Could not load your files.",ok:false});
    }catch{setMsg({text:"Could not load your files. Check your connection.",ok:false});}
  }
  useEffect(()=>{refresh()},[]);

  const characters=useMemo(()=>files.filter(f=>f.pathname.includes("/character/")),[files]);
  const backgrounds=useMemo(()=>files.filter(f=>f.pathname.includes("/background/")),[files]);
  const list=tab==="character"?characters:backgrounds;

  async function addFile(file,role){
    setMsg({text:"",ok:true});
    if(!uid)return setMsg({text:"Still loading your account. Try again in a moment.",ok:false});
    if(file.size===0)return setMsg({text:"That file is empty. Save it to your phone's Downloads folder first, then choose it again.",ok:false});
    if(file.size>500*1024*1024)return setMsg({text:"That file is larger than 500 MB.",ok:false});
    setUploading(`Uploading ${file.name}…`);
    try{
      await upload(`studio/${uid}/${role}/${file.name}`,file,{access:"private",handleUploadUrl:"/api/studio/upload",contentType:file.type||"application/octet-stream"});
      setMsg({text:`${file.name} is in your ${role} inventory.`,ok:true});
      await refresh();
    }catch(e){setMsg({text:e.message||"Upload failed. Try again.",ok:false});}
    finally{setUploading("");}
  }

  async function makeShort(){
    setMsg({text:"",ok:true});
    if(!character||!background)return setMsg({text:"Choose a character and a background first.",ok:false});
    if(story.trim().length<10)return setMsg({text:"Write a short story idea of at least a few words.",ok:false});
    setBusy(true);
    try{
      const r=await fetch("/api/studio/render",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({character,background,story})});
      const j=await r.json();
      setMsg(r.ok?{text:"Rendering started. Your private Short will appear in YouTube Studio when it's ready.",ok:true}:{text:j.error||"Could not start the video.",ok:false});
    }catch{setMsg({text:"Could not start the video. Check your connection.",ok:false});}
    finally{setBusy(false);}
  }

  return (
    <main className="studio">
      <style>{CSS}</style>
      <div className="aurora"/>
      <div className="stars"/>
      <div className="wrap">
        <div className="head">
          <div>
            <h1 className="title">Ultron Studio</h1>
            <p className="sub">Place your characters on stage, choose a world, then make a Short.</p>
          </div>
          <label className="upload">
            + Add file
            <input type="file" accept="*/*" disabled={!!uploading}
              onChange={e=>{const f=e.target.files?.[0];if(f)addFile(f,tab);e.target.value="";}}/>
          </label>
        </div>

        <section className="glass" style={{padding:12}}>
          <StudioShowcase character={character} background={background} status={status} onStatus={setStatus}/>
        </section>

        <div className="tabs">
          <button className={`tab ${tab==="character"?"on":""}`} onClick={()=>setTab("character")}>Characters ({characters.length})</button>
          <button className={`tab ${tab==="background"?"on":""}`} onClick={()=>setTab("background")}>Backgrounds ({backgrounds.length})</button>
        </div>

        <section className="glass">
          {uploading&&<div className="note" style={{padding:"12px 16px",color:"#3CC8FF"}}>{uploading}</div>}
          {list.length===0&&<div className="empty">No {tab==="character"?"characters":"backgrounds"} yet. Use “+ Add file” to upload one.</div>}
          <div className="grid">
            {list.map((f,i)=>{
              const on=(tab==="character"?character:background)===f.pathname;
              const pic=!(tab==="character")&&isImage(f.pathname);
              return (
                <div key={f.pathname} className={`card ${on?"on":""}`} style={{animationDelay:`${i*60}ms`}}
                  onClick={()=>tab==="character"?setCharacter(f.pathname):setBackground(f.pathname)}>
                  <div className="thumb">
                    {pic?<img alt="" src={`/api/studio/file?path=${encodeURIComponent(f.pathname)}`}/>:(tab==="character"?"3D":"🌌")}
                  </div>
                  <div className="name">{pathName(f.pathname)}</div>
                  <div className="meta">{(f.size/1048576).toFixed(1)} MB{on?" · on stage":""}</div>
                </div>
              );
            })}
          </div>
        </section>

        {openMake&&(
          <section className="glass make" style={{marginTop:18}}>
            <h3>Make a Short</h3>
            <p className="sub" style={{margin:"0 0 6px"}}>Uses the character and background you picked on stage. One Short per day.</p>
            <div className="row">
              <div>
                <div className="sub">Character</div>
                <div className="name" style={{padding:"8px 0"}}>{character?pathName(character):"None selected"}</div>
              </div>
              <div>
                <div className="sub">Background</div>
                <div className="name" style={{padding:"8px 0"}}>{background?pathName(background):"None selected"}</div>
              </div>
            </div>
            <textarea className="field" maxLength={600} value={story} onChange={e=>setStory(e.target.value)}
              placeholder="For example: a small robot walks through a forest and finds a glowing flower."/>
            <div style={{marginTop:12}}>
              <button className="btn" onClick={makeShort} disabled={busy}>{busy?"Starting…":"Render the Short"}</button>
            </div>
          </section>
        )}
        {msg.text&&<div className={`note ${msg.ok?"ok":"bad"}`}>{msg.text}</div>}
      </div>

      <button className="fab" onClick={()=>setOpenMake(o=>!o)}>{openMake?"Hide Short maker":"✦ Make a Short"}</button>
    </main>
  );
}
