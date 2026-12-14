import {FieldValue} from "firebase-admin/firestore";
import {db} from "./db";
import {LimitError} from "./limits";
import {isOwner} from "./owner";

// Studio renders: one job per user per day (Indian time). A job is saved in Firestore, then GitHub Actions renders it.
// The workflow file must exist on the branch named by STUDIO_REF (default main) for GitHub to start it.
const REPO=process.env.GITHUB_REPO||"surajm7136-star/ultroon";
const WORKFLOW="studio-render.yml";
const REF=process.env.STUDIO_REF||"main";

const dayIST=()=>new Date(Date.now()+5.5*3600e3).toISOString().slice(0,10);

export async function startStudioRender(uid,body){
  const character=String(body?.character||"");
  const background=String(body?.background||"");
  const story=String(body?.story||"").replace(/\s+/g," ").trim().slice(0,600);
  if(!character.startsWith(`studio/${uid}/`)||!background.startsWith(`studio/${uid}/`))
    throw new Error("Pick a character and a background from your own studio files.");
  if(story.length<10)throw new Error("Write a short story idea of at least a few words.");
  const token=(process.env.GITHUB_TOKEN||"").trim();
  if(!token)throw new Error("GITHUB_TOKEN is missing in Vercel, so I cannot start the render.");

  const day=dayIST();
  const usage=db().collection("studio_usage").doc(`${uid}_${day}`);
  const jobs=db().collection("studio_jobs");
  const id=jobs.doc().id;
  await db().runTransaction(async t=>{
    const snap=await t.get(usage);
    const used=snap.data()?.count||0;
    const max=isOwner(uid)?5:1;
    if(used>=max)throw new LimitError(max>1?"You have used today's Studio renders. Try again tomorrow.":"You have already made a Studio video today. Try again tomorrow.");
    t.set(usage,{uid,day,count:used+1},{merge:true});
    t.set(jobs.doc(id),{uid,character,background,story,status:"queued",day,createdAt:FieldValue.serverTimestamp()});
  });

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
