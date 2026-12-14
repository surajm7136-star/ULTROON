import {FieldValue} from "firebase-admin/firestore";
import {db} from "./db";

// Archives attached in chat (rar, 7z and others) are extracted by a GitHub Actions worker.
// The workflow file must exist on the branch named by STUDIO_REF (default main) for GitHub to start it.
const REPO=process.env.GITHUB_REPO||"surajm7136-star/ultroon";
const REF=process.env.STUDIO_REF||"main";

export async function startArchiveJob(uid,path,name){
  if(!String(path||"").startsWith(`archives/${uid}/`))throw new Error("That archive is not in your upload folder.");
  const safeName=String(name||"archive").replace(/[^\w. -]/g,"_").slice(0,120);
  const token=(process.env.GITHUB_TOKEN||"").trim();
  if(!token)throw new Error("GITHUB_TOKEN is missing in Vercel, so I cannot open archives.");
  const jobs=db().collection("archive_jobs");
  const id=jobs.doc().id;
  await jobs.doc(id).set({uid,path,name:safeName,status:"queued",createdAt:FieldValue.serverTimestamp()});
  const r=await fetch(`https://api.github.com/repos/${REPO}/actions/workflows/extract-archive.yml/dispatches`,{
    method:"POST",
    headers:{Authorization:"Bearer "+token,Accept:"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28","Content-Type":"application/json"},
    body:JSON.stringify({ref:REF,inputs:{job_id:id}}),
  });
  if(!r.ok){
    await jobs.doc(id).set({status:"failed",error:"GitHub did not start the extraction ("+r.status+")"},{merge:true});
    throw new Error("GitHub did not start the extraction ("+r.status+"). Try again later.");
  }
  return {id};
}
