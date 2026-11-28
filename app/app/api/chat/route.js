export async function POST(req){
  const {message,memories=[],history=[],passcode}=await req.json();
  if(!process.env.APP_PASSCODE||passcode!==process.env.APP_PASSCODE)return Response.json({error:"Wrong passcode"},{status:401});
  if(!process.env.GEMINI_API_KEY||!process.env.GEMINI_MODEL)return Response.json({error:"Gemini key or model missing in env vars"},{status:500});
  const sys="You are ULTRON, a personal voice assistant. Be confident, short and a little witty. Reply in English or Hinglish, matching the user. Never invent numbers; say you don't know. You cannot send, post or upload anything yet; offer drafts instead. Never touch money, trades or passwords. Known facts about the user: "+(memories.join("; ")||"none yet");
  const contents=[...history.slice(-10).map(h=>({role:h.role,parts:[{text:h.text}]})),{role:"user",parts:[{text:message}]}];
  const r=await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${process.env.GEMINI_MODEL}:generateContent`,{method:"POST",headers:{"x-goog-api-key":process.env.GEMINI_API_KEY,"Content-Type":"application/json"},body:JSON.stringify({systemInstruction:{parts:[{text:sys}]},contents})});
  const d=await r.json();
  if(!r.ok)return Response.json({error:d.error?.message||"Gemini error "+r.status},{status:r.status});
  return Response.json({reply:d.candidates?.[0]?.content?.parts?.map(p=>p.text).join("")||"I have no answer for that."});
}
