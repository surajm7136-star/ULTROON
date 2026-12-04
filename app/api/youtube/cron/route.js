import {db} from "../../../../lib/db";
import {runYouTubeAuto,recordYouTubeError} from "../../../../lib/youtube";

// Run by Vercel Cron (see vercel.json). Vercel sends Authorization: Bearer CRON_SECRET.
export const dynamic="force-dynamic";
export const maxDuration=60;

export async function GET(req){
  const secret=process.env.CRON_SECRET;
  if(!secret||req.headers.get("authorization")!=="Bearer "+secret)return Response.json({error:"Not allowed"},{status:401});
  const snap=await db().collection("users").where("youtubeAuto.enabled","==",true).limit(50).get();
  let ok=0,failed=0;
  for(const doc of snap.docs){
    const settings=doc.data().youtubeAuto||{};
    try{
      await runYouTubeAuto(doc.id,settings);
      ok++;
    }catch(e){
      failed++;
      await recordYouTubeError(doc.id,e.message);
    }
  }
  return Response.json({users:snap.size,ok,failed});
}
