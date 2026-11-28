export async function POST(req){
  const {text,passcode}=await req.json();
  if(!process.env.APP_PASSCODE||passcode!==process.env.APP_PASSCODE)return new Response("Wrong passcode",{status:401});
  const id=process.env.ELEVENLABS_VOICE_ID,key=process.env.ELEVENLABS_API_KEY;
  if(!id||!key)return new Response("ElevenLabs key or voice missing",{status:500});
  const r=await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${id}`,{method:"POST",headers:{"xi-api-key":key,"Content-Type":"application/json"},body:JSON.stringify({text:text.slice(0,800),model_id:process.env.ELEVENLABS_MODEL_ID||"eleven_multilingual_v2"})});
  if(!r.ok)return new Response(await r.text(),{status:r.status});
  return new Response(r.body,{headers:{"Content-Type":"audio/mpeg"}});
}
