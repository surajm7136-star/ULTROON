import {currentUid} from "../../../lib/auth";
import {spend} from "../../../lib/limits";
export async function POST(req){
  const uid=await currentUid(req);
  if(!uid)return new Response("Sign in first.",{status:401});
  try{await spend(uid,"voice")}catch(e){return new Response(e.message,{status:e.status||500})}
  const {text,voiceId}=await req.json();
  // A voice chosen in Settings wins when it looks like an ElevenLabs voice id; otherwise the default voice is used.
  const id=/^[A-Za-z0-9]{10,40}$/.test(voiceId||"")?voiceId:process.env.ELEVENLABS_VOICE_ID,key=process.env.ELEVENLABS_API_KEY;
  if(!id||!key)return new Response("ElevenLabs key or voice missing",{status:500});
  const r=await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${id}`,{method:"POST",headers:{"xi-api-key":key,"Content-Type":"application/json"},body:JSON.stringify({text:String(text||"").slice(0,800),model_id:process.env.ELEVENLABS_MODEL_ID||"eleven_multilingual_v2"})});
  if(!r.ok)return new Response(await r.text(),{status:r.status});
  return new Response(r.body,{headers:{"Content-Type":"audio/mpeg"}});
}
