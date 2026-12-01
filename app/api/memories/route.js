import {currentUid} from "../../../lib/auth";
import {getMemories,setMemories} from "../../../lib/users";
// The signed-in user's memories: things Ultron always remembers about them.
export async function GET(req){
  const uid=await currentUid(req);
  if(!uid)return Response.json({error:"Sign in first."},{status:401});
  return Response.json({memories:await getMemories(uid)});
}
export async function PUT(req){
  const uid=await currentUid(req);
  if(!uid)return Response.json({error:"Sign in first."},{status:401});
  const body=await req.json().catch(()=>({}));
  return Response.json({memories:await setMemories(uid,body.memories)});
}
