import {db} from "../../../../lib/db";

// Used only by the render workflow (CRON_SECRET bearer): reads a job, and reports its progress.
export const dynamic="force-dynamic";

const authed=req=>{const s=process.env.CRON_SECRET;return !!s&&req.headers.get("authorization")==="Bearer "+s};

export async function GET(req){
  if(!authed(req))return Response.json({error:"Not allowed"},{status:401});
  const id=new URL(req.url).searchParams.get("id")||"";
  const snap=await db().collection("studio_jobs").doc(id).get();
  if(!snap.exists)return Response.json({error:"Unknown job"},{status:404});
  const d=snap.data();
  return Response.json({id,uid:d.uid,character:d.character,background:d.background,story:d.story,status:d.status});
}

export async function POST(req){
  if(!authed(req))return Response.json({error:"Not allowed"},{status:401});
  const b=await req.json().catch(()=>({}));
  if(!b.id)return Response.json({error:"id missing"},{status:400});
  await db().collection("studio_jobs").doc(String(b.id)).set({
    status:String(b.status||"").slice(0,20),
    title:String(b.title||"").slice(0,100),
    videoUrl:String(b.videoUrl||""),
    error:String(b.error||"").slice(0,400),
    updatedAt:new Date(),
  },{merge:true});
  return Response.json({ok:true});
}
