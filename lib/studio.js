import {FieldValue} from "firebase-admin/firestore";
import {db} from "./db";

// Studio renders: no daily limit. A job is saved in Firestore, then GitHub Actions renders it.
// The workflow file must exist on the branch named by STUDIO_REF (default main) for GitHub to start it.
const REPO=process.env.GITHUB_REPO||"surajm7136-star/ultroon";
const WORKFLOW="studio-render.yml";
const REF=process.env.STUDIO_REF||"main";

export const CAMERAS=["orbit","push","static"];

// Cleans a storyboard from the app or the AI: at most 8 shots, each with a spoken line, a camera and 2 to 10 seconds.
export function normalizeShots(list){
  if(!Array.isArray(list))return [];
  return list.slice(0,8).map(s=>({
    line:String(s?.line||"").replace(/\s+/g," ").trim().slice(0,300),
    camera:CAMERAS.includes(s?.camera)?s.camera:"orbit",
    seconds:Math.min(10,Math.max(2,Math.round(Number(s?.seconds))||5)),
  })).filter(s=>s.line.length>0);
}

const dayIST=()=>new Date(Date.now()+5.5*3600e3).toISOString().slice(0,10);

export async function startStudioRender(uid,body){
  const character=String(body?.character||"");
  const background=String(body?.background||"");
  const story=String(body?.story||"").replace(/\s+/g," ").trim().slice(0,600);
  if(!character.startsWith(`studio/${uid}/`)||!background.startsWith(`studio/${uid}/`))
    throw new Error("Pick a character and a background from your own studio files.");
  if(story.length<10)throw new Error("Write a short story idea of at least a few words.");
  const shots=normalizeShots(body?.shots);
  const token=(process.env.GITHUB_TOKEN||"").trim();
  if(!token)throw new Error("GITHUB_TOKEN is missing in Vercel, so I cannot start the render.");

  const day=dayIST();
  const jobs=db().collection("studio_jobs");
  const id=jobs.doc().id;
  await jobs.doc(id).set({uid,character,background,story,shots,status:"queued",day,createdAt:FieldValue.serverTimestamp()});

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
