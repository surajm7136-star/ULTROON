import {currentUid} from "../../../../lib/auth";
import {setItemMeta} from "../../../../lib/studioItems";

// Saves a studio file's display name, voice or emote. Only the signed-in user's own files.
export const dynamic="force-dynamic";

export async function POST(req){
  const uid=await currentUid(req);
  if(!uid)return Response.json({error:"Sign in to change your studio files."},{status:401});
  try{
    const b=await req.json();
    const patch={};
    for(const k of ["name","voice","emote"])if(k in b)patch[k]=b[k];
    const saved=await setItemMeta(uid,String(b.path||""),patch);
    return Response.json({ok:true,saved});
  }catch(e){
    return Response.json({error:e.message},{status:400});
  }
}
