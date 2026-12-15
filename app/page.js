"use client";
import {useState,useEffect,useRef} from "react";
import {PanelGroup,usePanelOpen,PanelToggle} from "../components/Panel";
import {Icon} from "../components/Icon";
import {runDevice} from "../lib/device";
import {readJson,friendlyError} from "../lib/client";
import UploadPanel from "../components/UploadPanel";
import StudioPanel from "../components/StudioPanel";
import {upload} from "@vercel/blob/client";
const ticks=[...Array(72)].map((_,i)=>i);
const EQ=[...Array(28)].map((_,i)=>i);
const NODES=[0,45,90,135,180,225,270,315];
// Point on the orb at radius r and angle a (0 is straight up).
const polar=(r,a)=>{const t=(a-90)*Math.PI/180;return[(200+r*Math.cos(t)).toFixed(1),(200+r*Math.sin(t)).toFixed(1)]};
const fmt=s=>{const d=new Date(s);return isNaN(d)?s:d.toLocaleString("en-IN",{timeZone:"Asia/Kolkata",weekday:"short",day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"})};
const chips=[["Daily briefing","Give me my daily briefing: today's events, how my channel did this week, and unanswered comments."],["Channel stats","How did my channel do this week?"],["Reply to comments","Draft replies to my latest unanswered comments."]];
const CATS=[["General","#22D3EE"],["Channel","#F59E0B"],["Calendar","#7DD3FC"],["Device","#A78BFA"],["Memory","#5EEAD4"]];
const MENU_LABEL={ask:"Ask Ultron (voice)",approvals:"Open Ultron",web:"Open web chat",hide:"Hide orb"};
const MENU_ICON={ask:"mic",approvals:"check",web:"globe",hide:"power"};
const catColor=c=>(CATS.find(x=>x[0]===c)||CATS[0])[1];
/** Sorts a command into a category by its words. Used for the history grouping only. */
function categorize(q){
  const s=q.toLowerCase();
  if(/remember|memory|my channel is|save that/.test(s))return "Memory";
  if(/youtube|channel|video|views?|subscriber|comment|analytic|reply/.test(s))return "Channel";
  if(/calendar|schedule|event|meeting|agenda|briefing|today|tomorrow|remind/.test(s))return "Calendar";
  if(/flashlight|ring|volume|do not disturb|dnd|alarm|timer|dial|call|text|whatsapp|maps|open|vibrate/.test(s))return "Device";
  return "General";
}
const ago=t=>{const m=Math.round((Date.now()-t)/60000);return m<1?"just now":m<60?m+" min ago":m<1440?Math.round(m/60)+" h ago":new Date(t).toLocaleDateString("en-IN",{day:"numeric",month:"short"})};
function Toggle({on,onChange,label,disabled}){
  return <button type="button" role="switch" aria-checked={!!on} aria-label={label} disabled={disabled} onClick={()=>onChange(!on)} className={"ul-toggle"+(on?" on":"")}><span/></button>;
}
function Row({icon,title,hint,children}){
  return <div className="ul-row">
    <div className="ul-row-main">{icon&&<span className="ul-ico"><Icon name={icon} size={18}/></span>}<div style={{minWidth:0}}><b>{title}</b>{hint&&<span className="ul-hint">{hint}</span>}</div></div>
    <div className="ul-row-x">{children}</div>
  </div>;
}
function Card({title,action,tag,children,id}){
  const key=id||title||"card";
  const [open,toggle]=usePanelOpen(key);
  const header=title||action||tag;
  return <section id={id} className="ul-card ul-fade">
    {header&&<div className={"ul-head"+(title?" ul-head-tog":"")} role={title?"button":undefined} tabIndex={title?0:undefined}
      aria-expanded={title?open:undefined} onClick={title?toggle:undefined}
      onKeyDown={title?(e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();toggle()}}):undefined}>
      {title&&<h3 className="ul-h">{title}</h3>}
      <span style={{display:"contents"}} onClick={e=>e.stopPropagation()}>{action}</span>
      {tag&&<span className="ul-idx">{tag}</span>}
      {title&&<span className="ul-chev" aria-hidden="true"><Icon name={open?"chevron-up":"chevron-down"} size={16}/></span>}
    </div>}
    <div hidden={!open}>{children}</div>
  </section>;
}

const MAX_FILE=25*1024*1024;
const MAX_INLINE=9*1024*1024;
const TEXT_EXT=/\.(txt|md|markdown|csv|tsv|json|xml|yaml|yml|log|ini|cfg|conf|html?|css|js|jsx|ts|tsx|py|java|c|cpp|h|cs|go|rs|rb|php|sql|sh|ps1|bat|toml|env)$/i;
const ARCHIVE_EXT=/\.(zip|rar|7z|tar|gz|tgz|bz2|xz)$/i;

function fmtSize(n){return n<1024?n+" B":n<1048576?(n/1024).toFixed(1)+" KB":(n/1048576).toFixed(1)+" MB"}

// Names the file type from its first bytes, so a file with a wrong or missing extension is still recognised.
function sniff(bytes){
  const hex=[...bytes.slice(0,8)].map(b=>b.toString(16).padStart(2,"0")).join("");
  if(hex.startsWith("504b0304"))return "ZIP archive";
  if(hex.startsWith("526172211a07"))return "RAR archive";
  if(hex.startsWith("377abcaf271c"))return "7z archive";
  if(hex.startsWith("1f8b"))return "gzip archive";
  if(hex.startsWith("89504e47"))return "PNG image";
  if(hex.startsWith("ffd8ff"))return "JPEG image";
  if(hex.startsWith("25504446"))return "PDF document";
  return "binary data";
}

// Keeps readable text runs from a binary file (for example a Windows .blg performance log).
function printableStrings(bytes){
  const out=[];let cur="";
  for(const b of bytes){
    if(b>=32&&b<127)cur+=String.fromCharCode(b);
    else{if(cur.length>=6)out.push(cur);cur="";}
    if(out.length>400)break;
  }
  if(cur.length>=6&&out.length<=400)out.push(cur);
  return out.join("\n").slice(0,4000);
}

function toBase64(file){
  return new Promise((resolve,reject)=>{
    const fr=new FileReader();
    fr.onload=()=>resolve(String(fr.result).split(",")[1]||"");
    fr.onerror=()=>reject(new Error("Could not read "+file.name));
    fr.readAsDataURL(file);
  });
}

// Reads one picked file into the form the chat sends: text, inline image/PDF, archive note, or binary strings.
async function readAttachment(file){
  if(file.size===0)throw new Error(`${file.name} is empty. Save it to your phone's Downloads folder first, then attach it again.`);
  if(file.size>MAX_FILE)throw new Error(`${file.name} is larger than 25 MB.`);
  const name=file.name, mime=file.type||"";
  if(mime.startsWith("image/")||mime==="application/pdf"){
    if(file.size>MAX_INLINE)throw new Error(`${name} is larger than 9 MB for images and PDFs.`);
    const data=await toBase64(file);
    return {name,size:file.size,mime:mime||"application/pdf",kind:"inline",data,label:mime==="application/pdf"?"PDF":"Image"};
  }
  if(/\.zip$/i.test(name))return readZip(file);
  if(/\.(tar|tgz|tar\.gz)$/i.test(name))return readTar(file);
  if(ARCHIVE_EXT.test(name))return startExtraction(file);
  if(TEXT_EXT.test(name)||mime.startsWith("text/")||mime==="application/json"||mime==="application/xml"){
    const text=await file.slice(0,200000).text();
    return {name,size:file.size,mime,kind:"text",text,label:"Text"};
  }
  const bytes=new Uint8Array(await file.slice(0,2*1048576).arrayBuffer());
  return {name,size:file.size,mime,kind:"binary",label:sniff(bytes),text:printableStrings(bytes)};
}

// ---- archives: zip and tar are opened in the browser; their text files go to Ultron with the listing ----
const ARCHIVE_TEXT_MAX=150000;   // characters of file text sent per archive
const ARCHIVE_LIST_MAX=400;      // entries listed per archive
const ARCHIVE_FILE_MAX=200000;   // bytes read per text file
let jszipLoad=null;
function loadJSZip(){
  if(window.JSZip)return Promise.resolve(window.JSZip);
  if(!jszipLoad)jszipLoad=new Promise((res,rej)=>{
    const sc=document.createElement("script");
    sc.src="https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js";
    sc.onload=()=>window.JSZip?res(window.JSZip):(jszipLoad=null,rej(new Error("The zip reader did not load. Check your connection.")));
    sc.onerror=()=>{jszipLoad=null;rej(new Error("The zip reader did not load. Check your connection."))};
    document.head.appendChild(sc);
  });
  return jszipLoad;
}
const looksText=(name,bytes)=>TEXT_EXT.test(name)&&!bytes.subarray(0,1000).includes(0);
const isDirName=n=>n.endsWith("/");

// Builds the text sent to Ultron: a listing of every entry, then the contents of the readable text files.
function archiveText(name,size,label,entries){
  const files=entries.filter(e=>!e.dir), folders=entries.filter(e=>e.dir).length;
  const lines=[`[Archive: ${name} (${fmtSize(size)}, ${label}). ${files.length} file${files.length===1?"":"s"}, ${folders} folder${folders===1?"":"s"}.]`,"","Contents:"];
  for(const e of entries.slice(0,ARCHIVE_LIST_MAX))lines.push(`  ${e.name}${e.dir?"/":""}${e.size!=null&&!e.dir?` (${fmtSize(e.size)})`:""}`);
  if(entries.length>ARCHIVE_LIST_MAX)lines.push(`  …and ${entries.length-ARCHIVE_LIST_MAX} more entries not listed.`);
  let budget=ARCHIVE_TEXT_MAX, shown=0;
  for(const e of entries){
    if(e.dir||!e.text)continue;
    if(budget<=0){lines.push("\n[More text files were not included: the archive text limit was reached.]");break}
    const t=e.text.slice(0,Math.min(budget,ARCHIVE_FILE_MAX));
    budget-=t.length;shown++;
    lines.push(`\n--- ${e.name} ---\n${t}${e.text.length>t.length?"\n[This file was cut short.]":""}`);
  }
  if(!shown)lines.push("\n[No readable text files in this archive. Only the listing is included.]");
  return lines.join("\n");
}

async function readZip(file){
  const JSZipLib=await loadJSZip();
  let zip;
  try{zip=await JSZipLib.loadAsync(file)}catch{throw new Error(`${file.name} could not be opened. It may be damaged or password-protected.`)}
  const entries=[];
  for(const [path,entry] of Object.entries(zip.files)){
    if(entry.dir||isDirName(path)){entries.push({name:path.replace(/\/$/,""),dir:true});continue}
    const size=entry._data?.uncompressedSize??null;
    let text=null;
    if(TEXT_EXT.test(path)){
      try{
        const bytes=await entry.async("uint8array");
        if(!bytes.subarray(0,1000).includes(0))text=new TextDecoder().decode(bytes.subarray(0,ARCHIVE_FILE_MAX));
      }catch{text=null}
    }
    entries.push({name:path,size,text});
  }
  const text=archiveText(file.name,file.size,"ZIP",entries);
  return {name:file.name,size:file.size,mime:"application/zip",kind:"text",label:`Archive · ZIP · ${entries.filter(e=>!e.dir).length} files`,text};
}

// Reads the classic tar format (ustar and gnu names). Gzip-compressed tar is unpacked first.
function parseTar(bytes){
  const out=[];let off=0;const dec=new TextDecoder();
  const field=(h,a,b)=>dec.decode(h.subarray(a,b)).replace(/\0[\s\S]*$/,"");
  while(off+512<=bytes.length){
    const h=bytes.subarray(off,off+512);
    if(h.every(b=>b===0))break;
    let name=field(h,0,100);
    const prefix=field(h,345,500);
    if(prefix)name=prefix+"/"+name;
    const size=parseInt(field(h,124,136).trim()||"0",8)||0;
    const type=String.fromCharCode(h[156]||48);
    out.push({name,size,type,data:bytes.subarray(off+512,off+512+size)});
    off+=512+Math.ceil(size/512)*512;
  }
  return out;
}
async function gunzip(bytes){
  if(typeof DecompressionStream==="undefined")throw new Error("This browser cannot open .tar.gz files. Attach the .tar file instead.");
  const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
async function readTar(file){
  let bytes=new Uint8Array(await file.arrayBuffer());
  const gz=/\.(tgz|tar\.gz)$/i.test(file.name)||(bytes[0]===0x1f&&bytes[1]===0x8b);
  if(gz)bytes=await gunzip(bytes);
  const raw=parseTar(bytes);
  if(!raw.length)throw new Error(`${file.name} does not look like a tar archive.`);
  const entries=raw.filter(e=>e.type!=="x"&&e.type!=="g").map(e=>{
    const dir=e.type==="5"||isDirName(e.name);
    const text=!dir&&(TEXT_EXT.test(e.name)||e.type==="0")&&looksText(e.name,e.data)?new TextDecoder().decode(e.data.subarray(0,ARCHIVE_FILE_MAX)):null;
    return {name:e.name.replace(/\/$/,""),dir,size:e.size,text};
  });
  const text=archiveText(file.name,file.size,gz?"gzipped TAR":"TAR",entries);
  return {name:file.name,size:file.size,mime:"application/x-tar",kind:"text",label:`Archive · TAR · ${entries.filter(e=>!e.dir).length} files`,text};
}

// rar, 7z and other archives: uploaded privately, then extracted by a worker. The chat waits for the result before sending.
async function startExtraction(file){
  const me=await fetch("/api/auth/me",{credentials:"same-origin"}).then(r=>r.ok?r.json():null).catch(()=>null);
  const uid=me?.user?.uid;
  if(!uid)throw new Error("Sign in to open this archive.");
  const kindLabel=sniff(new Uint8Array(await file.slice(0,8).arrayBuffer()));
  const blob=await upload(`archives/${uid}/${file.name}`,file,{access:"private",handleUploadUrl:"/api/studio/upload",contentType:"application/octet-stream"});
  const r=await fetch("/api/archives/start",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({path:blob.pathname,name:file.name})});
  const d=await readJson(r);
  if(!r.ok)throw new Error(d.error||"Could not start extracting the archive.");
  return {name:file.name,size:file.size,mime:file.type||"",kind:"pending",jobId:d.id,archiveLabel:kindLabel,label:kindLabel+" · extracting…"};
}

// Time-of-day greeting for the welcome line on the home screen.
function greeting(){
  const h=new Date().getHours();
  return h<12?"Good morning":h<17?"Good afternoon":"Good evening";
}

export default function Home(){
  // The greeting is set after mount, so the server and the browser never disagree about the time of day.
  const [hello,setHello]=useState("Welcome");
  useEffect(()=>{setHello(greeting())},[]);
  const [copied,setCopied]=useState("");
  const threadEnd=useRef(null);
  // The newest message stays in view while the conversation is open.
  async function copyReply(id,text){
    try{await navigator.clipboard.writeText(text);setCopied(id)}catch{setCopied("fail:"+id)}
    setTimeout(()=>setCopied(c=>c===id||c==="fail:"+id?"":c),1600);
  }
  const [user,setUser]=useState(null),[authChecked,setAuthChecked]=useState(false),[delArm,setDelArm]=useState(false),[state,setState]=useState("idle"),[cap,setCap]=useState("Tap the orb or type a command."),[txt,setTxt]=useState("");
  const [mems,setMems]=useState([]),[mi,setMi]=useState(""),[muted,setMuted]=useState(false),[wake,setWake]=useState(false);
  const [view,setView]=useState("home"),[history,setHistory]=useState([]),[filter,setFilter]=useState(""),[menu,setMenu]=useState("");
  useEffect(()=>{if(view==="chat")threadEnd.current?.scrollIntoView?.({block:"end",behavior:"smooth"})},[history.length,state,view]);
  // Unread replies: the Chat badge counts replies that arrived since the chat was last opened.
  const [seenAt,setSeenAt]=useState(null);
  useEffect(()=>{let v=null;try{v=Number(localStorage.getItem("ul-seen"))||null}catch{}setSeenAt(v||Date.now())},[]);
  useEffect(()=>{if(view==="chat"&&seenAt!=null){const n=Date.now();setSeenAt(n);try{localStorage.setItem("ul-seen",String(n))}catch{}}},[view]); // eslint-disable-line react-hooks/exhaustive-deps
  // Notifications: dismissed ids and the time the list was last opened.
  const [dismissed,setDismissed]=useState([]);
  const [notesSeen,setNotesSeen]=useState(0);
  useEffect(()=>{try{setDismissed(JSON.parse(localStorage.getItem("ul-dismissed")||"[]")||[])}catch{}try{setNotesSeen(Number(localStorage.getItem("ul-notes-seen"))||Date.now())}catch{setNotesSeen(Date.now())}},[]);
  function dismissNote(id){const n=[...dismissed,id].slice(-100);setDismissed(n);try{localStorage.setItem("ul-dismissed",JSON.stringify(n))}catch{}}
  function restoreNotes(){setDismissed([]);try{localStorage.removeItem("ul-dismissed")}catch{}}
  function toggleNotes(){
    const open=menu!=="notif";
    setMenu(open?"notif":"");
    if(open){const n=Date.now();setNotesSeen(n);try{localStorage.setItem("ul-notes-seen",String(n))}catch{}}
  }
  const [showUpload,setShowUpload]=useState(false);
  const [files,setFiles]=useState([]),[fileNote,setFileNote]=useState("");
  async function addFiles(list){
    setFileNote("");
    const picked=Array.from(list||[]);
    const room=8-files.length;
    if(picked.length>room&&room>=0)setFileNote(`You can attach up to 8 files at a time. Only the first ${Math.max(room,0)} were added.`);
    for(const f of picked.slice(0,Math.max(room,0))){
      try{const a=await readAttachment(f);setFiles(cur=>[...cur,a])}catch(e){setFileNote(e.message)}
    }
  }
  const [showStudio,setShowStudio]=useState(false);
  const [name,setName]=useState(""),[nameIn,setNameIn]=useState("");
  const [dash,setDash]=useState({loading:false,google:null,channel:"",videos:[],events:[],error:""});
  const [stores,setStores]=useState({loading:false,status:"",list:[],error:""});
  const [inApp,setInApp]=useState(false),[voice,setVoice]=useState({enrolled:false,name:"",samples:0}),[spk,setSpk]=useState(null),[vn,setVn]=useState(""),[vmsg,setVmsg]=useState("");
  const [nat,setNat]=useState(null),[menuCfg,setMenuCfg]=useState([]);
  const [vsel,setVsel]=useState({kind:"auto",id:"",name:""}),[cloud,setCloud]=useState({loading:false,status:"",list:[],error:""}),[phoneVoices,setPhoneVoices]=useState([]),[voiceMsg,setVoiceMsg]=useState("");
  const hist=useRef([]),audio=useRef(null),askRef=useRef(),listenRef=useRef(),lastReply=useRef("");
  const inputRef=useRef(null),sendRef=useRef(null);

  // ---- storage (browser convenience; every access is guarded) ----
  // Memories live on the server, in the signed-in user's account.
  const saveMems=m=>{setMems(m);fetch("/api/memories",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({memories:m})}).catch(()=>{})};
  async function loadMemories(){try{const r=await fetch("/api/memories");if(r.ok){const d=await r.json();setMems(d.memories||[])}}catch{}}
  function addHistory(q,reply,actions){
    const e={id:Date.now(),q,reply,cat:categorize(q),t:Date.now(),actions};
    setHistory(h=>{const n=[e,...h].slice(0,200);try{localStorage.setItem("uh",JSON.stringify(n))}catch{}return n});
  }
  function clearHistory(){setHistory([]);hist.current=[];lastReply.current="";try{localStorage.removeItem("uh")}catch{}}
  function exportHistory(){
    const b=new Blob([JSON.stringify(history,null,2)],{type:"application/json"});
    const u=URL.createObjectURL(b);const a=document.createElement("a");a.href=u;a.download="ultron-history.json";a.click();
    setTimeout(()=>URL.revokeObjectURL(u),1000);
  }
  function saveName(){const n=nameIn.trim();if(!n)return;try{localStorage.setItem("uname",n)}catch{}setName(n);setNameIn("")}
  function toggleWake(){const v=!wake;setWake(v);try{localStorage.setItem("uw",v?"1":"0")}catch{}}
  async function signOut(){
    try{await fetch("/api/auth/logout",{method:"POST"})}catch{}
    try{localStorage.removeItem("utoken")}catch{}
    try{window.UltronNative?.setAssistant?.("","[]","auto","")}catch{}
    setUser(null);setMenu("");setMems([]);setDelArm(false);
    setDash({loading:false,google:null,channel:"",videos:[],events:[],error:"Signed out. Sign in with Google in Settings."});
  }
  // Deleting takes two taps, so it cannot happen by accident. (Browser confirm boxes do not show in every app view.)
  async function deleteAccount(){
    if(!delArm){setDelArm(true);setCap("Tap Delete again to remove your account for good.");return}
    setDelArm(false);
    try{
      const r=await fetch("/api/auth/delete",{method:"POST",body:JSON.stringify({confirm:"DELETE"})});
      const dd=await readJson(r);
      if(!r.ok)throw new Error(dd.error||"Could not delete");
      await signOut();
    }catch(e){setCap("Could not delete your account: "+friendlyError(e))}
  }
  function chooseVoice(v){
    setVsel(v);setVoiceMsg("");
    try{localStorage.setItem("uvoice",JSON.stringify(v))}catch{}
    if(inApp)window.UltronSpeech?.setPhoneVoice?.(v.kind==="phone"?v.name||"":"");
  }

  // ---- app bridges (only present inside the Ultron Android app) ----
  function refreshVoice(){try{const s=JSON.parse(window.UltronSpeech?.voiceStatus?.()||"{}");setVoice({enrolled:!!s.enrolled,name:s.name||"",samples:s.samples||0})}catch{}}
  function refreshNative(){
    try{const s=JSON.parse(window.UltronNative?.status?.()||"null");if(s)setNat(s)}catch{}
    try{const m=JSON.parse(window.UltronNative?.menu?.()||"[]");if(Array.isArray(m))setMenuCfg(m)}catch{}
  }
  function resetOrb(){
    window.UltronNative?.resetOrbPosition?.();
    if(nat?.orbOn){window.UltronNative?.setOrb?.(false);setTimeout(()=>window.UltronNative?.setOrb?.(true),700)}
    setTimeout(refreshNative,900);
  }
  function saveMenu(list){setMenuCfg(list);try{window.UltronNative?.setMenu?.(JSON.stringify(list))}catch{}setTimeout(refreshNative,300)}
  function moveMenu(i,d){const j=i+d;if(j<0||j>=menuCfg.length)return;const n=[...menuCfg];[n[i],n[j]]=[n[j],n[i]];saveMenu(n)}
  function toggleMenu(i,v){if(menuCfg[i]?.id==="hide")return;saveMenu(menuCfg.map((m,k)=>k===i?{...m,on:v}:m))}
  function resetMenu(){try{window.UltronNative?.resetMenu?.()}catch{}setTimeout(refreshNative,300)}
  function connectGoogle(){
    if(window.UltronNative?.openGoogle)window.UltronNative.openGoogle();
    else window.location.href="/api/google/login";
  }

  // ---- dashboard data (YouTube and calendar, through the server) ----
  async function loadDash(){
    setDash(d=>({...d,loading:true,error:""}));
    try{
      const r=await fetch("/api/dashboard",{method:"POST"});
      const d=await readJson(r);if(!r.ok)throw new Error(d.error||"Could not load");
      setDash({loading:false,google:!!d.google,channel:d.channel||"",videos:d.videos||[],events:d.events||[],error:""});
    }catch(e){setDash(d=>({...d,loading:false,error:e.message}))}
  }
  function findStores(){
    if(!user){setStores({loading:false,status:"error",list:[],error:"Sign in with Google in Settings first."});return}
    if(!navigator.geolocation){setStores({loading:false,status:"error",list:[],error:"Location is not available here."});return}
    setStores({loading:true,status:"",list:[],error:""});
    navigator.geolocation.getCurrentPosition(async pos=>{
      try{
        const r=await fetch("/api/places",{method:"POST",body:JSON.stringify({lat:pos.coords.latitude,lng:pos.coords.longitude})});
        const d=await readJson(r);if(!r.ok)throw new Error(d.error||"Could not search");
        setStores(d.status==="setup"?{loading:false,status:"setup",list:[],error:""}:{loading:false,status:"ok",list:d.places||[],error:""});
      }catch(e){setStores({loading:false,status:"error",list:[],error:e.message})}
    },()=>setStores({loading:false,status:"error",list:[],error:"Allow location for Ultron to find stores near you."}),{timeout:15000,maximumAge:300000});
  }

  // ---- Ultron voice choice ----
  async function loadCloud(){
    if(!user){setCloud({loading:false,status:"error",list:[],error:"Sign in with Google first."});return}
    setCloud(c=>({...c,loading:true,error:""}));
    try{
      const r=await fetch("/api/voices",{method:"POST"});
      const d=await readJson(r);if(!r.ok)throw new Error(d.error||"Could not load voices");
      setCloud({loading:false,status:d.status||"ok",list:d.voices||[],error:""});
    }catch(e){setCloud({loading:false,status:"error",list:[],error:e.message})}
  }
  function loadPhone(){
    try{
      if(window.UltronSpeech?.voices){setPhoneVoices(JSON.parse(window.UltronSpeech.voices()||"[]"));return}
    }catch{}
    try{setPhoneVoices((window.speechSynthesis?.getVoices?.()||[]).filter(v=>/^en/i.test(v.lang)).map(v=>({name:v.name,label:v.lang})))}catch{}
  }
  function chooseKind(k){
    if(k==="cloud")loadCloud();
    if(k==="phone")loadPhone();
    chooseVoice({kind:k,id:"",name:""});
  }
  async function previewCloud(id,label){
    stopVoice();
    setVoiceMsg("Playing "+label+"…");
    try{
      const r=await fetch("/api/tts",{method:"POST",body:JSON.stringify({text:"Hi, I'm Ultron. How can I help you today?",voiceId:id})});
      if(!r.ok)throw new Error("cloud voice "+r.status);
      const a=new Audio(URL.createObjectURL(await r.blob()));audio.current=a;
      a.onended=()=>setVoiceMsg("");
      await a.play();
    }catch(e){setVoiceMsg("Could not play that voice: "+e.message)}
  }
  function previewPhone(name){
    stopVoice();
    setVoiceMsg("Playing "+name+"…");
    if(inApp)window.UltronSpeech?.setPhoneVoice?.(name);
    speakNative("Hi, I'm Ultron. Ready when you are.",name);
    setTimeout(()=>setVoiceMsg(""),3000);
  }

  // ---- speech ----
  /** Stops every kind of voice output: cloud audio, the phone's voice, and the browser voice. */
  function stopVoice(){
    try{audio.current?.pause()}catch{}
    try{window.UltronSpeech?.stopSpeaking?.()}catch{}
    try{window.speechSynthesis?.cancel()}catch{}
  }
  /** Makes a reply sound natural when read aloud: no markdown, links or code blocks. */
  function cleanForSpeech(t){
    return String(t||"")
      .replace(/```[\s\S]*?```/g," ")
      .replace(/\[([^\]]+)\]\([^)]*\)/g,"$1")
      .replace(/https?:\/\/\S+/g,"")
      .replace(/[*_`#>]+/g," ")
      .replace(/\s+/g," ")
      .trim()
      .slice(0,800);
  }
  /** The phone's voice: the app's speech engine, or the browser's own voice. */
  function speakNative(say,voiceName=vsel.kind==="phone"?vsel.name:""){
    if(window.UltronSpeech?.speak){
      window.__ultronTtsEnd=()=>setState("idle");
      setState("speaking");
      window.UltronSpeech.speak(say);
      return;
    }
    if(window.speechSynthesis){
      const u=new SpeechSynthesisUtterance(say);
      u.lang="en-IN";
      const chosen=voiceName&&window.speechSynthesis.getVoices().find(v=>v.name===voiceName);
      if(chosen)u.voice=chosen;
      u.onend=()=>setState("idle");u.onerror=()=>setState("idle");
      setState("speaking");window.speechSynthesis.speak(u);
      return;
    }
    setState("idle");
  }
  // Voice reply pipeline: the chosen cloud voice (or the default), then the phone's voice.
  async function speak(t){
    stopVoice();
    if(muted){setState("idle");return}
    const say=cleanForSpeech(t);
    if(!say){setState("idle");return}
    if(vsel.kind!=="phone"){
      try{
        const r=await fetch("/api/tts",{method:"POST",body:JSON.stringify({text:say,voiceId:vsel.kind==="cloud"?vsel.id:""})});
        if(!r.ok)throw new Error("cloud voice "+r.status);
        const a=new Audio(URL.createObjectURL(await r.blob()));audio.current=a;
        setState("speaking");a.onended=()=>setState("idle");await a.play();
        return;
      }catch(e){
        // Cloud voice unavailable (quota, outage, offline): use the phone's voice. The text is already on screen.
        console.warn("Ultron voice fallback:",e.message);
      }
    }
    speakNative(say);
  }

  async function ask(q,atts=[]){
    if(!q.trim()&&!atts.length)return;
    // Local command words are handled on the phone, without a server call.
    const word=q.trim().toLowerCase().replace(/[.!?]+$/,"");
    if(word==="stop"||word==="be quiet"||word==="silence"){stopVoice();setState("idle");setCap("Stopped.");return}
    if(word==="repeat"||word==="repeat that"||word==="say that again"){
      if(lastReply.current){setCap(lastReply.current);speak(lastReply.current)}else setCap("Nothing to repeat yet.");
      return;
    }
    if(!user){setCap("Sign in with Google in Settings first.");setView("settings");return}
    setState("thinking");setCap(q.trim()?q:"Attached "+atts.map(a=>a.name).join(", "));
    try{
      const r=await fetch("/api/chat",{method:"POST",body:JSON.stringify({message:q,history:hist.current,attachments:atts.map(({name,size,mime,kind,text,data})=>({name,size,mime,kind,text,data}))})});
      const d=await readJson(r);if(!r.ok)throw new Error(d.error);
      hist.current=[...hist.current,{role:"user",text:q.trim()?q:"(attached files)"},{role:"model",text:d.reply}].slice(-40);
      lastReply.current=d.reply;
      setCap(d.reply);
      addHistory(q,d.reply,d.actions?.length||0);
      // Actions run straight away, with no approval step.
      for(const a of d.actions||[]){
        runDevice(a.args).then(m=>setCap(c=>c+"\n"+m)).catch(e=>setCap(c=>c+"\nCould not do that: "+e.message));
      }
      speak(d.reply);
    }catch(e){setCap(friendlyError(e));setState("idle")}
  }
  // Tapping the orb always interrupts speech first, then listens. Live text shows while you talk.
  function listen(){
    const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
    if(!SR){setCap("Voice input needs Chrome. Type instead.");return}
    stopVoice();
    const r=new SR();r.lang="en-IN";r.interimResults=true;r.maxAlternatives=3;
    let heard=false;
    setState("listening");setCap("Listening…");
    r.onresult=e=>{
      const last=e.results[e.results.length-1];
      const text=(last[0]?.transcript||"").trim();
      if(!last.isFinal){if(text)setCap("“"+text+"”");return}
      heard=true;
      if(text)askRef.current(text);
      else{setState("idle");setCap("I didn't catch that. Try again.")}
    };
    r.onerror=ev=>{
      heard=true;
      const msg={
        "no-match":"I didn't catch that. Tap the orb and try again.",
        "speech-timeout":"No speech heard. Tap the orb and try again.",
        "network":"Speech service unreachable. Type instead.",
        "not-allowed":"Mic blocked. Allow it in Chrome settings.",
        "audio-capture":"No microphone found.",
        "busy":"Mic is busy. Try again in a moment."
      }[ev.error]||"Voice input stopped. Try again.";
      setState("idle");setCap(msg);
    };
    r.onend=()=>{if(!heard)setState(s=>s==="listening"?"idle":s)};
    try{r.start()}catch{setState("idle");setCap("Voice input couldn't start. Try again.")}
  }
  askRef.current=ask;listenRef.current=listen;

  // ---- effects ----
  // The floating orb answers on its own: keep its sign-in token, memories and voice choice in step.
  useEffect(()=>{
    if(!inApp||!user)return;
    (async()=>{
      let t="";
      try{
        t=localStorage.getItem("utoken")||"";
        if(!t){const r=await fetch("/api/auth/token",{method:"POST"});if(r.ok){t=(await r.json()).token;localStorage.setItem("utoken",t)}}
      }catch{}
      try{window.UltronNative?.setAssistant?.(t,JSON.stringify(mems),vsel.kind,vsel.id||"")}catch{}
    })();
  },[inApp,user,mems,vsel]);
  useEffect(()=>{
    setWake(localStorage.getItem("uw")==="1");setName(localStorage.getItem("uname")||"");
    fetch("/api/auth/me").then(r=>r.ok?r.json():null).then(d=>{
      const u=d?.user||null;setUser(u);setAuthChecked(true);
      if(u){loadMemories();loadDash();}
      else setDash(x=>({...x,error:"Sign in with Google in Settings to load YouTube and calendar."}));
    }).catch(()=>setAuthChecked(true));
    let h=[];try{h=JSON.parse(localStorage.getItem("uh")||"[]")}catch{}
    setHistory(h);
    hist.current=h.slice(0,20).reverse().flatMap(e=>[{role:"user",text:e.q},{role:"model",text:e.reply}]);
    lastReply.current=h[0]?.reply||"";
    let v={kind:"auto",id:"",name:""};try{v={...v,...JSON.parse(localStorage.getItem("uvoice")||"{}")}}catch{}
    setVsel(v);
    const app=!!window.UltronSpeech;
    setInApp(app);
    if(app&&v.kind==="phone")window.UltronSpeech.setPhoneVoice?.(v.name||"");
    refreshVoice();refreshNative();
  },[]);
  // Voice ID: the app reports the saved profile and each recognised speaker through this handler.
  useEffect(()=>{
    window.__ultronVoice=(type,json)=>{
      let d={};try{d=JSON.parse(json)}catch{}
      if(type==="speaker")setSpk(d);
      else if(type==="enroll"){
        const why={"not-allowed":"Allow the microphone first.","mic-busy":"Microphone is busy. Try again in a moment.","too-quiet":"Too quiet. Speak clearly for about 4 seconds."};
        setVmsg(d.ok?`Sample ${d.count} saved. ${d.count<3?"Record at least one more, then save.":"You can save your voice now."}`:(why[d.reason]||"Sample failed. Try again."));
        refreshVoice();
      } else if(type==="saved"){setVmsg(d.ok?`Voice saved for ${d.name}.`:"Record at least 2 samples first.");refreshVoice()}
      else if(type==="forgotten"){setVmsg("Voice profile deleted.");setSpk(null);refreshVoice()}
    };
    // The floating orb calls this on a single tap: start listening.
    window.__ultronListen=()=>listenRef.current?.();
    return()=>{delete window.__ultronVoice;delete window.__ultronListen};
  },[]);
  useEffect(()=>{
    if(view!=="settings")return;
    refreshVoice();refreshNative();
    if(vsel.kind==="phone"&&phoneVoices.length===0)loadPhone();
  },[view]);
  useEffect(()=>{
    if(!wake||state!=="idle")return;
    const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
    if(!SR){setCap("Wake word needs Chrome.");return}
    const r=new SR();r.lang="en-IN";r.continuous=true;r.interimResults=true;
    let done=false;
    r.onresult=e=>{
      const last=e.results[e.results.length-1];
      if(done||!last.isFinal)return;
      const m=last[0].transcript.toLowerCase().match(/(hey|hi|hello|ok|okay)\s+(ultron|altron|ultran|oltron)\b(.*)$/);
      if(!m)return;
      done=true;r.onend=null;try{r.abort()}catch{}
      const rest=m[3].replace(/^[\s,.!?]+/,"").trim();
      if(rest.length>2)askRef.current(rest);else setTimeout(()=>listenRef.current(),250);
    };
    r.onend=()=>{if(!done)try{r.start()}catch{}};
    r.onerror=ev=>{if(ev.error==="not-allowed"||ev.error==="service-not-allowed"){done=true;setWake(false);try{localStorage.setItem("uw","0")}catch{}setCap("Mic blocked. Allow it in Chrome settings.")}};
    try{r.start()}catch{}
    return()=>{done=true;r.onend=null;try{r.abort()}catch{}};
  },[wake,state]);

  // ---- keyboard shortcuts: / focuses the command box, Esc closes open panels, Ctrl+Enter sends ----
  useEffect(()=>{
    function onKey(e){
      const t=e.target;
      const typing=!!t&&(t.tagName==="INPUT"||t.tagName==="TEXTAREA"||t.isContentEditable);
      if(e.key==="Escape"){
        setMenu("");setShowUpload(false);setShowStudio(false);setDelArm(false);
        if(document.activeElement===inputRef.current)inputRef.current.blur();
        return;
      }
      if((e.ctrlKey||e.metaKey)&&e.key==="Enter"){
        if(inputRef.current){e.preventDefault();sendRef.current?.()}
        return;
      }
      if(e.key==="/"&&!typing&&!e.ctrlKey&&!e.metaKey&&!e.altKey){
        e.preventDefault();
        if(inputRef.current)inputRef.current.focus();
        else{setView("home");setTimeout(()=>inputRef.current?.focus(),60)}
      }
    }
    window.addEventListener("keydown",onKey);
    return()=>window.removeEventListener("keydown",onKey);
  },[]);

  // ---- voice profile (inside the app) ----
  function saveMemory(){if(mi.trim()){saveMems([...mems,mi.trim()]);setMi("")}}

  // ---- render helpers ----
  const sp={idle:40,listening:8,thinking:5,speaking:14}[state];
  const NAV=[["home","home","Home"],["chat","chat","Chat"],["memory","layers","Memory"],["settings","sliders","Settings"]];
  const unread=view==="chat"||seenAt==null?0:history.filter(h=>h.t>seenAt).length;
  const badgeOf=v=>v==="chat"&&unread?(unread>9?"9+":String(unread)):v==="settings"&&authChecked&&!user?"!":"";
  const navIndex=Math.max(0,NAV.findIndex(([v])=>v===view));
  // Live states first (they are true right now), then actions Ultron ran. Each has a severity tone.
  const sysNotes=[];
  if(authChecked&&!user)sysNotes.push({id:"sys-signin",tone:"warning",title:"Not signed in",hint:"Sign in with Google so your memories and connections are saved.",go:"settings",t:0});
  if(user&&dash.google===false)sysNotes.push({id:"sys-google",tone:"info",title:"Google not connected",hint:"Connect to see your YouTube videos and calendar.",go:"settings",t:0});
  if(inApp&&nat&&!nat.notificationAccess)sysNotes.push({id:"sys-notif-access",tone:"info",title:"Notification access is off",hint:"Allow it so Ultron can hear your notifications.",go:"settings",t:0});
  const actionNotes=history.filter(h=>h.actions).slice(0,5).map(h=>({id:"act-"+h.id,tone:"success",title:h.q,hint:"Action run",t:h.t}));
  const notes=[...sysNotes,...actionNotes].filter(n=>!dismissed.includes(n.id));
  const isNew=n=>n.t>0&&n.t>notesSeen;
  const bellCount=notes.filter(n=>n.t===0||isNew(n)).length;
  const stateLabel={idle:"Ready",listening:"Listening…",thinking:"Thinking…",speaking:"Speaking…"}[state];
  const total=history.length;
  const last=history[0];
  const filtered=filter?history.filter(h=>h.cat===filter):history;
  const gated=authChecked&&!user;
  const initial=(name||user?.name||"U").trim()[0]?.toUpperCase()||"U";

  // Waits for any archive still being extracted, then sends. The worker result becomes a text attachment.
  async function resolveArchives(atts){
    const out=[];
    for(const a of atts){
      if(a.kind!=="pending"){out.push(a);continue}
      setCap(`Opening ${a.name}… rar and 7z files can take a minute.`);
      const t0=Date.now();let res=null;
      while(Date.now()-t0<6*60*1000){
        await new Promise(r=>setTimeout(r,3000));
        const r=await fetch(`/api/archives/status?id=${encodeURIComponent(a.jobId)}`,{credentials:"same-origin"});
        const d=await readJson(r);
        if(!r.ok)throw new Error(d.error||"Could not check the archive.");
        if(d.status==="done"){res=d;break}
        if(d.status==="failed")throw new Error(`${a.name}: ${d.error||"it could not be opened."}`);
      }
      if(!res)throw new Error(`${a.name} is still being opened. Try again in a minute.`);
      out.push({name:a.name,size:a.size,mime:a.mime,kind:"text",label:"Archive · "+a.archiveLabel,text:res.text});
    }
    return out;
  }
  async function sendNow(){
    if(!txt.trim()&&!files.length)return;
    const typed=txt, atts=files;
    let ready=atts;
    if(atts.some(a=>a.kind==="pending")){
      try{ready=await resolveArchives(atts)}
      catch(e){setFileNote(friendlyError(e));setCap("Ultron could not read that archive. Remove it or try another file.");return}
    }
    setTxt("");setFiles([]);
    ask(typed,ready);
  }
  sendRef.current=sendNow;

  const composer=(
    <div className="ul-composer-wrap">
      {files.length>0&&<div className="ul-files">{files.map((f,i)=>(
        <span key={i} className="ul-file"><b>{f.name}</b><span className="ul-hint">{f.label} · {fmtSize(f.size)}</span>
          <button type="button" aria-label={`Remove ${f.name}`} onClick={()=>setFiles(c=>c.filter((_,j)=>j!==i))}><Icon name="x" size={14}/></button></span>
      ))}</div>}
      {fileNote&&<div className="ul-hint" role="status">{fileNote}</div>}
      <form className="ul-composer" onSubmit={e=>{e.preventDefault();sendNow()}}>
        <label className="ul-chip" title="Attach any file" style={{cursor:"pointer"}}><Icon name="paperclip" size={18}/><input type="file" multiple style={{display:"none"}} onChange={e=>{addFiles(e.target.files);e.target.value=""}}/></label>
        <input ref={inputRef} className="ul-input" value={txt} onChange={e=>setTxt(e.target.value)} placeholder={files.length?"Ask about the files…":"Ask Ultron…"} aria-label="Ask Ultron" autoComplete="off" enterKeyHint="send"/>
        <button className="ul-chip primary" type="submit">Send</button>
      </form>
      <div className="ul-keys" aria-hidden="true"><span><kbd>/</kbd>focus</span><span><kbd>Esc</kbd>close</span><span><kbd>Ctrl</kbd>+<kbd>Enter</kbd>send</span></div>
    </div>
  );

  const videosBody=dash.loading?<p className="ul-dim">Loading…</p>
    :dash.google===false?<div><p className="ul-dim">Connect your Google account to see your YouTube videos and calendar.</p><div className="ul-actions"><button className="ul-chip primary" onClick={connectGoogle}>Connect Google</button></div></div>
    :dash.error?<p className="ul-alert">{dash.error}</p>
    :dash.videos.length?dash.videos.map(v=><a key={v.id} className="ul-video" href={v.url}><img src={v.thumb} alt=""/><span><b>{v.title}</b><span className="ul-hint">{v.views.toLocaleString("en-IN")} views</span></span></a>)
    :<p className="ul-dim">No videos found on this channel yet.</p>;

  const eventsBody=dash.events.length?dash.events.map((e,i)=><div key={i} className="ul-ev"><b>{e.title}</b><span className="ul-hint">{e.when?fmt(e.when):""}</span></div>)
    :<p className="ul-dim">{dash.google?"Nothing in the next 7 days.":"Connect Google to see your calendar."}</p>;

  const storesBody=stores.status==="setup"?<p className="ul-dim">Nearby stores need a Google Maps key on the server (GOOGLE_MAPS_API_KEY, with the Places API enabled).</p>
    :stores.error?<p className="ul-alert">{stores.error}</p>
    :stores.list.length?stores.list.map(s=><a key={s.id} className="ul-store" href={s.url||undefined}><b>{s.name}</b><span className="ul-hint">{s.address}</span><span className="ul-hint">{s.rating?`★ ${s.rating}`:""}{s.open===true?" · Open now":s.open===false?" · Closed now":""}</span></a>)
    :<p className="ul-dim">{stores.status==="ok"?"No stores found within 2 km.":"Find shops near you. Uses your location."}</p>;

  const currentVoiceText=vsel.kind==="auto"?"Cloud voice when it's available, the phone's voice otherwise."
    :vsel.kind==="cloud"?(vsel.id?`Using ${vsel.name}.`:"Using the default cloud voice.")
    :(vsel.name?`Using ${vsel.name} on this phone.`:"Using the phone's default voice.");

  return(<PanelGroup><div className="ul-app">

    <header className="ul-top">
      <b className="ul-brand">ULTRON</b>
      {inApp&&spk?.status==="ok"&&<span className="ul-badge" style={{color:spk.match?"#22D3EE":"#F59E0B"}}><Icon name="mic" size={14}/> {spk.match?spk.name:"Unknown voice"}</span>}
      {wake&&<span className="ul-wake"><Icon name="ear" size={14}/> Say "Hey Ultron"</span>}
      <span className="ul-sys">SYS-01 · <b>{user?"ONLINE":"OFFLINE"}</b></span>
      <span style={{flex:1}}/>
      <div className="ul-rel">
        <button className="ul-icon" aria-label={`Notifications${bellCount?`, ${bellCount} to review`:""}`} onClick={toggleNotes}>
          <Icon name="bell" size={18}/>{bellCount>0&&<span className="ul-badge-n" aria-hidden="true">{bellCount>9?"9+":bellCount}</span>}
        </button>
        {menu==="notif"&&<div className="ul-pop ul-fade" role="dialog" aria-label="Notifications">
          <h4>Notifications</h4>
          {notes.length?notes.map(n=><div key={n.id} className={`ul-note ul-tone-${n.tone}${isNew(n)?" new":""}`}>
            <div className="ul-note-main"><b>{n.title}</b><span className="ul-hint">{n.hint}{n.t?` · ${ago(n.t)}`:""}</span></div>
            <div className="ul-note-x">
              {n.go&&<button className="ul-chip" onClick={()=>{setView(n.go);setMenu("")}}>Open</button>}
              <button className="ul-chip" aria-label={`Dismiss: ${n.title}`} onClick={()=>dismissNote(n.id)}><Icon name="x" size={14}/></button>
            </div>
          </div>):<p className="ul-dim">Nothing needs your attention. Actions Ultron runs for you appear here.</p>}
          {dismissed.length>0&&<div className="ul-actions"><button className="ul-chip" onClick={restoreNotes}>Show dismissed ({dismissed.length})</button></div>}
        </div>}
      </div>
      <div className="ul-rel">
        <button className="ul-avatar" aria-label="Profile" onClick={()=>setMenu(menu==="profile"?"":"profile")}>{initial}</button>
        {menu==="profile"&&<div className="ul-pop ul-fade">
          <b>{name||user?.name||"Your profile"}</b>
          <p className="ul-dim" style={{margin:"4px 0 10px"}}>{user?user.email:"Not signed in"}</p>
          <div className="ul-actions">
            <button className="ul-chip" onClick={()=>{setMenu("");setView("settings")}}>Settings</button>
            {user&&<button className="ul-chip danger" onClick={signOut}>Sign out</button>}
          </div>
        </div>}
      </div>
    </header>

    <main className="ul-main" onClick={()=>{if(menu)setMenu("")}}>
      {gated&&<div className="ul-single ul-fade" style={{paddingTop:"12vh",textAlign:"center"}}>
        <h1 className="ul-brand" style={{fontSize:34,margin:"0 0 10px"}}>ULTRON</h1>
        <p className="ul-dim" style={{fontSize:15}}>Sign in to talk to Ultron with your own memories, Google account and voice.</p>
        <div className="ul-actions" style={{justifyContent:"center"}}><button className="ul-chip primary" onClick={connectGoogle}>Sign in with Google</button></div>
      </div>}
      {!gated&&view==="home"&&<div className="ul-grid ul-fade">
        <aside className="ul-col-l">
          <Card title="Previous search history" tag="SYS-01" action={<button className="ul-chip" onClick={()=>setView("chat")}>View all</button>}>
            <div className="ul-cats">
              {CATS.map(([c,col])=>{const n=history.filter(h=>h.cat===c).length;const pct=total?Math.round(n/total*100):0;return(
                <button key={c} className="ul-cat" onClick={()=>{setFilter(c);setView("chat")}}>
                  <span className="ul-cat-t" style={{color:col}}>{c.toUpperCase()}</span>
                  <span className="ul-dim">{pct}%</span>
                  <div className="ul-bar"><i style={{width:pct+"%",background:col}}/></div>
                  <span className="ul-hint">{n} command{n===1?"":"s"}</span>
                </button>);})}
            </div>
            {!total&&<p className="ul-dim" style={{marginTop:12}}>Your commands are grouped here as you use Ultron.</p>}
          </Card>
          <Card title="Recent commands" tag="SYS-02">
            {history.slice(0,5).map(h=><button key={h.id} className="ul-recent" onClick={()=>{setCap(h.reply);lastReply.current=h.reply}}><span>{h.q}</span><span className="ul-hint" style={{whiteSpace:"nowrap"}}>{ago(h.t)}</span></button>)}
            {!total&&<p className="ul-dim">No commands yet.</p>}
          </Card>
        </aside>

        <section className="ul-center">
          <div className="ul-welcome">
            <div>
              <h2 className="ul-h2">{hello}{user?.name?`, ${user.name.split(" ")[0]}`:""}</h2>
              <p className="ul-text-2">{user?"Ultron is ready. Tap the orb or pick a shortcut.":authChecked?"Sign in with Google to link your calendar, YouTube and memories.":"Checking your account…"}</p>
            </div>
            {authChecked&&!user&&<button className="ul-chip primary" onClick={connectGoogle}>Sign in</button>}
          </div>
          <div className="ul-telem" aria-label="Status">
            <span>MODE<b>{stateLabel.toUpperCase()}</b></span>
            <span>VOICE<b>{vsel.kind.toUpperCase()}</b></span>
            <span>MEMORY<b>{String(mems.length).padStart(2,"0")}</b></span>
            <span>LINK<b>{user?"ONLINE":authChecked?"OFFLINE":"…"}</b></span>
          </div>
          <div className={"ul-core "+state} onClick={listen} role="button" tabIndex={0} aria-label="Talk to Ultron. Tap to speak."
            onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();listen()}}}>
            <svg viewBox="0 0 400 400" className="ul-orb" aria-hidden="true">
              <defs>
                <radialGradient id="ulGlow"><stop offset="0" stopColor="#E6FBFF" stopOpacity=".95"/><stop offset=".35" stopColor="#22D3EE" stopOpacity=".55"/><stop offset="1" stopColor="#22D3EE" stopOpacity="0"/></radialGradient>
              </defs>
              <circle cx="200" cy="200" r="196" fill="none" stroke="#164E63" strokeWidth="1"/>
              <g className="ul-spin">
                <circle cx="200" cy="200" r="182" fill="none" className="ul-dashed" strokeWidth="1.5" strokeDasharray="2 7"/>
                {ticks.map(i=><line key={i} x1="200" x2="200" y1="18" y2={i%6?26:32} className={i%6?"ul-tick":"ul-major"} strokeWidth={i%6?1:2} transform={`rotate(${i*5} 200 200)`}/>)}
              </g>
              <g className="ul-spin rev">
                <circle cx="200" cy="200" r="158" fill="none" className="ul-arc" strokeWidth="6" strokeDasharray="120 40 60 40" opacity=".75"/>
              </g>
              <circle cx="200" cy="200" r="138" fill="none" className="ul-arc" strokeWidth="1" strokeDasharray="2 10" opacity=".7"/>
              <g className="ul-spin">
                <path d="M200 200 L200 62 A138 138 0 0 1 297.6 102.4 Z" className="ul-sweep"/>
              </g>
              {NODES.map((a,k)=>{const [x,y]=polar(138,a);const [x1,y1]=polar(112,a);const [x2,y2]=polar(128,a);return <g key={a}>
                <line x1={x1} y1={y1} x2={x2} y2={y2} className="ul-lead" strokeWidth="1.5"/>
                <rect x={x-5} y={y-5} width="10" height="10" strokeWidth="1.5" className={"ul-node"+(k%4===0?" ul-node-live":"")}/>
              </g>})}
              <line x1="200" y1="30" x2="200" y2="58" className="ul-cross" strokeWidth="1"/>
              <line x1="200" y1="342" x2="200" y2="370" className="ul-cross" strokeWidth="1"/>
              <line x1="30" y1="200" x2="58" y2="200" className="ul-cross" strokeWidth="1"/>
              <line x1="342" y1="200" x2="370" y2="200" className="ul-cross" strokeWidth="1"/>
              <circle cx="200" cy="200" r="104" fill="none" className="ul-ring-core" strokeWidth="1" opacity=".45"/>
              <circle cx="200" cy="200" r="92" fill="url(#ulGlow)" className="ul-pulse"/>
              <circle cx="200" cy="200" r="46" fill="none" className="ul-ring-core" strokeWidth="1.5"/>
              <circle cx="200" cy="200" r="24" fill="none" className="ul-arc" strokeWidth="3"/>
              <circle cx="200" cy="200" r="8" className="ul-dot"/>
            </svg>
          </div>
          <div className={"ul-eq "+state} aria-hidden="true">{EQ.map(i=><i key={i} style={{animationDelay:((i%7)*0.09).toFixed(2)+"s"}}/>)}</div>
          <div className={"ul-state "+state}>{stateLabel}</div>
          <div className="ul-cap">{cap}</div>
          <div className="ul-chips">
            {chips.map(([l,q])=><button key={l} className="ul-chip" onClick={()=>ask(q)}>{l}</button>)}
            <button className="ul-chip" onClick={()=>setShowUpload(s=>!s)}>{showUpload?"Hide upload":"Upload video"}</button>
            <button className="ul-chip" onClick={()=>setShowStudio(s=>!s)}>{showStudio?"Hide studio":"Studio"}</button>
          </div>
          {showUpload&&<UploadPanel onClose={()=>setShowUpload(false)}/>}
          {showStudio&&<StudioPanel onClose={()=>setShowStudio(false)}/>}
          {composer}
        </section>

        <aside className="ul-col-r">
          <Card title="Searched by command" tag="CMD-01">
            {last?<>
              <div className="ul-kv"><span className="ul-dim">Title</span><b style={{textAlign:"right"}}>{last.q}</b></div>
              <div className="ul-kv"><span className="ul-dim">Category</span><span className="ul-tag" style={{color:catColor(last.cat),borderColor:catColor(last.cat)}}>{last.cat}</span></div>
              <div className="ul-kv"><span className="ul-dim">Answered</span><span>{ago(last.t)}</span></div>
              <p className="ul-reply">{last.reply.slice(0,240)}{last.reply.length>240?"…":""}</p>
              <div className="ul-actions">
                <button className="ul-chip" onClick={()=>speak(last.reply)}><Icon name="volume" size={16}/> Read aloud</button>
                <button className="ul-chip" onClick={()=>setView("chat")}>Full conversation</button>
              </div>
            </>:<p className="ul-dim">The result of your last command appears here.</p>}
          </Card>
          <Card title="Videos" tag="CH-01" action={<button className="ul-chip" onClick={()=>loadDash()} disabled={dash.loading}>{dash.loading?"Loading…":"Refresh"}</button>}>
            {videosBody}
          </Card>
          <Card title="Upcoming" tag="CAL-01">{eventsBody}</Card>
          <Card title="Nearby stores" tag="GEO-01" action={<button className="ul-chip" onClick={findStores} disabled={stores.loading}>{stores.loading?"Finding…":"Find"}</button>}>
            {storesBody}
          </Card>
        </aside>
      </div>}

      {!gated&&view==="chat"&&<div className="ul-single ul-fade">
        <Card title="Conversation" action={filter?<button className="ul-chip" onClick={()=>setFilter("")}>{filter} <Icon name="x" size={14}/></button>:null}>
          <div className="ul-filters">
            {["",...CATS.map(c=>c[0])].map(c=><button key={c||"all"} className={"ul-chip"+(filter===c?" on":"")} onClick={()=>setFilter(c)}>{c||"All"}</button>)}
          </div>
          {filtered.length?<div className="ul-thread" role="log" aria-live="polite" aria-label="Conversation">
            {[...filtered].reverse().map(h=><div key={h.id} className="ul-turn ul-fade">
              <div className="ul-bub me"><span className="ul-bub-meta">You · {ago(h.t)}</span><p>{h.q}</p></div>
              <div className="ul-bub ai"><span className="ul-bub-meta">Ultron · {h.cat}</span><p>{h.reply}</p>
                <div className="ul-bub-tools">
                  <button className="ul-chip" onClick={()=>speak(h.reply)}><Icon name="volume" size={16}/> Replay</button>
                  <button className="ul-chip" onClick={()=>copyReply(h.id,h.reply)} aria-live="polite">{copied===h.id?"Copied":copied==="fail:"+h.id?"Copy failed":"Copy"}</button>
                  <button className="ul-chip" onClick={()=>ask(h.q)}>Ask again</button>
                </div>
              </div>
            </div>)}
            {state==="thinking"&&<div className="ul-bub ai ul-typing" role="status" aria-label="Ultron is thinking"><span/><span/><span/></div>}
            <div ref={threadEnd}/>
          </div>:<div className="ul-empty">
            <p className="ul-dim">No conversation{filter?` in ${filter} yet`:" yet"}. Ask Ultron something below, or try one of these.</p>
            <div className="ul-empty-chips">{chips.slice(0,4).map(([l,q])=><button key={l} className="ul-chip" onClick={()=>ask(q)}>{l}</button>)}</div>
          </div>}
        </Card>
        {composer}
      </div>}

      {!gated&&view==="memory"&&<div className="ul-single ul-fade">
        <Card title="Memory">
          <p className="ul-dim">Things Ultron should always remember about you. Saved in this browser.</p>
          {mems.map((m,i)=><div key={i} className="ul-row"><span>{m}</span><button className="ul-chip danger" onClick={()=>saveMems(mems.filter((_,j)=>j!==i))}>Delete</button></div>)}
          {!mems.length&&<p className="ul-dim" style={{margin:"12px 0"}}>Nothing saved yet.</p>}
          <div className="ul-addrow">
            <input className="ul-input" value={mi} onChange={e=>setMi(e.target.value)} placeholder="e.g. My channel is Beyond The Unknown" aria-label="New memory"/>
            <button className="ul-chip primary" onClick={saveMemory}>Add memory</button>
          </div>
        </Card>
      </div>}

      {!gated&&view==="settings"&&<div className="ul-single ul-fade">
        <nav className="ul-jump" aria-label="Settings sections">
          {[["set-account","Account"],["set-voice-src","Ultron voice"],["set-voice","Voice"],...(inApp&&nat?[["set-orb","Orb"]]:[]),["set-data","Data"],["set-about","About"]].map(([id,label])=>
            <button key={id} className="ul-chip" onClick={()=>document.getElementById(id)?.scrollIntoView({behavior:"smooth",block:"start"})}>{label}</button>)}
        </nav>
        <Card id="set-account" title="Account">
          {user?<Row icon="user" title={user.name||user.email||"Signed in"} hint={user.email||"Signed in with Google."}>
            <button className="ul-chip" onClick={signOut}>Sign out</button>
          </Row>:<Row icon="key" title="Sign in" hint="Sign in with Google. Your memories, Google connection and voice choice are saved to your account.">
            <button className="ul-chip primary" onClick={connectGoogle}>Sign in with Google</button>
          </Row>}
          <Row icon="user" title="Your name" hint={name?`Shown on your profile: ${name}`:"Shown on your profile."}>
            <input className="ul-input" value={nameIn} placeholder={name||"Your name"} aria-label="Your name" onChange={e=>setNameIn(e.target.value)}/>
            <button className="ul-chip" onClick={saveName}>Save</button>
          </Row>
          <Row icon="link" title="Google account" hint={dash.google?"Connected. YouTube videos and calendar are live.":"Not connected. Connect to see YouTube and calendar."}>
            <button className="ul-chip" onClick={connectGoogle}>{dash.google?"Reconnect":"Connect"}</button>
          </Row>
          {user&&<Row icon="trash" title="Delete account" hint="Removes your memories, Google connection and saved calls from Ultron.">
            <button className="ul-chip danger" onClick={deleteAccount}>{delArm?"Tap again to delete":"Delete account"}</button>
          </Row>}
          <Row icon="layers" title="Memory" hint="Things Ultron always remembers about you.">
            <button className="ul-chip" onClick={()=>setView("memory")}>Open memory</button>
          </Row>
        </Card>

        <Card id="set-voice-src" title="Ultron voice">
          <div className="ul-seg" role="group" aria-label="Voice source">
            {[["auto","Auto"],["cloud","Cloud voices"],["phone","Phone voices"]].map(([k,l])=>
              <button key={k} className={"ul-seg-b"+(vsel.kind===k?" on":"")} onClick={()=>chooseKind(k)}>{l}</button>)}
          </div>
          <p className="ul-hint" style={{margin:"10px 0 4px",fontSize:13}}>{currentVoiceText}</p>

          {vsel.kind==="cloud"&&<>
            {cloud.loading&&<p className="ul-dim">Loading voices…</p>}
            {cloud.status==="setup"&&<p className="ul-dim">Add ELEVENLABS_API_KEY in Vercel to choose voices from your account.</p>}
            {cloud.error&&<p className="ul-dim">{cloud.error}</p>}
            <div className={"ul-vrow"+(vsel.id===""?" on":"")}>
              <span><b>Default voice</b><span className="ul-hint">Set on the server</span></span>
              <span className="ul-row-x"><button className="ul-chip" onClick={()=>previewCloud("","Default voice")}>Preview</button><button className="ul-chip" onClick={()=>chooseVoice({kind:"cloud",id:"",name:"Default"})}>{vsel.id===""?"Selected":"Use"}</button></span>
            </div>
            {cloud.list.map(v=><div key={v.id} className={"ul-vrow"+(vsel.id===v.id?" on":"")}>
              <span><b>{v.name}</b><span className="ul-hint">{v.category||"voice"}</span></span>
              <span className="ul-row-x"><button className="ul-chip" onClick={()=>previewCloud(v.id,v.name)}>Preview</button><button className="ul-chip" onClick={()=>chooseVoice({kind:"cloud",id:v.id,name:v.name})}>{vsel.id===v.id?"Selected":"Use"}</button></span>
            </div>)}
          </>}

          {vsel.kind==="phone"&&<>
            {phoneVoices.length===0&&<p className="ul-dim">No English voices found on this device.</p>}
            {phoneVoices.map(v=><div key={v.name} className={"ul-vrow"+(vsel.name===v.name?" on":"")}>
              <span><b>{v.name}</b><span className="ul-hint">{v.label}</span></span>
              <span className="ul-row-x"><button className="ul-chip" onClick={()=>previewPhone(v.name)}>Preview</button><button className="ul-chip" onClick={()=>chooseVoice({kind:"phone",id:"",name:v.name})}>{vsel.name===v.name?"Selected":"Use"}</button></span>
            </div>)}
            {phoneVoices.length>0&&<div className="ul-actions"><button className="ul-chip" onClick={()=>chooseVoice({kind:"phone",id:"",name:""})}>Use the phone's default</button></div>}
          </>}

          {vsel.kind==="auto"&&<p className="ul-hint">Ultron tries the cloud voice first, so replies sound the same everywhere, and switches to the phone's voice when the cloud voice is unavailable.</p>}
          {voiceMsg&&<p className="ul-hint" style={{fontSize:13,marginTop:8}}>{voiceMsg}</p>}
        </Card>

        <Card id="set-voice" title="Voice">
          <Row icon="volume" title="Voice replies" hint="Ultron speaks its answers aloud.">
            <Toggle on={!muted} label="Voice replies" onChange={v=>{setMuted(!v);if(!v)stopVoice()}}/>
          </Row>
          <Row icon="ear" title="Wake word" hint='Say "Hey Ultron" to give a command (Chrome or the app).'>
            <Toggle on={wake} label="Wake word" onChange={()=>toggleWake()}/>
          </Row>
          <Row icon="play" title="Test voice" hint="Hear how replies sound.">
            <button className="ul-chip" onClick={()=>speak("Ultron is ready.")}>Play</button>
          </Row>
          {inApp&&<>
            <div className="ul-sub">Voice profile</div>
            <p className="ul-hint" style={{marginTop:0}}>{voice.enrolled?`Saved for ${voice.name}. Recognised on this phone.`:"Not set up. Record 3 short samples, then save."}</p>
            <div className="ul-addrow"><input className="ul-input" value={vn} onChange={e=>setVn(e.target.value)} placeholder="Your name" aria-label="Voice profile name"/></div>
            <div className="ul-actions">
              <button className="ul-chip" onClick={()=>{setVmsg("Recording… speak normally for 4 seconds.");window.UltronSpeech?.enrollSample()}}><Icon name="mic" size={16}/> Record sample ({voice.samples}/3)</button>
              <button className="ul-chip primary" disabled={voice.samples<2||!vn.trim()} onClick={()=>window.UltronSpeech?.saveVoice(vn)}>Save voice</button>
              <button className="ul-chip danger" onClick={()=>window.UltronSpeech?.forgetVoice()}>Forget my voice</button>
            </div>
            {vmsg&&<p className="ul-hint" style={{fontSize:13,marginTop:8}}>{vmsg}</p>}
            <p className="ul-hint">Stored only on this phone, as numbers and never as audio. Voice matching is approximate and never runs actions.</p>
          </>}
        </Card>

        {inApp&&nat&&<Card id="set-orb" title="Floating orb and phone">
          <Row icon="orb" title="Floating orb" hint={nat.overlayAllowed?"Shows Ultron over other apps.":"Needs the 'Display over other apps' permission. Turning it on asks for it."}>
            <Toggle on={nat.orbOn} label="Floating orb" onChange={v=>{window.UltronNative?.setOrb?.(v);setTimeout(refreshNative,700)}}/>
          </Row>
          <Row icon="halfcircle" title="Orb transparency" hint={`${nat.orbOpacity??100}% opaque. Lower is more see-through.`}>
            <input type="range" className="ul-range" min={30} max={100} value={nat.orbOpacity??100} aria-label="Orb transparency"
              onChange={e=>{const v=+e.target.value;setNat(n=>({...n,orbOpacity:v}));window.UltronNative?.setOrbOpacity?.(v)}}/>
          </Row>
          <Row icon="square" title="Menu background" hint={`${nat.panelOpacity??94}% solid. Lower is more see-through.`}>
            <input type="range" className="ul-range" min={10} max={100} value={nat.panelOpacity??94} aria-label="Menu background solidity"
              onChange={e=>{const v=+e.target.value;setNat(n=>({...n,panelOpacity:v}));window.UltronNative?.setPanelOpacity?.(v)}}/>
          </Row>
          <Row icon="magnet" title="Snap to edges" hint="Moves the orb to the nearest screen edge after a drag.">
            <Toggle on={nat.snapEdges} label="Snap to edges" onChange={v=>{window.UltronNative?.setSnapEdges?.(v);refreshNative()}}/>
          </Row>
          <Row icon="sparkles" title="Orb animations" hint="Breathing and pulse on the floating orb.">
            <Toggle on={nat.orbAnimations} label="Orb animations" onChange={v=>{window.UltronNative?.setOrbAnimations?.(v);refreshNative()}}/>
          </Row>
          <Row icon="reset" title="Reset orb position" hint="Puts the orb back in its default place.">
            <button className="ul-chip" onClick={resetOrb}>Reset</button>
          </Row>
          <Row icon="wave" title="Unlock greeting" hint="After an hour unused, Ultron greets you on unlock and offers your notifications.">
            <Toggle on={nat.greeting} label="Unlock greeting" onChange={v=>{window.UltronNative?.setGreeting?.(v);refreshNative()}}/>
          </Row>
          <Row icon="bell" title="Notification access" hint={nat.notificationAccess?"Allowed. Ultron can read your notifications.":"Not allowed. Allow it to hear your notifications."}>
            <button className="ul-chip" onClick={()=>window.UltronNative?.openNotificationAccess?.()}>{nat.notificationAccess?"Manage":"Allow"}</button>
          </Row>
          <Row icon="shield" title="Device" hint={nat.registered?`Registered. Last unlock: ${nat.lastUnlock}.`:"Not registered yet. Register from the app's main screen."}>
            <span className="ul-tag">{nat.registered?"Trusted":"Not set up"}</span>
          </Row>
        </Card>}

        {inApp&&nat&&<Card title="Floating orb menu">
          <p className="ul-hint" style={{marginTop:0}}>Tap the orb to talk to Ultron. Hold it to open this menu. Choose what the menu shows and in what order.</p>
          {menuCfg.map((m,i)=><div key={m.id} className="ul-menu-row">
            <span className="ul-ico"><Icon name={MENU_ICON[m.id]||"dot"} size={18}/></span>
            <b>{MENU_LABEL[m.id]||m.id}</b>
            <button className="ul-chip" aria-label={"Move "+(MENU_LABEL[m.id]||m.id)+" up"} disabled={i===0} onClick={()=>moveMenu(i,-1)}><Icon name="chevron-up" size={14}/></button>
            <button className="ul-chip" aria-label={"Move "+(MENU_LABEL[m.id]||m.id)+" down"} disabled={i===menuCfg.length-1} onClick={()=>moveMenu(i,1)}><Icon name="chevron-down" size={14}/></button>
            <Toggle on={m.on} label={MENU_LABEL[m.id]||m.id} disabled={m.id==="hide"} onChange={v=>toggleMenu(i,v)}/>
          </div>)}
          <div className="ul-actions"><button className="ul-chip" onClick={resetMenu}>Reset menu</button></div>
        </Card>}

        <Card id="set-data" title="Data">
          <Row icon="folder" title="Chat history" hint={`${total} command${total===1?"":"s"} saved in this browser.`}>
            <button className="ul-chip danger" onClick={clearHistory} disabled={!total}>Clear history</button>
          </Row>
          <Row icon="download" title="Export history" hint={inApp?"Export is available in the browser.":"Download your history as a file."}>
            <button className="ul-chip" onClick={exportHistory} disabled={!total||inApp}>Export</button>
          </Row>
        </Card>

        <Card id="set-about" title="About">
          <Row icon="info" title="Ultron" hint="A voice and chat assistant with a floating orb, your memories, and your Google account in one place.">
            <a className="ul-chip" href="/privacy">Privacy policy</a>
          </Row>
          <Row icon="film" title="Studio" hint="Make Shorts from your own characters and backgrounds, and see every video you made.">
            <a className="ul-chip" href="/studio">Open Studio</a>
          </Row>
        </Card>
      </div>}
    </main>

    <nav className="ul-nav" aria-label="Main">
      {NAV.map(([v,icon,label])=>{const n=badgeOf(v);return(
        <button key={v} className={view===v?"on":""} aria-label={label+(n?`, ${n} new`:"")} aria-current={view===v?"page":undefined} title={label}
          onClick={()=>{setView(v);setMenu("")}}><Icon name={icon} size={20}/>{n&&<span className="ul-badge-n" aria-hidden="true">{n}</span>}</button>);})}
      <span className="ul-nav-ind" aria-hidden="true" style={{transform:`translateX(${navIndex*62}px)`}}/>
    </nav>
  </div></PanelGroup>);
}
