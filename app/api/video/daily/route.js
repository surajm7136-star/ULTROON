import {currentUid} from "../../../../lib/auth";
import {db} from "../../../../lib/db";
import {getVideoKeyInfo, PROVIDERS} from "../../../../lib/videoKeys";
import {createShort} from "../../../../lib/shorts";
import {LimitError} from "../../../../lib/limits";

// Any signed-in user can make a Short with their own key. Each one goes to that user's own channel.
export const dynamic = "force-dynamic";

export async function GET(request) {
  const uid = await currentUid(request);
  if (!uid) return Response.json({error: "Sign in first."}, {status: 401});
  const s = (await db().collection("daily_status").doc(uid).get()).data() || {};
  const saved = await getVideoKeyInfo(uid);
  return Response.json({
    saved,
    providerLabel: saved ? PROVIDERS[saved.provider]?.label || saved.provider : "",
    status: s.status || "",
    title: s.title || "",
    videoUrl: s.videoUrl || "",
    error: s.error || "",
    reportedAt: s.reportedAt ? new Date(s.reportedAt.toDate?.() || s.reportedAt).toISOString() : "",
  });
}

export async function POST(request) {
  const uid = await currentUid(request);
  if (!uid) return Response.json({error: "Sign in first."}, {status: 401});
  const b = await request.json().catch(() => ({}));
  try {
    const job = await createShort(uid, b?.topic);
    return Response.json({ok: true, topic: job.topic, provider: job.provider});
  } catch (e) {
    const status = e instanceof LimitError ? 429 : 400;
    return Response.json({error: e.message || "Could not start the Short."}, {status});
  }
}
