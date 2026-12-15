import {currentUid} from "../../../../lib/auth";
import {db} from "../../../../lib/db";

// The signed-in user's Studio videos: finished ones (on YouTube), renders in progress and failed ones.
export const dynamic="force-dynamic";

const toMs=v=>v?.toDate?v.toDate().getTime():new Date(v||0).getTime();

export async function GET(req){
  const uid=await currentUid(req);
  if(!uid)return Response.json({error:"Sign in to see your videos."},{status:401});
  try{
    const s=await db().collection("studio_jobs").where("uid","==",uid).limit(200).get();
    const videos=s.docs.map(d=>{
      const x=d.data();
      return {
        id:d.id,
        status:x.status||"",
        title:x.title||"",
        videoUrl:x.videoUrl||"",
        error:x.error||"",
        story:x.story||"",
        cast:(x.cast||[]).length||1,
        updatedAt:toMs(x.updatedAt||x.createdAt),
      };
    }).sort((a,b)=>b.updatedAt-a.updatedAt);
    return Response.json({videos});
  }catch(e){
    return Response.json({error:e.message},{status:500});
  }
}
