import {currentUid} from "../../../../lib/auth";
import {startUpload} from "../../../../lib/youtube";

// Starts a YouTube upload for the signed-in user and returns the address the browser sends the file to.
export async function POST(req){
  const uid=await currentUid(req);
  if(!uid)return Response.json({error:"Sign in to upload."},{status:401});
  try{
    const body=await req.json();
    return Response.json(await startUpload(uid,body));
  }catch(e){
    return Response.json({error:e.message},{status:400});
  }
}
