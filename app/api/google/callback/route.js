import {NextResponse} from "next/server";
import {randomBytes} from "crypto";
import {db} from "../../../../lib/db";
import {signSession,sessionCookie,sha} from "../../../../lib/auth";
import {saveGoogleConnection} from "../../../../lib/users";
// Finishes Google sign-in: creates or updates the user's account, then signs them in.
export async function GET(req){
  const u=new URL(req.url),o=u.origin,code=u.searchParams.get("code"),state=u.searchParams.get("state");
  if(!code||!state||state!==req.cookies.get("gs")?.value)return new Response("Sign-in failed. Start again from Ultron.",{status:400});
  if(!process.env.AUTH_SECRET)return new Response("AUTH_SECRET missing in Vercel",{status:500});
  const t=await (await fetch("https://oauth2.googleapis.com/token",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({code,client_id:process.env.GOOGLE_CLIENT_ID,client_secret:process.env.GOOGLE_CLIENT_SECRET,redirect_uri:o+"/api/google/callback",grant_type:"authorization_code"})})).json();
  if(!t.access_token)return new Response("Token error: "+(t.error_description||t.error),{status:400});
  const me=await (await fetch("https://www.googleapis.com/oauth2/v2/userinfo",{headers:{Authorization:"Bearer "+t.access_token}})).json();
  if(!me.id)return new Response("Could not read your Google profile.",{status:400});
  if(!t.refresh_token)return new Response("No refresh token. Remove Ultron at myaccount.google.com/permissions, then sign in again.",{status:400});
  const uid=String(me.id);
  await saveGoogleConnection(uid,{email:me.email,name:me.name,picture:me.picture,refreshToken:t.refresh_token});
  let r;
  if(req.cookies.get("gapp")?.value==="1"){
    // Android app: hand a one-time code back through the ultron:// link. The app exchanges it for a session.
    const handoff=randomBytes(24).toString("base64url");
    await db().collection("signin_codes").doc(sha(handoff)).set({uid,expiresAt:Date.now()+120000});
    r=NextResponse.redirect("ultron://signin?code="+handoff);
  }else{
    r=NextResponse.redirect(o+"/");
    r.cookies.set(sessionCookie(signSession(uid),30));
  }
  r.cookies.delete("gs");
  r.cookies.delete("gapp");
  return r;
}
