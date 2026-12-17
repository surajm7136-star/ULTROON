import {list} from "@vercel/blob";
import {currentUid} from "../../../../lib/auth";
import {itemMeta} from "../../../../lib/studioItems";
import {builtinFiles} from "../../../../lib/builtinAssets";

// Lists the signed-in user's studio files (characters and backgrounds), with their names, voices and emotes.
// Only their own folder is ever listed.
export const dynamic="force-dynamic";

export async function GET(request){
  const uid=await currentUid(request);
  if(!uid)return Response.json({error:"Sign in to see your studio files."},{status:401});
  try{
    const [{blobs},meta]=await Promise.all([list({prefix:`studio/${uid}/`,limit:200}),itemMeta(uid)]);
    return Response.json({uid,files:[...builtinFiles(),...blobs.map(b=>({
      pathname:b.pathname,size:b.size,uploadedAt:b.uploadedAt,
      name:meta[b.pathname]?.name||"",voice:meta[b.pathname]?.voice||"",emote:meta[b.pathname]?.emote||"",
    }))]});
  }catch(e){
    return Response.json({error:e.message},{status:500});
  }
}
