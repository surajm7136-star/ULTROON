import {createDecipheriv,createHash} from "crypto";
import {cookies} from "next/headers";
import {db} from "./db";
function dec(s){const b=Buffer.from(s,"base64url"),k=createHash("sha256").update(process.env.AUTH_SECRET||"").digest();
 const d=createDecipheriv("aes-256-gcm",k,b.subarray(0,12));d.setAuthTag(b.subarray(b.length-16));
 return Buffer.concat([d.update(b.subarray(12,b.length-16)),d.final()]).toString("utf8")}
const G=async(url,tok)=>{const r=await fetch(url,{headers:{Authorization:"Bearer "+tok}});return r.ok?r.json():{error:r.status}};
/** Access token for the connected Google account, or null if not connected or expired. */
export async function googleAccessToken(){
  const stored=(await db().collection("config").doc("google").get()).data()?.refreshToken;
  const ck=stored||cookies().get("gt")?.value;
  if(!ck)return null;
  try{
    const t=await (await fetch("https://oauth2.googleapis.com/token",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({client_id:process.env.GOOGLE_CLIENT_ID,client_secret:process.env.GOOGLE_CLIENT_SECRET,refresh_token:dec(ck),grant_type:"refresh_token"})})).json();
    return t.access_token||null;
  }catch{return null}
}
export async function getGoogleContext(){
  // Prefer the token saved on the server (works from the Android app); fall back to the browser cookie.
  const stored=(await db().collection("config").doc("google").get()).data()?.refreshToken;
  const ck=stored||cookies().get("gt")?.value;
  if(!ck)return "Google is not connected.";
  let tok;
  try{
    const t=await (await fetch("https://oauth2.googleapis.com/token",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({client_id:process.env.GOOGLE_CLIENT_ID,client_secret:process.env.GOOGLE_CLIENT_SECRET,refresh_token:dec(ck),grant_type:"refresh_token"})})).json();
    tok=t.access_token;
  }catch{}
  if(!tok)return "Google sign-in expired. Open /api/google/login to sign in again.";
  const out=[],iso=d=>d.toISOString().slice(0,10),now=new Date(),ago=new Date(now-28*864e5);
  const ch=await G("https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics,contentDetails&mine=true",tok);
  const c0=ch.items?.[0];
  if(c0){const s=c0.statistics;
    out.push(`YouTube channel "${c0.snippet.title}": ${s.subscriberCount} subscribers, ${s.viewCount} total views, ${s.videoCount} videos.`);
    const a=await G(`https://youtubeanalytics.googleapis.com/v2/reports?ids=channel==MINE&startDate=${iso(ago)}&endDate=${iso(now)}&metrics=views,estimatedMinutesWatched,subscribersGained,averageViewDuration`,tok);
    const r=a.rows?.[0];
    if(r)out.push(`Last 28 days: ${r[0]} views, ${Math.round(r[1]/60)} watch hours, +${r[2]} subscribers, average view duration ${r[3]} seconds.`);
    const up=c0.contentDetails?.relatedPlaylists?.uploads;
    const pl=up&&await G(`https://www.googleapis.com/youtube/v3/playlistItems?part=contentDetails&maxResults=5&playlistId=${up}`,tok);
    const ids=pl?.items?.map(i=>i.contentDetails.videoId).join(",");
    const v=ids&&await G(`https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics&id=${ids}`,tok);
    if(v?.items)out.push("Recent videos: "+v.items.map(i=>`"${i.snippet.title}" ${i.statistics.viewCount} views, ${i.statistics.commentCount||0} comments`).join("; ")+".");
  }else out.push(ch.error?`YouTube error ${ch.error}: check the API is enabled, or sign in again.`:"No YouTube channel found for this account.");
  const ev=await G(`https://www.googleapis.com/calendar/v3/calendars/primary/events?singleEvents=true&orderBy=startTime&maxResults=10&timeMin=${now.toISOString()}&timeMax=${new Date(+now+2*864e5).toISOString()}`,tok);
  if(ev.items)out.push("Upcoming events (next 2 days, IST): "+(ev.items.map(e=>`${e.summary||"Busy"} at ${new Date(e.start.dateTime||e.start.date).toLocaleString("en-IN",{timeZone:"Asia/Kolkata",weekday:"short",hour:"2-digit",minute:"2-digit"})}`).join("; ")||"none")+".");
  else out.push(`Calendar error ${ev.error}: check the API is enabled.`);
  return out.join("\n");
}
