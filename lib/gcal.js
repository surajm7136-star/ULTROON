import {googleAccessToken} from "./google";
async function token(uid){
  const t=await googleAccessToken(uid);
  if(!t)throw new Error("Google is not connected. Sign in with Google in Ultron to connect your account.");
  return t;
}
const H=t=>({Authorization:"Bearer "+t,"Content-Type":"application/json"});
export async function createCalendarEvent(uid,a){
  const ok=s=>!isNaN(Date.parse(s));
  if(!a?.title||!ok(a.start)||!ok(a.end))throw new Error("Event details look invalid");
  const t=await token(uid);
  const r=await fetch("https://www.googleapis.com/calendar/v3/calendars/primary/events",{method:"POST",headers:H(t),body:JSON.stringify({summary:String(a.title).slice(0,200),description:a.description?String(a.description).slice(0,1000):undefined,start:{dateTime:a.start,timeZone:"Asia/Kolkata"},end:{dateTime:a.end,timeZone:"Asia/Kolkata"}})});
  const d=await r.json();
  if(!r.ok)throw new Error((d.error?.message||"Calendar error "+r.status)+(r.status==403?" (sign in again to allow calendar changes)":""));
  return `Added "${d.summary}" to your calendar.`;
}
export async function listComments(uid){
  const t=await token(uid);
  const ch=await (await fetch("https://www.googleapis.com/youtube/v3/channels?part=id&mine=true",{headers:H(t)})).json();
  const id=ch.items?.[0]?.id;
  if(!id)return [];
  const r=await fetch(`https://www.googleapis.com/youtube/v3/commentThreads?part=snippet&allThreadsRelatedToChannelId=${id}&order=time&maxResults=15&textFormat=plainText`,{headers:H(t)});
  const d=await r.json();
  if(!r.ok)throw new Error(d.error?.message||"Comments error "+r.status);
  return (d.items||[]).filter(i=>i.snippet.totalReplyCount===0&&i.snippet.topLevelComment.snippet.authorChannelId?.value!==id).slice(0,5).map(i=>({id:i.snippet.topLevelComment.id,author:i.snippet.topLevelComment.snippet.authorDisplayName,text:String(i.snippet.topLevelComment.snippet.textDisplay).slice(0,300)}));
}
export async function postCommentReply(uid,a){
  const text=String(a?.text||"").trim().slice(0,1000);
  if(!/^[\w.-]+$/.test(a?.commentId||"")||!text)throw new Error("Reply details look invalid");
  const t=await token(uid);
  const r=await fetch("https://www.googleapis.com/youtube/v3/comments?part=snippet",{method:"POST",headers:H(t),body:JSON.stringify({snippet:{parentId:a.commentId,textOriginal:text}})});
  const d=await r.json();
  if(!r.ok)throw new Error((d.error?.message||"YouTube error "+r.status)+(r.status==403?" (sign in again to allow replies)":""));
  return "Reply posted.";
}
