import {handleUpload} from "@vercel/blob/client";
import {currentUid} from "../../../../lib/auth";

// Lets a signed-in user upload a character model or background straight to private Vercel Blob storage.
// Each user can only write inside their own studio/{uid}/ folder, and files are capped at 500 MB.
export const dynamic="force-dynamic";

const MAX_BYTES=500*1024*1024;
const TYPES=[
  "model/gltf-binary","model/gltf+json","application/octet-stream",
  "image/png","image/jpeg","image/webp",
];

export async function POST(request){
  const body=await request.json();
  try{
    const json=await handleUpload({
      body,
      request,
      onBeforeGenerateToken: async (pathname)=>{
        const uid=await currentUid(request);
        if(!uid)throw new Error("Sign in to upload.");
        if(!pathname.startsWith(`studio/${uid}/`))throw new Error("Files must go in your own studio folder.");
        return {
          allowedContentTypes:TYPES,
          maximumSizeInBytes:MAX_BYTES,
          addRandomSuffix:true,
          tokenPayload:JSON.stringify({uid}),
        };
      },
      onUploadCompleted: async()=>{},
    });
    return Response.json(json);
  }catch(e){
    return Response.json({error:e.message},{status:400});
  }
}
