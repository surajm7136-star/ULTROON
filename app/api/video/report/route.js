import {db} from "../../../../lib/db";

// Records the result of the daily video job so the owner can ask Ultron for its status.
// Called by the GitHub Actions job with the CRON_SECRET bearer token.
export const dynamic="force-dynamic";

const clean=(v,max)=>String(v??"").slice(0,max);

export async function POST(req){
  const secret=process.env.CRON_SECRET;
  if(!secret||req.headers.get("authorization")!=="Bearer "+secret)return Response.json({error:"Not allowed"},{status:401});
  const b=await req.json().catch(()=>({}));
  await db().collection("system").doc("daily_video").set({
    status:clean(b.status,20),
    title:clean(b.title,120),
    videoUrl:clean(b.videoUrl,200),
    error:clean(b.error,500),
    reportedAt:new Date(),
  });
  return Response.json({ok:true});
}
