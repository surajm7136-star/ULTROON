import {currentUid} from "../../../../lib/auth";
import {writeStory} from "../../../../lib/claudeWriter";

// Lets Claude write the story text for a Studio Short. The user still chooses the characters and background.
export const dynamic="force-dynamic";

export async function POST(req){
  const uid=await currentUid(req);
  if(!uid)return Response.json({error:"Sign in to use Claude for stories."},{status:401});
  try{
    const body=await req.json();
    const idea=String(body?.idea||"").replace(/\s+/g," ").trim();
    if(idea.length<3)return Response.json({error:"Type a rough idea first, at least a few words."},{status:400});
    const characters=Array.isArray(body?.characters)?body.characters.map(String).slice(0,3):[];
    const story=await writeStory({idea:idea.slice(0,300),characters,background:String(body?.background||"").slice(0,80)});
    return Response.json({story});
  }catch(e){
    return Response.json({error:e.message},{status:400});
  }
}
