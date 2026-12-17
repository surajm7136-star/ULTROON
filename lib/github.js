// Starts the "Daily video" GitHub Actions workflow for one Short job. The workflow makes the video
// with the user's own key and uploads it to that user's YouTube channel.
// Needs GITHUB_TOKEN in Vercel: a fine-grained token with Actions read and write access to this repository.
const REPO = process.env.GITHUB_REPO || "surajm7136-star/ultroon";
const WORKFLOW = "daily-video.yml";

export async function dispatchShortJob(jobId) {
  const token = (process.env.GITHUB_TOKEN || "").trim();
  if (!token) throw new Error("GITHUB_TOKEN is missing in Vercel, so I cannot start the video job.");
  const r = await fetch(`https://api.github.com/repos/${REPO}/actions/workflows/${WORKFLOW}/dispatches`, {
    method: "POST",
    headers: {Authorization: "Bearer " + token, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "Content-Type": "application/json"},
    body: JSON.stringify({ref: "main", inputs: {job_id: jobId}}),
  });
  if (!r.ok) {
    const t = await r.text();
    throw new Error("GitHub did not start the video job (" + r.status + "): " + t.slice(0, 160));
  }
}
