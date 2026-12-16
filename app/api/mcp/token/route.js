import {currentUid} from "../../../../lib/auth";
import {rotateKey,revokeKey,hasKey} from "../../../../lib/mcpTokens";

// A user's Claude connection. GET shows whether it is connected, POST makes a new key (shown once),
// DELETE disconnects. Each user manages only their own key.
export const dynamic="force-dynamic";

export async function GET(request){
  const uid=await currentUid(request);
  if(!uid)return Response.json({signedIn:false});
  return Response.json({signedIn:true,connected:await hasKey(uid)});
}

export async function POST(request){
  const uid=await currentUid(request);
  if(!uid)return Response.json({error:"Sign in to connect Claude."},{status:401});
  try{
    const key=await rotateKey(uid);
    return Response.json({key,url:`${new URL(request.url).origin}/api/mcp`});
  }catch(e){
    return Response.json({error:e.message},{status:500});
  }
}

export async function DELETE(request){
  const uid=await currentUid(request);
  if(!uid)return Response.json({error:"Sign in to change this."},{status:401});
  await revokeKey(uid);
  return Response.json({connected:false});
}
