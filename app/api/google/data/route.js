import {getGoogleContext} from "../../../../lib/google";
import {currentUid} from "../../../../lib/auth";
export async function GET(req){
  const uid=await currentUid(req);
  if(!uid)return new Response("Sign in to Ultron first.",{status:401,headers:{"Content-Type":"text/plain"}});
  return new Response(await getGoogleContext(uid),{headers:{"Content-Type":"text/plain"}});
}
