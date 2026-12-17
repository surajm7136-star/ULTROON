import {currentUid} from "../../../../lib/auth";
import {isOwner} from "../../../../lib/owner";
import {db} from "../../../../lib/db";
import {startVideoJob} from "../../../../lib/github";

// The daily Short uploads to the owner's channel, so only the owner can see its status or start it.
export const dynamic="force-dynamic";

export async function GET(request){
  const uid=await currentUid(request);
  if(!uid)return Response.json({error:"Sign in first."},{status:401});
  if(!isOwner(uid))return Response.json({owner:false});
  const s=(await db().collection("system").doc("daily_video").get()).data()||{};
  return Response.json({owner:true,status:s.status||"",title:s.title||"",videoUrl:s.videoUrl||"",error:s.error||"",reportedAt:s.reportedAt?new Date(s.reportedAt.toDate?.()||s.reportedAt).toISOString():""});
}

export async function POST(request){
  const uid=await currentUid(request);
  if(!uid)return Response.json({error:"Sign in first."},{status:401});
  if(!isOwner(uid))return Response.json({error:"Only the channel owner can start the daily Short."},{status:403});
  const b=await request.json().catch(()=>({}));
  try{
    const topic=await startVideoJob(String(b?.topic||""));
    return Response.json({ok:true,topic:topic||"the saved topic"});
  }catch(e){
    return Response.json({error:e.message||"Could not start the Short."},{status:400});
  }
}
