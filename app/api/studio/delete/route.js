import {del} from "@vercel/blob";
import {currentUid} from "../../../../lib/auth";
import {deleteItemMeta} from "../../../../lib/studioItems";

// Deletes one of the signed-in user's studio files. Only files inside their own studio/{uid}/ folder can be removed.
export const dynamic="force-dynamic";

export async function POST(req){
  const uid=await currentUid(req);
  if(!uid)return Response.json({error:"Sign in to manage your files."},{status:401});
  const b=await req.json().catch(()=>({}));
  const path=String(b?.path||"");
  if(!path.startsWith(`studio/${uid}/`))return Response.json({error:"That file is not in your studio folder."},{status:400});
  try{
    await del(path);
    await deleteItemMeta(uid,path);
    return Response.json({ok:true});
  }catch(e){
    return Response.json({error:"Could not delete that file. Try again."},{status:500});
  }
}
