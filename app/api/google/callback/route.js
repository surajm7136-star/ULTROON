import {NextResponse} from "next/server";
import {createCipheriv,randomBytes,createHash} from "crypto";
import {db} from "../../../../lib/db";
export async function GET(req){
  const u=new URL(req.url),o=u.origin,code=u.searchParams.get("code"),state=u.searchParams.get("state");
  if(!code||!state||state!==req.cookies.get("gs")?.value)return new Response("Sign-in failed. Start again at /api/google/login",{status:400});
  if(!process.env.AUTH_SECRET||!process.env.ALLOWED_EMAIL)return new Response("AUTH_SECRET or ALLOWED_EMAIL missing in Vercel",{status:500});
  const t=await (await fetch("https://oauth2.googleapis.com/token",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({code,client_id:process.env.GOOGLE_CLIENT_ID,client_secret:process.env.GOOGLE_CLIENT_SECRET,redirect_uri:o+"/api/google/callback",grant_type:"authorization_code"})})).json();
  if(!t.access_token)return new Response("Token error: "+(t.error_description||t.error),{status:400});
  const me=await (await fetch("https://www.googleapis.com/oauth2/v2/userinfo",{headers:{Authorization:"Bearer "+t.access_token}})).json();
  if(me.email?.toLowerCase()!==process.env.ALLOWED_EMAIL.toLowerCase())return new Response("This Google account is not allowed.",{status:403});
  if(!t.refresh_token)return new Response("No refresh token. Remove Ultron at myaccount.google.com/permissions, then sign in again.",{status:400});
  const key=createHash("sha256").update(process.env.AUTH_SECRET).digest(),iv=randomBytes(12),c=createCipheriv("aes-256-gcm",key,iv);
  const enc=Buffer.concat([iv,c.update(t.refresh_token,"utf8"),c.final(),c.getAuthTag()]).toString("base64url");
  // Keep the encrypted token on the server too, so the Android app (which can't share the browser's cookies) can use it.
  await db().collection("config").doc("google").set({refreshToken:enc,email:me.email,updatedAt:new Date()});
  const r=NextResponse.redirect(o+"/");
  r.cookies.set("gt",enc,{httpOnly:true,secure:true,sameSite:"lax",maxAge:15552000,path:"/"});
  r.cookies.delete("gs");
  return r;
}
