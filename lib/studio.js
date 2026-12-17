import {FieldValue} from "firebase-admin/firestore";
import {db} from "./db";
import {itemMeta} from "./studioItems";

// Studio renders: no daily limit. A job is saved in Firestore, then GitHub Actions renders it.
// The workflow file must exist on the branch named by STUDIO_REF (default main) for GitHub to start it.
const REPO=process.env.GITHUB_REPO||"surajm7136-star/ultroon";
const WORKFLOW="studio-render.yml";
const REF=process.env.STUDIO_REF||"main";
const MAX_CAST=3;

import {isBuiltinPath,builtinFor} from "./builtinAssets";

const dayIST=()=>new Date(Date.now()+5.5*3600e3).toISOString().slice(0,10);

// body.characters is a list of up to 3 character files (body.character still works for one).
// Each character's emote and voice are read now, so the render uses what is saved at the time it starts.
export async function startStudioRender(uid,body){
  const picked=Array.isArray(body?.characters)?body.characters:[body?.character];
  const paths=[...new Set(picked.map(x=>String(x||"")).filter(Boolean))];
  if(!paths.length)throw new Error("Put at least one character on stage.");
  if(paths.length>MAX_CAST)throw new Error(`Up to ${MAX_CAST} characters can be on stage at once.`);
  const background=String(body?.background||"");
  const story=String(body?.story||"").replace(/\s+/g," ").trim().slice(0,600);
  const ownCharacter=p=>p.startsWith(`studio/${uid}/character/`)||(isBuiltinPath(p)&&p.includes("/character/"));
  const ownBackground=b=>b.startsWith(`studio/${uid}/`)||(isBuiltinPath(b)&&b.includes("/background/"));
  if(paths.some(p=>!ownCharacter(p))||!ownBackground(background))
    throw new Error("Pick characters and a background from your own studio files or the built-in library.");
  if(story.length<10)throw new Error("Write a short story idea of at least a few words.");
  const scale=Math.min(3,Math.max(0.3,Number(body?.scale)||1));
  const seconds=Math.min(45,Math.max(6,Math.round(Number(body?.seconds)||12)));
  const meta=await itemMeta(uid);
  const cast=paths.map(p=>({path:p,emote:meta[p]?.emote||builtinFor(p)?.emote||"",voice:meta[p]?.voice||builtinFor(p)?.voice||""}));
  const token=(process.env.GITHUB_TOKEN||"").trim();
  if(!token)throw new Error("GITHUB_TOKEN is missing in Vercel, so I cannot start the render.");

  const day=dayIST();
  const jobs=db().collection("studio_jobs");
  const id=jobs.doc().id;
  await jobs.doc(id).set({uid,character:paths[0],cast,background,story,scale,seconds,status:"queued",day,createdAt:FieldValue.serverTimestamp()});

  const r=await fetch(`https://api.github.com/repos/${REPO}/actions/workflows/${WORKFLOW}/dispatches`,{
    method:"POST",
    headers:{Authorization:"Bearer "+token,Accept:"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28","Content-Type":"application/json"},
    body:JSON.stringify({ref:REF,inputs:{job_id:id}}),
  });
  if(!r.ok){
    await jobs.doc(id).set({status:"failed",error:"GitHub did not start the render ("+r.status+")"},{merge:true});
    throw new Error("GitHub did not start the render ("+r.status+"). Try again later.");
  }
  return {id};
}
