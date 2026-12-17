import {currentUid} from "../../../../lib/auth";
import {PROVIDERS, getVideoKeyInfo, saveVideoKey, deleteVideoKey} from "../../../../lib/videoKeys";

// A user's own video-generator key. The key is written once and never sent back; only its last four characters are shown.
export const dynamic = "force-dynamic";

const list = () => Object.entries(PROVIDERS).map(([id, p]) => ({id, label: p.label}));

export async function GET(request) {
  const uid = await currentUid(request);
  if (!uid) return Response.json({error: "Sign in first."}, {status: 401});
  return Response.json({providers: list(), saved: await getVideoKeyInfo(uid)});
}

export async function POST(request) {
  const uid = await currentUid(request);
  if (!uid) return Response.json({error: "Sign in first."}, {status: 401});
  const b = await request.json().catch(() => ({}));
  const provider = String(b?.provider || "");
  const key = String(b?.key || "").trim();
  if (!PROVIDERS[provider]) return Response.json({error: "Pick a video provider."}, {status: 400});
  if (key.length < 16 || key.length > 200 || /\s/.test(key)) return Response.json({error: "That does not look like a full API key."}, {status: 400});
  await saveVideoKey(uid, provider, key);
  return Response.json({ok: true, saved: await getVideoKeyInfo(uid)});
}

export async function DELETE(request) {
  const uid = await currentUid(request);
  if (!uid) return Response.json({error: "Sign in first."}, {status: 401});
  await deleteVideoKey(uid);
  return Response.json({ok: true});
}
