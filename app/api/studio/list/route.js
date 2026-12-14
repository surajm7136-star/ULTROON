import {list} from "@vercel/blob";
import {currentUid} from "../../../../lib/auth";

// Lists the signed-in user's studio files (characters and backgrounds). Only their own folder is ever listed.
export const dynamic="force-dynamic";

export async function GET(request){
  const uid=await currentUid(request);
  if(!uid)return Response.json({error:"Sign in to see your studio files."},{status:401});
  try{
    const {blobs}=await list({prefix:`studio/${uid}/`,limit:200});
    return Response.json({uid,files:blobs.map(b=>({pathname:b.pathname,size:b.size,uploadedAt:b.uploadedAt}))});
  }catch(e){
    return Response.json({error:e.message},{status:500});
  }
}
