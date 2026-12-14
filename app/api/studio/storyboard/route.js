import {currentUid} from "../../../../lib/auth";
import {normalizeShots} from "../../../../lib/studio";

// Splits a story idea into shots for the timeline. Gemini writes the shots; the user edits them before rendering.
export const dynamic="force-dynamic";

export async function POST(req){
  const uid=await currentUid(req);
  if(!uid)return Response.json({error:"Sign in to plan a Studio video."},{status:401});
  const body=await req.json().catch(()=>({}));
  const story=String(body?.story||"").replace(/\s+/g," ").trim().slice(0,600);
  if(story.length<10)return Response.json({error:"Write a short story idea of at least a few words."},{status:400});
  const key=process.env.GEMINI_API_KEY;
  const model=(process.env.GEMINI_MODEL||"").replace(/^models\//,"");
  if(!key||!model)return Response.json({error:"Gemini key or model missing in env vars"},{status:500});

  const prompt=`Split this story idea into 4 to 6 shots for a vertical YouTube Short of 30 to 45 seconds: ${story}. `+
    'Each shot has "line" (the spoken narration for that shot, one or two sentences), "camera" ("orbit" for a slow turn around the character, "push" for a slow move in, or "static" for a steady frame) and "seconds" (a whole number from 3 to 9). '+
    'Return only JSON: {"shots":[{"line":"...","camera":"orbit","seconds":5}]}';
  const r=await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,{
    method:"POST",
    headers:{"x-goog-api-key":key,"Content-Type":"application/json"},
    body:JSON.stringify({contents:[{role:"user",parts:[{text:prompt}]}],generationConfig:{responseMimeType:"application/json"}}),
  });
  const d=await r.json().catch(()=>({}));
  if(!r.ok)return Response.json({error:d.error?.message||"Gemini error "+r.status},{status:502});
  let shots=[];
  try{
    const text=d.candidates?.[0]?.content?.parts?.[0]?.text||"{}";
    shots=normalizeShots(JSON.parse(text).shots);
  }catch{
    return Response.json({error:"The storyboard could not be read. Try again."},{status:502});
  }
  if(!shots.length)return Response.json({error:"No shots came back. Try a longer story idea."},{status:502});
  return Response.json({shots});
}
