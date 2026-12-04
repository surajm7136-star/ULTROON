import {NextResponse} from "next/server";
import {randomUUID} from "crypto";
// Starts Google sign-in. One sign-in creates the user's account and connects YouTube and Calendar.
// ?app=1 is used by the Android app: the finished sign-in hands a one-time code back to the app.
export async function GET(req){
  if(!process.env.GOOGLE_CLIENT_ID)return new Response("GOOGLE_CLIENT_ID missing in Vercel",{status:500});
  const u=new URL(req.url),o=u.origin,state=randomUUID();
  const p=new URLSearchParams({client_id:process.env.GOOGLE_CLIENT_ID,redirect_uri:o+"/api/google/callback",response_type:"code",access_type:"offline",prompt:"consent",state,scope:["openid","email","profile","https://www.googleapis.com/auth/youtube.readonly","https://www.googleapis.com/auth/youtube.force-ssl","https://www.googleapis.com/auth/youtube.upload","https://www.googleapis.com/auth/yt-analytics.readonly","https://www.googleapis.com/auth/calendar.events"].join(" ")});
  const r=NextResponse.redirect("https://accounts.google.com/o/oauth2/v2/auth?"+p);
  r.cookies.set("gs",state,{httpOnly:true,secure:true,sameSite:"lax",maxAge:600,path:"/"});
  if(u.searchParams.get("app")==="1")r.cookies.set("gapp","1",{httpOnly:true,secure:true,sameSite:"lax",maxAge:600,path:"/"});
  return r;
}
