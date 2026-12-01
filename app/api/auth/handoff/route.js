import {NextResponse} from "next/server";
import {db} from "../../../../lib/db";
import {signSession,sessionCookie,sha} from "../../../../lib/auth";
// The Android app's WebView opens this with the one-time code from the sign-in link, which starts a browser session.
export async function GET(req){
  const code=new URL(req.url).searchParams.get("code")||"";
  if(!code)return new Response("Missing sign-in code.",{status:400});
  const ref=db().collection("signin_codes").doc(sha(code));
  const snap=await ref.get();
  await ref.delete().catch(()=>{});
  if(!snap.exists||snap.data().expiresAt<Date.now())return new Response("This sign-in link has expired. Sign in again from the app.",{status:400});
  const r=NextResponse.redirect(new URL("/",req.url));
  r.cookies.set(sessionCookie(signSession(String(snap.data().uid)),30));
  return r;
}
