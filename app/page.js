"use client";
import {useState,useEffect,useRef} from "react";
import {runDevice} from "../lib/device";
const ticks=[...Array(72)].map((_,i)=>i);
const fmt=s=>{const d=new Date(s);return isNaN(d)?s:d.toLocaleString("en-IN",{timeZone:"Asia/Kolkata",weekday:"short",day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"})};
const chips=[["Daily briefing","Give me my daily briefing: today's events, how my channel did this week, and unanswered comments."],["Channel stats","How did my channel do this week?"],["Reply to comments","Draft replies to my latest unanswered comments."]];
export default function Home(){
  const [pass,setPass]=useState(""),[state,setState]=useState("idle"),[cap,setCap]=useState("Tap the orb or type a command."),[txt,setTxt]=useState("");
  const [mems,setMems]=useState([]),[mi,setMi]=useState(""),[show,setShow]=useState(false),[muted,setMuted]=useState(false),[appr,setAppr]=useState([]),[wake,setWake]=useState(false);
  const hist=useRef([]),audio=useRef(null),askRef=useRef(),listenRef=useRef(),lastReply=useRef("");
  const [inApp,setInApp]=useState(false),[voice,setVoice]=useState({enrolled:false,name:"",samples:0}),[spk,setSpk]=useState(null),[vn,setVn]=useState(""),[vmsg,setVmsg]=useState("");
  useEffect(()=>{setPass(localStorage.getItem("up")||"");setWake(localStorage.getItem("uw")==="1");try{setMems(JSON.parse(localStorage.getItem("um")||"[]"))}catch{}},[]);
  // Voice ID: the app reports the saved profile and each recognised speaker through this handler.
  useEffect(()=>{
    setInApp(!!window.UltronSpeech);
    const refresh=()=>{try{const s=JSON.parse(window.UltronSpeech?.voiceStatus?.()||"{}");setVoice({enrolled:!!s.enrolled,name:s.name||"",samples:s.samples||0})}catch{}};
    refresh();
    window.__ultronVoice=(type,json)=>{
      let d={};try{d=JSON.parse(json)}catch{}
      if(type==="speaker")setSpk(d);
      else if(type==="enroll"){
        const why={"not-allowed":"Allow the microphone first.","mic-busy":"Microphone is busy. Try again in a moment.","too-quiet":"Too quiet. Speak clearly for about 4 seconds."};
        setVmsg(d.ok?`Sample ${d.count} saved. ${d.count<3?"Record at least one more, then save.":"You can save your voice now."}`:(why[d.reason]||"Sample failed. Try again."));
        refresh();
      } else if(type==="saved"){setVmsg(d.ok?`Voice saved for ${d.name}.`:"Record at least 2 samples first.");refresh()}
      else if(type==="forgotten"){setVmsg("Voice profile deleted.");setSpk(null);refresh()}
    };
    return()=>{delete window.__ultronVoice};
  },[]);
  const saveMems=m=>{setMems(m);localStorage.setItem("um",JSON.stringify(m))};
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
  // Voice reply pipeline: cloud voice first, then the phone's voice, then the browser voice.
  async function speak(t){
    stopVoice();
    if(muted){setState("idle");return}
    const say=cleanForSpeech(t);
    if(!say){setState("idle");return}
    try{
      const r=await fetch("/api/tts",{method:"POST",body:JSON.stringify({text:say,passcode:pass})});
      if(!r.ok)throw new Error("cloud voice "+r.status);
      const a=new Audio(URL.createObjectURL(await r.blob()));audio.current=a;
      setState("speaking");a.onended=()=>setState("idle");await a.play();
    }catch(e){
      // Cloud voice unavailable (quota, outage, offline): use a fallback voice. The text is already on screen.
      console.warn("Ultron voice fallback:",e.message);
      if(window.UltronSpeech?.speak){
        window.__ultronTtsEnd=()=>setState("idle");
        setState("speaking");
        window.UltronSpeech.speak(say);
        return;
      }
      if(window.speechSynthesis){
        const u=new SpeechSynthesisUtterance(say);
        u.lang="en-IN";
        u.onend=()=>setState("idle");u.onerror=()=>setState("idle");
        setState("speaking");window.speechSynthesis.speak(u);
        return;
      }
      setState("idle");
    }
  }
  async function ask(q){
    if(!q.trim())return;
    // Local command words are handled on the phone, without a server call.
    const word=q.trim().toLowerCase().replace(/[.!?]+$/,"");
    if(word==="stop"||word==="be quiet"||word==="silence"){stopVoice();setState("idle");setCap("Stopped.");return}
    if(word==="repeat"||word==="repeat that"||word==="say that again"){
      if(lastReply.current){setCap(lastReply.current);speak(lastReply.current)}else setCap("Nothing to repeat yet.");
      return;
    }
    if(!pass){setCap("Set your passcode in Settings first.");setShow(true);return}
    setState("thinking");setCap(q);setAppr([]);
    try{
      const r=await fetch("/api/chat",{method:"POST",body:JSON.stringify({message:q,memories:mems,history:hist.current,passcode:pass})});
      const d=await r.json();if(!r.ok)throw new Error(d.error);
      hist.current.push({role:"user",text:q},{role:"model",text:d.reply});
      lastReply.current=d.reply;
      setCap(d.reply);if(d.approvals)setAppr(d.approvals.map((a,i)=>({...a,id:Date.now()+"-"+i})));
      speak(d.reply);
    }catch(e){setCap("Error: "+e.message);setState("idle")}
  }
  async function decide(a,yes){
    const rest=appr.filter(x=>x.id!==a.id);setAppr(rest);
    if(!yes){
      setCap("Cancelled. Nothing was done.");
      if(a.approvalId)fetch("/api/approve",{method:"POST",body:JSON.stringify({approvalId:a.approvalId,decision:"reject",passcode:pass})}).catch(()=>{});
      return;
    }
    if(a.tool==="device_action"){
      runDevice(a.args).then(m=>setCap(m)).catch(e=>{setCap("Error: "+e.message);setAppr(p=>[...p,a])});
      return;
    }
    setState("thinking");
    try{
      const r=await fetch("/api/approve",{method:"POST",body:JSON.stringify({tool:a.tool,args:a.args,approvalId:a.approvalId,passcode:pass})});
      const d=await r.json();if(!r.ok)throw new Error(d.error);
      setCap(d.message);if(!rest.length)speak(d.message);else setState("idle");
    }catch(e){setCap("Error: "+e.message);setState("idle");setAppr(p=>[...p,a])}
  }
  const editText=(id,t)=>setAppr(p=>p.map(x=>x.id===id?{...x,args:{...x.args,text:t}}:x));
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
  function toggleWake(){const v=!wake;setWake(v);localStorage.setItem("uw",v?"1":"0")}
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
    r.onerror=ev=>{if(ev.error==="not-allowed"||ev.error==="service-not-allowed"){done=true;setWake(false);localStorage.setItem("uw","0");setCap("Mic blocked. Allow it in Chrome settings.")}};
    try{r.start()}catch{}
    return()=>{done=true;r.onend=null;try{r.abort()}catch{}};
  },[wake,state]);
  const sp={idle:40,listening:8,thinking:5,speaking:14}[state];
  return(<main style={{minHeight:"100vh",padding:"env(safe-area-inset-top) 16px 40px",maxWidth:560,margin:"0 auto",background:"radial-gradient(circle at 90% 0,rgba(255,122,26,.25),transparent 45%),radial-gradient(circle at 5% 100%,rgba(46,107,255,.25),transparent 50%)"}}>
    <style>{`@keyframes s{to{transform:rotate(360deg)}}@keyframes b{50%{transform:scale(1.12)}}.o{transform-origin:200px 200px}input,button,textarea{font:inherit}`}</style>
    <div style={{display:"flex",alignItems:"center",padding:"14px 0"}}>
      <b style={{fontSize:22,letterSpacing:-1,background:"linear-gradient(90deg,#FF7A1A,#FFB067 35%,#3CC8FF)",WebkitBackgroundClip:"text",color:"transparent"}}>ULTRON</b>
      {wake&&<span style={{marginLeft:10,fontSize:12,color:"#9FB0D6"}}>👂 Say "Hey Ultron"</span>}
      {inApp&&spk?.status==="ok"&&<span style={{marginLeft:10,fontSize:12,color:spk.match?"#3CC8FF":"#FFB067"}}>🎙 {spk.match?spk.name:"Unknown voice"}</span>}
      <span style={{flex:1}}/><button onClick={()=>setShow(!show)} style={btn}>⚙️</button>
    </div>
    {show&&<div style={{background:"#F7F8FC",color:"#0E1424",borderRadius:20,padding:16,marginBottom:12}}>
      <b>Passcode</b><br/><input type="password" value={pass} onChange={e=>{setPass(e.target.value);localStorage.setItem("up",e.target.value)}} placeholder="Your APP_PASSCODE" style={inp}/>
      <p><b>Memory</b></p>{mems.map((m,i)=><div key={i} style={{display:"flex",justifyContent:"space-between",padding:"4px 0"}}>{m}<button onClick={()=>saveMems(mems.filter((_,j)=>j!==i))} style={{...btn,color:"#DC2626",background:"none"}}>Delete</button></div>)}
      <input value={mi} onChange={e=>setMi(e.target.value)} placeholder="e.g. My channel is Beyond The Unknown" style={inp}/>
      <button style={{...btn,background:"#FF7A1A",marginTop:8}} onClick={()=>{if(mi.trim()){saveMems([...mems,mi.trim()]);setMi("")}}}>Add memory</button>
      <button style={{...btn,marginTop:8,marginLeft:8}} onClick={()=>setMuted(!muted)}>{muted?"🔇 Voice off":"🔊 Voice on"}</button>
      <button style={{...btn,marginTop:8,marginLeft:8,background:wake?"#FF7A1A":"#fff"}} onClick={toggleWake}>{wake?"👂 Wake word on":"👂 Wake word off"}</button>
      <p><b>Voice profile</b></p>
      {!inApp?<div style={{fontSize:13,color:"#5b6478"}}>Voice recognition works in the Ultron app.</div>:<>
        <div style={{fontSize:13,color:"#5b6478",marginBottom:6}}>{voice.enrolled?`Saved for ${voice.name}. Ultron recognises this voice on this phone.`:"Not set up yet. Record 3 short samples, then save."}</div>
        <input value={vn} onChange={e=>setVn(e.target.value)} placeholder="Your name" style={inp}/>
        <button style={{...btn,marginTop:8}} onClick={()=>{setVmsg("Recording… speak normally for 4 seconds.");window.UltronSpeech.enrollSample()}}>🎙 Record sample ({voice.samples}/3)</button>
        <button style={{...btn,marginTop:8,marginLeft:8,background:"#FF7A1A"}} disabled={voice.samples<2||!vn.trim()} onClick={()=>window.UltronSpeech.saveVoice(vn)}>Save voice</button>
        <button style={{...btn,marginTop:8,marginLeft:8,color:"#DC2626"}} onClick={()=>window.UltronSpeech.forgetVoice()}>Forget my voice</button>
        {vmsg&&<div style={{fontSize:13,marginTop:6}}>{vmsg}</div>}
        <p style={{fontSize:12,color:"#5b6478"}}>Stored only on this phone, as numbers and never as audio. Voice matching is approximate and never approves actions. Approvals still need your fingerprint or face.</p>
      </>}
    </div>}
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
    <div style={{textAlign:"center",margin:"8px 0 14px",padding:"12px 18px",borderRadius:22,border:"1px solid rgba(255,255,255,.14)",background:"rgba(14,20,36,.72)",fontWeight:700,minHeight:48,whiteSpace:"pre-wrap"}}>{cap}</div>
    {appr.map(a=><div key={a.id} style={{background:"#F7F8FC",color:"#0E1424",border:"2px solid #FF7A1A",borderRadius:20,padding:16,marginBottom:12}}>
      {a.tool==="create_event"?<>
        <b>Approval needed: add to calendar</b>
        <div style={{margin:"8px 0"}}><b>{a.args?.title}</b><br/>{fmt(a.args?.start)} to {fmt(a.args?.end)}</div>
      </>:a.tool==="device_action"?<>
        <b>Approval needed: phone action</b>
        <div style={{margin:"8px 0"}}><b>{a.label}</b></div>
      </>:<>
        <b>Approval needed: public reply</b>
        <div style={{margin:"8px 0",fontSize:14}}><b>{a.original?.author}:</b> {a.original?.text}</div>
        <textarea value={a.args.text} onChange={e=>editText(a.id,e.target.value)} rows={3} style={{...inp,resize:"vertical"}}/>
      </>}
      <div style={{marginTop:8}}>
        <button style={{...btn,background:"#FF7A1A"}} onClick={()=>decide(a,true)}>Approve</button>
        <button style={{...btn,marginLeft:8,border:"1.5px solid #DC2626",color:"#DC2626",background:"none"}} onClick={()=>decide(a,false)}>Cancel</button>
      </div>
    </div>)}
    <div style={{display:"flex",flexWrap:"wrap",gap:8,justifyContent:"center",marginBottom:12}}>
      {chips.map(([l,q])=><button key={l} onClick={()=>ask(q)} style={{background:"rgba(14,20,36,.72)",color:"#fff",border:"1px solid rgba(255,255,255,.14)",borderRadius:20,padding:"7px 13px",cursor:"pointer"}}>{l}</button>)}
    </div>
    <form onSubmit={e=>{e.preventDefault();ask(txt);setTxt("")}} style={{display:"flex",gap:8}}>
      <input value={txt} onChange={e=>setTxt(e.target.value)} placeholder="Ask Ultron…" style={{...inp,flex:1,background:"rgba(14,20,36,.72)",color:"#fff",border:"1px solid rgba(255,255,255,.14)"}}/>
      <button style={{...btn,background:"#FF7A1A"}}>Send</button>
    </form>
  </main>)
}
const btn={border:0,borderRadius:12,padding:"10px 14px",fontWeight:700,cursor:"pointer",background:"#fff",color:"#0E1424"};
const inp={width:"100%",borderRadius:12,border:"1px solid #cbd2e3",padding:"11px 13px",boxSizing:"border-box"};
