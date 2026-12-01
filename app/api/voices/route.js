// Lists the voices on the ElevenLabs account, so the user can choose Ultron's voice in Settings.
import {currentUid} from "../../../lib/auth";
export async function POST(req){
  if(!(await currentUid(req)))return Response.json({error:"Sign in first."},{status:401});
  const key=process.env.ELEVENLABS_API_KEY;
  if(!key)return Response.json({status:"setup",voices:[]});
  const r=await fetch("https://api.elevenlabs.io/v1/voices",{headers:{"xi-api-key":key}});
  if(!r.ok)return Response.json({error:"ElevenLabs error "+r.status},{status:502});
  const d=await r.json();
  return Response.json({status:"ok",voices:(d.voices||[]).map(v=>({id:v.voice_id,name:v.name,category:v.category||""}))});
}
