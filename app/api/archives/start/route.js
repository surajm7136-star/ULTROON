import {currentUid} from "../../../../lib/auth";
import {startArchiveJob} from "../../../../lib/archives";

// Starts extracting an archive the signed-in user uploaded to their own archives folder.
export const dynamic="force-dynamic";

export async function POST(req){
  const uid=await currentUid(req);
  if(!uid)return Response.json({error:"Sign in to open archives."},{status:401});
  try{
    const b=await req.json();
    return Response.json(await startArchiveJob(uid,b?.path,b?.name));
  }catch(e){
    return Response.json({error:e.message},{status:400});
  }
}
