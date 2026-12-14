import {FieldValue} from "firebase-admin/firestore";
import {db} from "../../../../lib/db";

// Used only by the extraction workflow (CRON_SECRET bearer): reads a job, and saves its progress and result.
export const dynamic="force-dynamic";

const authed=req=>{const s=process.env.CRON_SECRET;return !!s&&req.headers.get("authorization")==="Bearer "+s};

export async function GET(req){
  if(!authed(req))return Response.json({error:"Not allowed"},{status:401});
  const id=new URL(req.url).searchParams.get("id")||"";
  const snap=await db().collection("archive_jobs").doc(id).get();
  if(!snap.exists)return Response.json({error:"Unknown job"},{status:404});
  const d=snap.data();
  return Response.json({id,uid:d.uid,path:d.path,name:d.name,status:d.status});
}

export async function POST(req){
  if(!authed(req))return Response.json({error:"Not allowed"},{status:401});
  const b=await req.json().catch(()=>({}));
  if(!b.id)return Response.json({error:"id missing"},{status:400});
  await db().collection("archive_jobs").doc(String(b.id)).set({
    status:String(b.status||"").slice(0,20),
    text:String(b.text||"").slice(0,200000),
    error:String(b.error||"").slice(0,400),
    updatedAt:FieldValue.serverTimestamp(),
  },{merge:true});
  return Response.json({ok:true});
}
