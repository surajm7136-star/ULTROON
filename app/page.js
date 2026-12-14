"use client";
import {useState,useEffect,useRef} from "react";
import {runDevice} from "../lib/device";
import {readJson,friendlyError} from "../lib/client";
import UploadPanel from "../components/UploadPanel";
import StudioPanel from "../components/StudioPanel";
const ticks=[...Array(72)].map((_,i)=>i);
const fmt=s=>{const d=new Date(s);return isNaN(d)?s:d.toLocaleString("en-IN",{timeZone:"Asia/Kolkata",weekday:"short",day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"})};
const chips=[["Daily briefing","Give me my daily briefing: today's events, how my channel did this week, and unanswered comments."],["Channel stats","How did my channel do this week?"],["Reply to comments","Draft replies to my latest unanswered comments."]];
const CATS=[["General","#3CC8FF"],["Channel","#FF7A1A"],["Calendar","#FFB067"],["Device","#9B7BFF"],["Memory","#2ECC71"]];
const MENU_LABEL={ask:"Ask Ultron (voice)",approvals:"Open Ultron",web:"Open web chat",hide:"Hide orb"};
const MENU_ICON={ask:"🎙",approvals:"✅",web:"🌐",hide:"⏻"};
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
    <div className="ul-row-main">{icon&&<span className="ul-ico">{icon}</span>}<div style={{minWidth:0}}><b>{title}</b>{hint&&<span className="ul-hint">{hint}</span>}</div></div>
    <div className="ul-row-x">{children}</div>
  </div>;
}
function Card({title,action,children}){
  return <section className="ul-card ul-fade">{(title||action)&&<div className="ul-head">{title&&<h3 className="ul-h">{title}</h3>}{action}</div>}{children}</section>;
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
  if(ARCHIVE_EXT.test(name)){
    const head=new Uint8Array(await file.slice(0,8).arrayBuffer());
    const kindLabel=sniff(head);
    return {name,size:file.size,mime,kind:"note",label:"Archive · "+kindLabel,
      text:`[Attached archive: ${name} (${fmtSize(file.size)}, ${kindLabel}). Its contents have not been extracted yet, so only the name and size are known.]`};
  }
  if(TEXT_EXT.test(name)||mime.startsWith("text/")||mime==="application/json"||mime==="application/xml"){
    const text=await file.slice(0,200000).text();
    return {name,size:file.size,mime,kind:"text",text,label:"Text"};
  }
  const bytes=new Uint8Array(await file.slice(0,2*1048576).arrayBuffer());
  return {name,size:file.size,mime,kind:"binary",label:sniff(bytes),text:printableStrings(bytes)};
}

export default function Home(){
  const [user,setUser]=useState(null),[authChecked,setAuthChecked]=useState(false),[delArm,setDelArm]=useState(false),[state,setState]=useState("idle"),[cap,setCap]=useState("Tap the orb or type a command."),[txt,setTxt]=useState("");
  const [mems,setMems]=useState([]),[mi,setMi]=useState(""),[muted,setMuted]=useState(false),[wake,setWake]=useState(false);
  const [view,setView]=useState("home"),[history,setHistory]=useState([]),[filter,setFilter]=useState(""),[menu,setMenu]=useState("");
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

  // ---- voice profile (inside the app) ----
  function saveMemory(){if(mi.trim()){saveMems([...mems,mi.trim()]);setMi("")}}

  // ---- render helpers ----
  const sp={idle:40,listening:8,thinking:5,speaking:14}[state];
  const stateLabel={idle:"Ready",listening:"Listening…",thinking:"Thinking…",speaking:"Speaking…"}[state];
  const total=history.length;
  const last=history[0];
  const filtered=filter?history.filter(h=>h.cat===filter):history;
  const gated=authChecked&&!user;
  const initial=(name||user?.name||"U").trim()[0]?.toUpperCase()||"U";

  const composer=(
    <div className="ul-composer-wrap">
      {files.length>0&&<div className="ul-files">{files.map((f,i)=>(
        <span key={i} className="ul-file"><b>{f.name}</b><span className="ul-hint">{f.label} · {fmtSize(f.size)}</span>
          <button type="button" aria-label={`Remove ${f.name}`} onClick={()=>setFiles(c=>c.filter((_,j)=>j!==i))}>✕</button></span>
      ))}</div>}
      {fileNote&&<div className="ul-hint" role="status">{fileNote}</div>}
      <form className="ul-composer" onSubmit={e=>{e.preventDefault();if(!txt.trim()&&!files.length)return;ask(txt,files);setTxt("");setFiles([])}}>
        <label className="ul-chip" title="Attach any file" style={{cursor:"pointer"}}>📎<input type="file" multiple style={{display:"none"}} onChange={e=>{addFiles(e.target.files);e.target.value=""}}/></label>
        <input className="ul-input" value={txt} onChange={e=>setTxt(e.target.value)} placeholder={files.length?"Ask about the files…":"Ask Ultron…"} aria-label="Ask Ultron"/>
        <button className="ul-chip primary" type="submit">Send</button>
      </form>
    </div>
  );

  const videosBody=dash.loading?<p className="ul-dim">Loading…</p>
    :dash.google===false?<div><p className="ul-dim">Connect your Google account to see your YouTube videos and calendar.</p><div className="ul-actions"><button className="ul-chip primary" onClick={connectGoogle}>Connect Google</button></div></div>
    :dash.error?<p className="ul-dim">{dash.error}</p>
    :dash.videos.length?dash.videos.map(v=><a key={v.id} className="ul-video" href={v.url}><img src={v.thumb} alt=""/><span><b>{v.title}</b><span className="ul-hint">{v.views.toLocaleString("en-IN")} views</span></span></a>)
    :<p className="ul-dim">No videos found on this channel yet.</p>;

  const eventsBody=dash.events.length?dash.events.map((e,i)=><div key={i} className="ul-ev"><b>{e.title}</b><span className="ul-hint">{e.when?fmt(e.when):""}</span></div>)
    :<p className="ul-dim">{dash.google?"Nothing in the next 7 days.":"Connect Google to see your calendar."}</p>;

  const storesBody=stores.status==="setup"?<p className="ul-dim">Nearby stores need a Google Maps key on the server (GOOGLE_MAPS_API_KEY, with the Places API enabled).</p>
    :stores.error?<p className="ul-dim">{stores.error}</p>
    :stores.list.length?stores.list.map(s=><a key={s.id} className="ul-store" href={s.url||undefined}><b>{s.name}</b><span className="ul-hint">{s.address}</span><span className="ul-hint">{s.rating?`★ ${s.rating}`:""}{s.open===true?" · Open now":s.open===false?" · Closed now":""}</span></a>)
    :<p className="ul-dim">{stores.status==="ok"?"No stores found within 2 km.":"Find shops near you. Uses your location."}</p>;

  const currentVoiceText=vsel.kind==="auto"?"Cloud voice when it's available, the phone's voice otherwise."
    :vsel.kind==="cloud"?(vsel.id?`Using ${vsel.name}.`:"Using the default cloud voice.")
    :(vsel.name?`Using ${vsel.name} on this phone.`:"Using the phone's default voice.");

  return(<div className="ul-app">
    <style>{`html,body{background:#070B16}@keyframes s{to{transform:rotate(360deg)}}@keyframes b{50%{transform:scale(1.12)}}.o{transform-origin:200px 200px}
.ul-app{min-height:100vh;color:#EEF3FF;background:radial-gradient(circle at 88% -8%,rgba(255,122,26,.16),transparent 42%),radial-gradient(circle at -6% 108%,rgba(60,200,255,.14),transparent 45%),#070B16;padding-bottom:110px;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
input,button,textarea{font:inherit}
.ul-top{position:sticky;top:0;z-index:40;display:flex;align-items:center;gap:10px;padding:12px 18px;padding-top:calc(12px + env(safe-area-inset-top));background:rgba(7,11,22,.72);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);border-bottom:1px solid rgba(255,255,255,.06)}
.ul-brand{font-size:22px;letter-spacing:-.5px;background:linear-gradient(90deg,#FF7A1A,#FFB067 35%,#3CC8FF);-webkit-background-clip:text;background-clip:text;color:transparent}
.ul-badge{font-size:12px;font-weight:700}
.ul-wake{font-size:12px;color:#8FA0C4}
.ul-rel{position:relative}
.ul-icon,.ul-avatar{width:40px;height:40px;border-radius:14px;border:1px solid rgba(60,200,255,.22);background:rgba(16,24,46,.7);color:#EEF3FF;cursor:pointer;position:relative;display:grid;place-items:center;font-size:16px;font-weight:800;transition:transform .15s,background .2s,box-shadow .2s}
.ul-icon:hover{background:rgba(60,200,255,.12);box-shadow:0 0 0 3px rgba(60,200,255,.1)}
.ul-avatar{background:linear-gradient(135deg,#FF7A1A,#3CC8FF);color:#0B0F1C;border:0}
.ul-icon:active,.ul-avatar:active{transform:scale(.92)}
.ul-dot{position:absolute;top:-5px;right:-5px;min-width:18px;height:18px;border-radius:9px;background:#FF7A1A;color:#0B0F1C;font-size:11px;font-style:normal;font-weight:800;display:grid;place-items:center;padding:0 5px}
.ul-pop{position:absolute;right:0;top:48px;width:min(300px,86vw);z-index:60;background:rgba(14,20,38,.97);border:1px solid rgba(60,200,255,.25);border-radius:18px;padding:14px;box-shadow:0 20px 50px rgba(0,0,0,.5);text-align:left}
.ul-pop h4{margin:4px 0 8px;font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#3CC8FF}
.ul-pop-row{display:flex;justify-content:space-between;gap:8px;align-items:center;padding:8px 0;border-top:1px solid rgba(255,255,255,.06);font-size:13px}
.ul-grid{display:grid;grid-template-columns:minmax(240px,290px) minmax(0,1fr) minmax(260px,330px);gap:18px;padding:18px;max-width:1280px;margin:0 auto;align-items:start}
.ul-col-l,.ul-col-r{display:flex;flex-direction:column;gap:16px;min-width:0}
.ul-center{display:flex;flex-direction:column;align-items:center;min-width:0;gap:10px}
.ul-single{max-width:760px;margin:0 auto;padding:18px;display:flex;flex-direction:column;gap:16px}
.ul-card{background:linear-gradient(180deg,rgba(20,28,54,.82),rgba(12,17,34,.82));border:1px solid rgba(60,200,255,.12);border-radius:20px;padding:16px;backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);box-shadow:0 12px 40px rgba(0,0,0,.35),inset 0 1px 0 rgba(255,255,255,.04);min-width:0}
.ul-head{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:12px;flex-wrap:wrap}
.ul-h{margin:0;font-size:13px;letter-spacing:.1em;text-transform:uppercase;color:#3CC8FF;font-weight:700}
.ul-cats{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.ul-cat{text-align:left;display:flex;flex-direction:column;gap:6px;padding:12px;border-radius:16px;border:1px solid rgba(255,255,255,.07);background:rgba(8,12,24,.55);color:#EEF3FF;cursor:pointer;transition:transform .2s,border-color .2s}
.ul-cat:hover{border-color:rgba(60,200,255,.4);transform:translateY(-2px)}
.ul-cat:active{transform:scale(.97)}
.ul-cat-t{font-size:11px;font-weight:800;letter-spacing:.06em}
.ul-bar{height:6px;border-radius:6px;background:rgba(255,255,255,.08);overflow:hidden}
.ul-bar i{display:block;height:100%;border-radius:6px;transition:width .7s cubic-bezier(.2,.8,.2,1)}
.ul-recent{display:flex;justify-content:space-between;gap:8px;width:100%;text-align:left;padding:10px 0;background:none;border:0;border-top:1px solid rgba(255,255,255,.06);color:#EEF3FF;cursor:pointer;font-size:14px}
.ul-recent span:first-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
.ul-kv{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:6px 0;font-size:14px}
.ul-tag{font-size:11px;font-weight:700;border:1px solid rgba(255,255,255,.2);border-radius:999px;padding:3px 9px;white-space:nowrap}
.ul-reply{font-size:14px;line-height:1.5;color:#C9D6F2;margin:10px 0;white-space:pre-wrap}
.ul-actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:8px}
.ul-chip{border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.06);color:#EEF3FF;border-radius:999px;padding:7px 13px;font-size:13px;font-weight:600;cursor:pointer;transition:transform .15s,background .2s,border-color .2s}
.ul-chip:hover{background:rgba(255,255,255,.12);border-color:rgba(60,200,255,.45)}
.ul-chip:active{transform:scale(.95)}
.ul-chip:disabled{opacity:.45;cursor:not-allowed}
.ul-chip.primary{background:linear-gradient(135deg,#FF7A1A,#FFB067);color:#0B0F1C;border:0}
.ul-chip.danger{color:#FF8A8A;border-color:rgba(255,100,100,.35)}
.ul-chip.on{background:rgba(60,200,255,.16);border-color:rgba(60,200,255,.5)}
.ul-seg{display:inline-flex;flex-wrap:wrap;gap:4px;padding:4px;border-radius:999px;background:rgba(8,12,24,.6);border:1px solid rgba(255,255,255,.08)}
.ul-seg-b{border:0;background:transparent;color:#8FA0C4;border-radius:999px;padding:8px 14px;font-size:13px;font-weight:700;cursor:pointer;transition:background .25s,color .25s}
.ul-seg-b.on{background:linear-gradient(135deg,#FF7A1A,#FFB067);color:#0B0F1C}
.ul-state{font-size:22px;letter-spacing:.04em;color:#EEF3FF;margin-top:8px;min-height:28px}
.ul-cap{width:100%;max-width:560px;text-align:center;margin:4px 0;padding:14px 18px;border-radius:22px;border:1px solid rgba(255,255,255,.12);background:rgba(14,20,36,.72);font-weight:600;min-height:48px;white-space:pre-wrap;line-height:1.5;box-sizing:border-box;animation:ulFade .4s ease both}
.ul-chips{display:flex;flex-wrap:wrap;gap:8px;justify-content:center;margin:6px 0}
.ul-composer{display:flex;gap:8px;width:100%;max-width:560px}
.ul-composer-wrap{width:100%;max-width:560px}.ul-files{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:6px}.ul-file{display:inline-flex;gap:6px;align-items:center;padding:4px 8px;border-radius:999px;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.14);font-size:12px}.ul-file button{background:none;border:none;color:inherit;cursor:pointer;padding:0 2px}
.ul-input{width:100%;box-sizing:border-box;border-radius:12px;border:1px solid rgba(255,255,255,.14);padding:11px 13px;background:rgba(8,12,24,.65);color:#EEF3FF;outline:none;transition:border-color .2s,box-shadow .2s}
.ul-input:focus{border-color:rgba(60,200,255,.6);box-shadow:0 0 0 3px rgba(60,200,255,.15)}
.ul-filters{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px}
.ul-msg{padding:12px 0;border-top:1px solid rgba(255,255,255,.06)}
.ul-q{display:flex;justify-content:space-between;gap:8px;font-weight:700;flex-wrap:wrap}
.ul-a{margin-top:8px;background:rgba(8,12,24,.55);border-radius:14px;padding:12px}
.ul-a p{margin:0 0 8px;white-space:pre-wrap;line-height:1.5;color:#C9D6F2;font-size:14px}
.ul-row{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:12px 0;border-top:1px solid rgba(255,255,255,.06);flex-wrap:wrap}
.ul-row-main{display:flex;align-items:center;gap:12px;flex:1 1 200px;min-width:0}
.ul-row-x{display:flex;gap:8px;align-items:center;flex-wrap:wrap;min-width:0}
.ul-row-x .ul-input{width:auto;min-width:160px}
.ul-ico{width:36px;height:36px;border-radius:12px;display:grid;place-items:center;flex-shrink:0;font-size:16px;background:rgba(60,200,255,.08);border:1px solid rgba(60,200,255,.28);box-shadow:0 0 14px rgba(60,200,255,.08)}
.ul-hint{display:block;font-size:12px;color:#8FA0C4;margin-top:2px}
.ul-dim{color:#8FA0C4;font-size:13px;margin:0}
.ul-sub{margin:18px 0 4px;font-size:12px;font-weight:700;color:#FFB067;letter-spacing:.08em;text-transform:uppercase}
.ul-addrow{display:flex;gap:8px;margin-top:10px;flex-wrap:wrap}
.ul-addrow .ul-input{flex:1;min-width:200px}
.ul-vrow{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:10px 0;border-top:1px solid rgba(255,255,255,.06);flex-wrap:wrap}
.ul-vrow.on b{color:#FFB067}
.ul-menu-row{display:flex;align-items:center;gap:8px;padding:10px 0;border-top:1px solid rgba(255,255,255,.06);flex-wrap:wrap}
.ul-menu-row b{flex:1;min-width:120px}
.ul-range{accent-color:#FF7A1A;width:170px}
.ul-video{display:flex;gap:10px;align-items:center;padding:8px 0;color:#EEF3FF;text-decoration:none;border-top:1px solid rgba(255,255,255,.06);transition:background .2s}
.ul-video:hover{background:rgba(255,255,255,.03)}
.ul-video img{width:96px;height:54px;object-fit:cover;border-radius:10px;flex-shrink:0;background:#111a33}
.ul-video span{min-width:0;display:flex;flex-direction:column;font-size:13px;line-height:1.35}
.ul-video b{overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
.ul-ev,.ul-store{display:flex;flex-direction:column;gap:2px;padding:9px 0;border-top:1px solid rgba(255,255,255,.06);font-size:13px;color:#EEF3FF;text-decoration:none}
.ul-toggle{position:relative;width:46px;height:26px;border-radius:999px;border:0;background:rgba(255,255,255,.14);cursor:pointer;transition:background .25s;flex-shrink:0;padding:0}
.ul-toggle:disabled{opacity:.4;cursor:not-allowed}
.ul-toggle span{position:absolute;top:3px;left:3px;width:20px;height:20px;border-radius:50%;background:#fff;transition:transform .25s cubic-bezier(.2,.8,.2,1)}
.ul-toggle.on{background:linear-gradient(90deg,#FF7A1A,#FFB067)}
.ul-toggle.on span{transform:translateX(20px)}
.ul-nav{position:fixed;left:50%;bottom:calc(14px + env(safe-area-inset-bottom));transform:translateX(-50%);display:flex;gap:6px;padding:8px;border-radius:26px;background:rgba(12,18,36,.88);border:1px solid rgba(60,200,255,.16);backdrop-filter:blur(16px);-webkit-backdrop-filter:blur(16px);z-index:50;box-shadow:0 14px 40px rgba(0,0,0,.45)}
.ul-nav button{width:58px;height:46px;border-radius:16px;border:0;background:transparent;color:#8FA0C4;cursor:pointer;font-size:18px;transition:background .25s,color .25s,transform .2s}
.ul-nav button:active{transform:scale(.92)}
.ul-nav button.on{background:linear-gradient(135deg,rgba(255,122,26,.22),rgba(60,200,255,.22));color:#fff;box-shadow:inset 0 0 0 1px rgba(60,200,255,.4)}
.ul-fade{animation:ulFade .45s cubic-bezier(.2,.8,.2,1) both}
@keyframes ulFade{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
@media (max-width:980px){.ul-grid{grid-template-columns:1fr;padding:14px;gap:16px}.ul-center{order:-1}.ul-col-l{order:1}.ul-col-r{order:2}}
@media (max-width:520px){.ul-brand{font-size:19px}.ul-wake{display:none}.ul-cat{padding:10px}.ul-row-x .ul-input{min-width:0;width:100%}}
@media (prefers-reduced-motion:reduce){.ul-fade,.ul-cap{animation:none}.ul-cat,.ul-chip,.ul-btn{transition:none}}
`}</style>

    <header className="ul-top">
      <b className="ul-brand">ULTRON</b>
      {inApp&&spk?.status==="ok"&&<span className="ul-badge" style={{color:spk.match?"#3CC8FF":"#FFB067"}}>🎙 {spk.match?spk.name:"Unknown voice"}</span>}
      {wake&&<span className="ul-wake">👂 Say "Hey Ultron"</span>}
      <span style={{flex:1}}/>
      <div className="ul-rel">
        <button className="ul-icon" aria-label="Notifications" onClick={()=>setMenu(menu==="notif"?"":"notif")}>
          🔔
        </button>
        {menu==="notif"&&<div className="ul-pop ul-fade">
          <h4>Recent actions</h4>
          {history.filter(h=>h.actions).slice(0,5).map(h=><div key={h.id} className="ul-pop-row"><span>{h.q}</span><span className="ul-hint">{ago(h.t)}</span></div>)}
          {!history.some(h=>h.actions)&&<p className="ul-dim">Actions Ultron runs for you appear here.</p>}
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
          <Card title="Previous search history" action={<button className="ul-chip" onClick={()=>setView("chat")}>View all</button>}>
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
          <Card title="Recent commands">
            {history.slice(0,5).map(h=><button key={h.id} className="ul-recent" onClick={()=>{setCap(h.reply);lastReply.current=h.reply}}><span>{h.q}</span><span className="ul-hint" style={{whiteSpace:"nowrap"}}>{ago(h.t)}</span></button>)}
            {!total&&<p className="ul-dim">No commands yet.</p>}
          </Card>
        </aside>

        <section className="ul-center">
          <div style={{display:"flex",justifyContent:"center"}}>
            <svg onClick={listen} viewBox="0 0 400 400" width="300" style={{maxWidth:"72vw",cursor:"pointer",filter:"drop-shadow(0 0 30px rgba(255,122,26,.4))"}}>
              <defs><radialGradient id="c"><stop offset="0" stopColor="#fff"/><stop offset=".25" stopColor="#FFE0C2"/><stop offset=".6" stopColor="#FF7A1A"/><stop offset="1" stopColor="#FF7A1A" stopOpacity="0"/></radialGradient></defs>
              <circle className="o" cx="200" cy="200" r="185" fill="none" stroke="#FF7A1A" strokeWidth="3" strokeDasharray="46 18 8 18" style={{animation:`s ${sp}s linear infinite`}}/>
              <circle className="o" cx="200" cy="200" r="165" fill="none" stroke="#3CC8FF" strokeWidth="9" strokeDasharray="130 70" opacity=".8" style={{animation:`s ${sp/2}s linear infinite reverse`}}/>
              <circle cx="200" cy="200" r="140" fill="none" stroke="#FFB067" strokeWidth="2"/>
              {ticks.map(i=><line key={i} x1="200" x2="200" y1={i%6?70:66} y2={i%6?76:80} stroke={i%6?"#3CC8FF":"#FF7A1A"} strokeWidth="1.5" transform={`rotate(${i*5} 200 200)`}/>)}
              <circle className="o" cx="200" cy="200" r="95" fill="url(#c)" style={{animation:`b ${state==="speaking"?.6:3.5}s ease-in-out infinite`}}/>
              <circle cx="200" cy="200" r="22" fill="none" stroke="#fff" strokeWidth="4"/><circle cx="200" cy="200" r="11" fill="#fff"/>
            </svg>
          </div>
          <div className="ul-state">{stateLabel}</div>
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
          <Card title="Searched by command">
            {last?<>
              <div className="ul-kv"><span className="ul-dim">Title</span><b style={{textAlign:"right"}}>{last.q}</b></div>
              <div className="ul-kv"><span className="ul-dim">Category</span><span className="ul-tag" style={{color:catColor(last.cat),borderColor:catColor(last.cat)}}>{last.cat}</span></div>
              <div className="ul-kv"><span className="ul-dim">Answered</span><span>{ago(last.t)}</span></div>
              <p className="ul-reply">{last.reply.slice(0,240)}{last.reply.length>240?"…":""}</p>
              <div className="ul-actions">
                <button className="ul-chip" onClick={()=>speak(last.reply)}>🔊 Read aloud</button>
                <button className="ul-chip" onClick={()=>setView("chat")}>Full conversation</button>
              </div>
            </>:<p className="ul-dim">The result of your last command appears here.</p>}
          </Card>
          <Card title="Videos" action={<button className="ul-chip" onClick={()=>loadDash()} disabled={dash.loading}>{dash.loading?"Loading…":"Refresh"}</button>}>
            {videosBody}
          </Card>
          <Card title="Upcoming">{eventsBody}</Card>
          <Card title="Nearby stores" action={<button className="ul-chip" onClick={findStores} disabled={stores.loading}>{stores.loading?"Finding…":"Find"}</button>}>
            {storesBody}
          </Card>
        </aside>
      </div>}

      {!gated&&view==="chat"&&<div className="ul-single ul-fade">
        <Card title="Conversation" action={filter?<button className="ul-chip" onClick={()=>setFilter("")}>{filter} ✕</button>:null}>
          <div className="ul-filters">
            {["",...CATS.map(c=>c[0])].map(c=><button key={c||"all"} className={"ul-chip"+(filter===c?" on":"")} onClick={()=>setFilter(c)}>{c||"All"}</button>)}
          </div>
          {filtered.length?filtered.map(h=><div key={h.id} className="ul-msg ul-fade">
            <div className="ul-q"><span>{h.q}</span><span className="ul-hint">{h.cat} · {ago(h.t)}</span></div>
            <div className="ul-a"><p>{h.reply}</p><button className="ul-chip" onClick={()=>speak(h.reply)}>🔊 Replay</button></div>
          </div>):<p className="ul-dim">No conversation{filter?` in ${filter} yet`:" yet"}. Ask Ultron something below.</p>}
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
        <Card title="Account">
          {user?<Row icon="👤" title={user.name||user.email||"Signed in"} hint={user.email||"Signed in with Google."}>
            <button className="ul-chip" onClick={signOut}>Sign out</button>
          </Row>:<Row icon="🔑" title="Sign in" hint="Sign in with Google. Your memories, Google connection and voice choice are saved to your account.">
            <button className="ul-chip primary" onClick={connectGoogle}>Sign in with Google</button>
          </Row>}
          <Row icon="👤" title="Your name" hint={name?`Shown on your profile: ${name}`:"Shown on your profile."}>
            <input className="ul-input" value={nameIn} placeholder={name||"Your name"} aria-label="Your name" onChange={e=>setNameIn(e.target.value)}/>
            <button className="ul-chip" onClick={saveName}>Save</button>
          </Row>
          <Row icon="🔗" title="Google account" hint={dash.google?"Connected. YouTube videos and calendar are live.":"Not connected. Connect to see YouTube and calendar."}>
            <button className="ul-chip" onClick={connectGoogle}>{dash.google?"Reconnect":"Connect"}</button>
          </Row>
          {user&&<Row icon="🗑" title="Delete account" hint="Removes your memories, Google connection and saved calls from Ultron.">
            <button className="ul-chip danger" onClick={deleteAccount}>{delArm?"Tap again to delete":"Delete account"}</button>
          </Row>}
          <Row icon="🧠" title="Memory" hint="Things Ultron always remembers about you.">
            <button className="ul-chip" onClick={()=>setView("memory")}>Open memory</button>
          </Row>
        </Card>

        <Card title="Ultron voice">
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

        <Card title="Voice">
          <Row icon="🔊" title="Voice replies" hint="Ultron speaks its answers aloud.">
            <Toggle on={!muted} label="Voice replies" onChange={v=>{setMuted(!v);if(!v)stopVoice()}}/>
          </Row>
          <Row icon="👂" title="Wake word" hint='Say "Hey Ultron" to give a command (Chrome or the app).'>
            <Toggle on={wake} label="Wake word" onChange={()=>toggleWake()}/>
          </Row>
          <Row icon="▶️" title="Test voice" hint="Hear how replies sound.">
            <button className="ul-chip" onClick={()=>speak("Ultron is ready.")}>Play</button>
          </Row>
          {inApp&&<>
            <div className="ul-sub">Voice profile</div>
            <p className="ul-hint" style={{marginTop:0}}>{voice.enrolled?`Saved for ${voice.name}. Recognised on this phone.`:"Not set up. Record 3 short samples, then save."}</p>
            <div className="ul-addrow"><input className="ul-input" value={vn} onChange={e=>setVn(e.target.value)} placeholder="Your name" aria-label="Voice profile name"/></div>
            <div className="ul-actions">
              <button className="ul-chip" onClick={()=>{setVmsg("Recording… speak normally for 4 seconds.");window.UltronSpeech?.enrollSample()}}>🎙 Record sample ({voice.samples}/3)</button>
              <button className="ul-chip primary" disabled={voice.samples<2||!vn.trim()} onClick={()=>window.UltronSpeech?.saveVoice(vn)}>Save voice</button>
              <button className="ul-chip danger" onClick={()=>window.UltronSpeech?.forgetVoice()}>Forget my voice</button>
            </div>
            {vmsg&&<p className="ul-hint" style={{fontSize:13,marginTop:8}}>{vmsg}</p>}
            <p className="ul-hint">Stored only on this phone, as numbers and never as audio. Voice matching is approximate and never runs actions.</p>
          </>}
        </Card>

        {inApp&&nat&&<Card title="Floating orb and phone">
          <Row icon="🔮" title="Floating orb" hint={nat.overlayAllowed?"Shows Ultron over other apps.":"Needs the 'Display over other apps' permission. Turning it on asks for it."}>
            <Toggle on={nat.orbOn} label="Floating orb" onChange={v=>{window.UltronNative?.setOrb?.(v);setTimeout(refreshNative,700)}}/>
          </Row>
          <Row icon="◐" title="Orb transparency" hint={`${nat.orbOpacity??100}% opaque. Lower is more see-through.`}>
            <input type="range" className="ul-range" min={30} max={100} value={nat.orbOpacity??100} aria-label="Orb transparency"
              onChange={e=>{const v=+e.target.value;setNat(n=>({...n,orbOpacity:v}));window.UltronNative?.setOrbOpacity?.(v)}}/>
          </Row>
          <Row icon="▢" title="Menu background" hint={`${nat.panelOpacity??94}% solid. Lower is more see-through.`}>
            <input type="range" className="ul-range" min={10} max={100} value={nat.panelOpacity??94} aria-label="Menu background solidity"
              onChange={e=>{const v=+e.target.value;setNat(n=>({...n,panelOpacity:v}));window.UltronNative?.setPanelOpacity?.(v)}}/>
          </Row>
          <Row icon="🧲" title="Snap to edges" hint="Moves the orb to the nearest screen edge after a drag.">
            <Toggle on={nat.snapEdges} label="Snap to edges" onChange={v=>{window.UltronNative?.setSnapEdges?.(v);refreshNative()}}/>
          </Row>
          <Row icon="✨" title="Orb animations" hint="Breathing and pulse on the floating orb.">
            <Toggle on={nat.orbAnimations} label="Orb animations" onChange={v=>{window.UltronNative?.setOrbAnimations?.(v);refreshNative()}}/>
          </Row>
          <Row icon="↺" title="Reset orb position" hint="Puts the orb back in its default place.">
            <button className="ul-chip" onClick={resetOrb}>Reset</button>
          </Row>
          <Row icon="👋" title="Unlock greeting" hint="After an hour unused, Ultron greets you on unlock and offers your notifications.">
            <Toggle on={nat.greeting} label="Unlock greeting" onChange={v=>{window.UltronNative?.setGreeting?.(v);refreshNative()}}/>
          </Row>
          <Row icon="🔔" title="Notification access" hint={nat.notificationAccess?"Allowed. Ultron can read your notifications.":"Not allowed. Allow it to hear your notifications."}>
            <button className="ul-chip" onClick={()=>window.UltronNative?.openNotificationAccess?.()}>{nat.notificationAccess?"Manage":"Allow"}</button>
          </Row>
          <Row icon="🛡" title="Device" hint={nat.registered?`Registered. Last unlock: ${nat.lastUnlock}.`:"Not registered yet. Register from the app's main screen."}>
            <span className="ul-tag">{nat.registered?"Trusted":"Not set up"}</span>
          </Row>
        </Card>}

        {inApp&&nat&&<Card title="Floating orb menu">
          <p className="ul-hint" style={{marginTop:0}}>Tap the orb to talk to Ultron. Hold it to open this menu. Choose what the menu shows and in what order.</p>
          {menuCfg.map((m,i)=><div key={m.id} className="ul-menu-row">
            <span className="ul-ico">{MENU_ICON[m.id]||"•"}</span>
            <b>{MENU_LABEL[m.id]||m.id}</b>
            <button className="ul-chip" aria-label={"Move "+(MENU_LABEL[m.id]||m.id)+" up"} disabled={i===0} onClick={()=>moveMenu(i,-1)}>↑</button>
            <button className="ul-chip" aria-label={"Move "+(MENU_LABEL[m.id]||m.id)+" down"} disabled={i===menuCfg.length-1} onClick={()=>moveMenu(i,1)}>↓</button>
            <Toggle on={m.on} label={MENU_LABEL[m.id]||m.id} disabled={m.id==="hide"} onChange={v=>toggleMenu(i,v)}/>
          </div>)}
          <div className="ul-actions"><button className="ul-chip" onClick={resetMenu}>Reset menu</button></div>
        </Card>}

        <Card title="Data">
          <Row icon="🗂" title="Chat history" hint={`${total} command${total===1?"":"s"} saved in this browser.`}>
            <button className="ul-chip danger" onClick={clearHistory} disabled={!total}>Clear history</button>
          </Row>
          <Row icon="⬇️" title="Export history" hint={inApp?"Export is available in the browser.":"Download your history as a file."}>
            <button className="ul-chip" onClick={exportHistory} disabled={!total||inApp}>Export</button>
          </Row>
        </Card>
      </div>}
    </main>

    <nav className="ul-nav" aria-label="Main">
      {[["home","🏠","Home"],["chat","💬","Chat"],["memory","🧠","Memory"],["settings","⚙️","Settings"]].map(([v,icon,label])=>
        <button key={v} className={view===v?"on":""} aria-label={label} title={label} onClick={()=>{setView(v);setMenu("")}}>{icon}</button>)}
    </nav>
  </div>);
}
