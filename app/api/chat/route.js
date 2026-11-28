import {getGoogleContext} from "../../../lib/google";
import {listComments} from "../../../lib/gcal";
export async function POST(req){
  const {message,memories=[],history=[],passcode}=await req.json();
  if(!process.env.APP_PASSCODE||passcode!==process.env.APP_PASSCODE)return Response.json({error:"Wrong passcode"},{status:401});
  if(!process.env.GEMINI_API_KEY||!process.env.GEMINI_MODEL)return Response.json({error:"Gemini key or model missing in env vars"},{status:500});
  let live="",comments=[];
  if(/youtube|channel|views|subscriber|video|analytic|meeting|calendar|schedule|event|briefing|today|tomorrow|agenda|comment|repl/i.test(message)){try{live=await getGoogleContext()}catch{}}
  if(/comment|repl|briefing/i.test(message)){try{comments=await listComments()}catch{}}
  const cm=comments.length?"\nUnanswered recent comments (id | author | text):\n"+comments.map(c=>`${c.id} | ${c.author} | ${c.text}`).join("\n"):"";
  const now=new Date().toLocaleString("en-IN",{timeZone:"Asia/Kolkata",dateStyle:"full",timeStyle:"short"});
  const sys="You are ULTRON, a personal voice assistant. Be confident, short and a little witty. Reply in English or Hinglish, matching the user. Never invent numbers; say you don't know. You can read the user's YouTube stats, comments and calendar. For a daily briefing, give a short spoken summary of today's events, channel performance and how many comments are unanswered. To add a calendar event, call create_event. To reply to comments, call reply_to_comment once per comment (max 3) with a short, friendly reply, only when the user asks for replies. The user must approve every action first, so never say anything is already done. Never invite guests. You cannot upload anything. Never touch money, trades or passwords. Current time in India: "+now+" (IST, +05:30). Known facts about the user: "+(memories.join("; ")||"none yet")+(live?"\nLive read-only data from the user's Google account (use only this, never invent beyond it):\n"+live:"")+cm;
  const tools=[{functionDeclarations:[
    {name:"create_event",description:"Create a Google Calendar event after the user approves it.",parameters:{type:"OBJECT",properties:{title:{type:"STRING"},start:{type:"STRING",description:"ISO 8601 with +05:30 offset"},end:{type:"STRING",description:"ISO 8601 with +05:30 offset; default 1 hour after start"},description:{type:"STRING"}},required:["title","start","end"]}},
    {name:"reply_to_comment",description:"Draft a public reply to one unanswered YouTube comment; posted only after the user approves.",parameters:{type:"OBJECT",properties:{commentId:{type:"STRING",description:"id from the unanswered comments list"},text:{type:"STRING"}},required:["commentId","text"]}}
  ]}];
  const contents=[...history.slice(-10).map(h=>({role:h.role,parts:[{text:h.text}]})),{role:"user",parts:[{text:message}]}];
  const r=await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${process.env.GEMINI_MODEL}:generateContent`,{method:"POST",headers:{"x-goog-api-key":process.env.GEMINI_API_KEY,"Content-Type":"application/json"},body:JSON.stringify({systemInstruction:{parts:[{text:sys}]},contents,tools})});
  const d=await r.json();
  if(!r.ok)return Response.json({error:d.error?.message||"Gemini error "+r.status},{status:r.status});
  const parts=d.candidates?.[0]?.content?.parts||[];
  const text=parts.map(p=>p.text).filter(Boolean).join("");
  const approvals=[];
  for(const p of parts){
    const f=p.functionCall;if(!f)continue;
    if(f.name==="create_event")approvals.push({tool:"create_event",args:f.args});
    if(f.name==="reply_to_comment"){const c=comments.find(x=>x.id===f.args?.commentId);if(c&&f.args?.text)approvals.push({tool:"reply_comment",args:{commentId:c.id,text:String(f.args.text)},original:{author:c.author,text:c.text}})}
  }
  if(approvals.length)return Response.json({reply:text||`I have ${approvals.length} action${approvals.length>1?"s":""} ready for your approval.`,approvals:approvals.slice(0,5)});
  return Response.json({reply:text||"I have no answer for that."});
}
