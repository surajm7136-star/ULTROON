// Starts the "Daily video" GitHub Actions workflow with a topic. The workflow makes the video and uploads it.
// Needs GITHUB_TOKEN in Vercel: a fine-grained token with Actions read and write access to this repository.
const REPO=process.env.GITHUB_REPO||"surajm7136-star/ultroon";
const WORKFLOW="daily-video.yml";

export async function startVideoJob(topic){
  const token=(process.env.GITHUB_TOKEN||"").trim();
  if(!token)throw new Error("GITHUB_TOKEN is missing in Vercel, so I cannot start the video job.");
  const clean=String(topic||"").replace(/\s+/g," ").trim().slice(0,200);
  // An empty topic uses the saved topic in video/topic.txt. A typed topic must be a few words.
  if(clean&&clean.length<5)throw new Error("Give me a topic of at least a few words.");
  const r=await fetch(`https://api.github.com/repos/${REPO}/actions/workflows/${WORKFLOW}/dispatches`,{
    method:"POST",
    headers:{Authorization:"Bearer "+token,Accept:"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28","Content-Type":"application/json"},
    body:JSON.stringify({ref:"main",inputs:{topic:clean}}),
  });
  if(!r.ok){const t=await r.text();throw new Error("GitHub did not start the video job ("+r.status+"): "+t.slice(0,160))}
  return clean;
}
