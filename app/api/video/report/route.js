import {db} from "../../../../lib/db";

// Records how one Short went, for the user who asked for it. Called by the worker with the CRON_SECRET bearer token.
export const dynamic = "force-dynamic";

const clean = (v, max) => String(v ?? "").slice(0, max);

export async function POST(req) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== "Bearer " + secret) return Response.json({error: "Not allowed"}, {status: 401});
  const b = await req.json().catch(() => ({}));
  const id = clean(b.job_id, 60);
  const ref = db().collection("daily_jobs").doc(id);
  const job = (await ref.get()).data();
  if (!job) return Response.json({error: "Unknown job"}, {status: 404});
  const patch = {status: clean(b.status, 20), title: clean(b.title, 120), videoUrl: clean(b.videoUrl, 200), error: clean(b.error, 500), reportedAt: new Date()};
  await ref.set(patch, {merge: true});
  await db().collection("daily_status").doc(job.uid).set({jobId: id, ...patch}, {merge: true});
  return Response.json({ok: true});
}
