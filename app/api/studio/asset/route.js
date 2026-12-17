import {get} from "@vercel/blob";
import {isBuiltinPath,builtinUrl} from "../../../../lib/builtinAssets";
import {db} from "../../../../lib/db";

// Streams one of a job's uploaded files to the render workflow (CRON_SECRET bearer). Files stay private.
export const dynamic="force-dynamic";
export const maxDuration=60;

export async function GET(req){
  const s=process.env.CRON_SECRET;
  if(!s||req.headers.get("authorization")!=="Bearer "+s)return Response.json({error:"Not allowed"},{status:401});
  const url=new URL(req.url);
  const id=url.searchParams.get("id")||"";
  const which=url.searchParams.get("which")==="background"?"background":"character";
  const index=Math.max(0,Math.min(2,Number(url.searchParams.get("index")||0)));
  const snap=await db().collection("studio_jobs").doc(id).get();
  if(!snap.exists)return Response.json({error:"Unknown job"},{status:404});
  const d=snap.data();
  const path=which==='background'?d.background:(d.cast?.[index]?.path||(index===0?d.character:""));
  if(isBuiltinPath(path)){
    // Built-in files are public, so the render fetches them from this site.
    const r=await fetch(builtinUrl(url.origin,path));
    if(!r.ok)return Response.json({error:"Built-in file not found"},{status:404});
    return new Response(r.body,{headers:{"Content-Type":r.headers.get("content-type")||"application/octet-stream"}});
  }
  if(!path||!path.startsWith(`studio/${d.uid}/`))return Response.json({error:"Bad file"},{status:400});
  const r=await get(path,{access:"private"});
  if(!r||r.statusCode!==200)return Response.json({error:"File not found"},{status:404});
  return new Response(r.stream,{headers:{"Content-Type":r.blob.contentType||"application/octet-stream"}});
}
