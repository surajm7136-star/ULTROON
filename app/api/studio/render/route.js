import {currentUid} from "../../../../lib/auth";
import {startStudioRender} from "../../../../lib/studio";
import {LimitError} from "../../../../lib/limits";

// Starts a Studio render for the signed-in user: one character, one background and a story idea.
export const dynamic="force-dynamic";

export async function POST(req){
  const uid=await currentUid(req);
  if(!uid)return Response.json({error:"Sign in to make a Studio video."},{status:401});
  try{
    const body=await req.json();
    return Response.json(await startStudioRender(uid,body));
  }catch(e){
    return Response.json({error:e.message},{status:e instanceof LimitError?429:400});
  }
}
