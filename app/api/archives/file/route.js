import {get} from "@vercel/blob";
import {db} from "../../../../lib/db";

// Streams an uploaded archive to the extraction workflow (CRON_SECRET bearer). Files stay private.
export const dynamic="force-dynamic";
export const maxDuration=60;

export async function GET(req){
  const s=process.env.CRON_SECRET;
  if(!s||req.headers.get("authorization")!=="Bearer "+s)return Response.json({error:"Not allowed"},{status:401});
  const id=new URL(req.url).searchParams.get("id")||"";
  const snap=await db().collection("archive_jobs").doc(id).get();
  if(!snap.exists)return Response.json({error:"Unknown job"},{status:404});
  const d=snap.data();
  if(!d.path||!d.path.startsWith(`archives/${d.uid}/`))return Response.json({error:"Bad file"},{status:400});
  const r=await get(d.path,{access:"private"});
  if(!r||r.statusCode!==200)return Response.json({error:"File not found"},{status:404});
  return new Response(r.stream,{headers:{"Content-Type":"application/octet-stream"}});
}
