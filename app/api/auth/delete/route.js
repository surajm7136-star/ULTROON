import {NextResponse} from "next/server";
import {currentUid,SESSION_COOKIE} from "../../../../lib/auth";
import {deleteAccount} from "../../../../lib/users";
import {googleRefreshToken} from "../../../../lib/google";
// Deletes the signed-in user's account and everything stored for it. Google access is revoked too.
export async function POST(req){
  const uid=await currentUid(req);
  if(!uid)return Response.json({error:"Sign in first."},{status:401});
  const body=await req.json().catch(()=>({}));
  if(body.confirm!=="DELETE")return Response.json({error:'Send {"confirm":"DELETE"} to delete your account.'},{status:400});
  const refresh=await googleRefreshToken(uid).catch(()=>null);
  if(refresh)await fetch("https://oauth2.googleapis.com/revoke?token="+encodeURIComponent(refresh),{method:"POST"}).catch(()=>{});
  await deleteAccount(uid);
  const r=NextResponse.json({ok:true});
  r.cookies.set({name:SESSION_COOKIE,value:"",httpOnly:true,secure:true,sameSite:"lax",path:"/",maxAge:0});
  return r;
}
