import {NextResponse} from "next/server";
import {randomUUID} from "crypto";
export async function GET(req){
  if(!process.env.GOOGLE_CLIENT_ID)return new Response("GOOGLE_CLIENT_ID missing in Vercel",{status:500});
  const o=new URL(req.url).origin,state=randomUUID();
  const p=new URLSearchParams({client_id:process.env.GOOGLE_CLIENT_ID,redirect_uri:o+"/api/google/callback",response_type:"code",access_type:"offline",prompt:"consent",state,scope:["openid","email","https://www.googleapis.com/auth/youtube.readonly","https://www.googleapis.com/auth/youtube.force-ssl","https://www.googleapis.com/auth/yt-analytics.readonly","https://www.googleapis.com/auth/calendar.events"].join(" ")});
  const r=NextResponse.redirect("https://accounts.google.com/o/oauth2/v2/auth?"+p);
  r.cookies.set("gs",state,{httpOnly:true,secure:true,sameSite:"lax",maxAge:600,path:"/"});
  return r;
}
