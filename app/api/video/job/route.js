import {db} from "../../../../lib/db";
import {getVideoKey} from "../../../../lib/videoKeys";

// Read by the video worker with the CRON_SECRET bearer token only. It returns the job's key for that job alone.
export const dynamic = "force-dynamic";

export async function GET(req) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== "Bearer " + secret) return Response.json({error: "Not allowed"}, {status: 401});
  const id = String(new URL(req.url).searchParams.get("id") || "");
  if (!/^[\w-]{10,40}$/.test(id)) return Response.json({error: "Bad job id"}, {status: 400});
  const job = (await db().collection("daily_jobs").doc(id).get()).data();
  if (!job) return Response.json({error: "Unknown job"}, {status: 404});
  const saved = await getVideoKey(job.uid);
  if (!saved || saved.provider !== job.provider) return Response.json({error: "The saved key is missing or was changed"}, {status: 409});
  return Response.json({uid: job.uid, topic: job.topic || "", provider: job.provider, apiKey: saved.key});
}
