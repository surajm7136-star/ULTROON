import {currentUid} from "../../../../lib/auth";
import {isOwner} from "../../../../lib/owner";
import {rotateKey,revokeKey,hasKey} from "../../../../lib/mcpTokens";

// The owner's Claude connection. GET shows whether it is connected, POST makes a new key (shown once),
// DELETE disconnects. Only the owner can use any of them.
export const dynamic="force-dynamic";

export async function GET(request){
  const uid=await currentUid(request);
  if(!uid)return Response.json({signedIn:false,owner:false});
  const owner=isOwner(uid);
  return Response.json({signedIn:true,owner,connected:owner?await hasKey(uid):false});
}

export async function POST(request){
  const uid=await currentUid(request);
  if(!isOwner(uid))return Response.json({error:"Only the owner can connect Claude to Studio."},{status:403});
  try{
    const key=await rotateKey(uid);
    return Response.json({key,url:`${new URL(request.url).origin}/api/mcp`});
  }catch(e){
    return Response.json({error:e.message},{status:500});
  }
}

export async function DELETE(request){
  const uid=await currentUid(request);
  if(!isOwner(uid))return Response.json({error:"Only the owner can change this."},{status:403});
  await revokeKey(uid);
  return Response.json({connected:false});
}
