import {NextResponse} from "next/server";
import {db} from "../../../../lib/db";
import {SESSION_COOKIE,sha} from "../../../../lib/auth";
// Signs out this browser. A bearer token sent with the request is revoked too.
export async function POST(req){
  const auth=req.headers.get("authorization")||"";
  if(auth.startsWith("Bearer "))await db().collection("api_tokens").doc(sha(auth.slice(7).trim())).delete().catch(()=>{});
  const r=NextResponse.json({ok:true});
  r.cookies.set({name:SESSION_COOKIE,value:"",httpOnly:true,secure:true,sameSite:"lax",path:"/",maxAge:0});
  return r;
}
