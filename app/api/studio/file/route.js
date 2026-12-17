import {get} from "@vercel/blob";
import {currentUid} from "../../../../lib/auth";
import {isBuiltinPath,builtinUrl} from "../../../../lib/builtinAssets";

// Streams one of the signed-in user's own studio files to their browser (for previews and the 3D showcase).
export const dynamic="force-dynamic";
export const maxDuration=60;

export async function GET(req){
  const uid=await currentUid(req);
  if(!uid)return Response.json({error:"Sign in to see your studio files."},{status:401});
  const path=new URL(req.url).searchParams.get("path")||"";
  if(isBuiltinPath(path)){
    const r=await fetch(builtinUrl(new URL(req.url).origin,path));
    if(!r.ok)return Response.json({error:"File not found."},{status:404});
    return new Response(r.body,{headers:{"Content-Type":r.headers.get("content-type")||"application/octet-stream","Cache-Control":"public, max-age=3600"}});
  }
  if(!path.startsWith(`studio/${uid}/`))return Response.json({error:"Not your file."},{status:403});
  const r=await get(path,{access:"private"});
  if(!r||r.statusCode!==200)return Response.json({error:"File not found."},{status:404});
  return new Response(r.stream,{headers:{"Content-Type":r.blob.contentType||"application/octet-stream","Cache-Control":"private, max-age=300"}});
}
