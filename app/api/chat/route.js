
import {getGoogleContext} from "../../../lib/google";
export async function POST(req){
  const {message,memories=[],history=[],passcode}=await req.json();
  if(!process.env.APP_PASSCODE||passcode!==process.env.APP_PASSCODE)return Response.json({error:"Wrong passcode"},{status:401});
  if(!process.env.GEMINI_API_KEY||!process.env.GEMINI_MODEL)return Response.json({error:"Gemini key or model missing in env vars"},{status:500});
  let live="";
  if(/youtube|channel|views|subscriber|video|analytic|meeting|calendar|schedule|event|briefing|today|tomorrow|agenda/i.test(message)){try{live=await getGoogleContext()}catch{}}
  const now=new Date().toLocaleString("en-IN",{timeZone:"Asia/Kolkata",dateStyle:"full",timeStyle:"short"});
  const sys="You are ULTRON, a personal voice assistant. Be confident, short and a little witty. Reply in English or Hinglish, matching the user. Never invent numbers; say you don't know. You can read the user's YouTube stats and calendar. To add a calendar event, call create_event; the user must approve it first, so never say it is already added. Never invite guests. You cannot post or upload anything. Never touch money, trades or passwords. Current time in India: "+now+" (IST, +05:30). Known facts about the user: "+(memories.join("; ")||"none yet")+(live?"\nLive read-only data from the user's Google account (use only this, never invent beyond it):\n"+live:"");
  const tools=[{functionDeclarations:[{name:"create_event",description:"Create a Google Calendar event after the user approves it.",parameters:{type:"OBJECT",properties:{title:{type:"STRING"},start:{type:"STRING",description:"ISO 8601 with +05:30 offset"},end:{type:"STRING",description:"ISO 8601 with +05:30 offset; default 1 hour after start"},description:{type:"STRING"}},required:["title","start","end"]}}]}];
  const contents=[...history.slice(-10).map(h=>({role:h.role,parts:[{text:h.text}]})),{role:"user",parts:[{text:message}]}];
  const r=await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${process.env.GEMINI_MODEL}:generateContent`,{method:"POST",headers:{"x-goog-api-key":process.env.GEMINI_API_KEY,"Content-Type":"application/json"},body:JSON.stringify({systemInstruction:{parts:[{text:sys}]},contents,tools})});
  const d=await r.json();
  if(!r.ok)return Response.json({error:d.error?.message||"Gemini error "+r.status},{status:r.status});
  const parts=d.candidates?.[0]?.content?.parts||[];
  const fc=parts.find(p=>p.functionCall)?.functionCall;
  const text=parts.map(p=>p.text).filter(Boolean).join("");
  if(fc?.name==="create_event")return Response.json({reply:text||`I can add "${fc.args?.title}" to your calendar. Approve?`,approval:{tool:"create_event",args:fc.args}});
  return Response.json({reply:text||"I have no answer for that."});
}
