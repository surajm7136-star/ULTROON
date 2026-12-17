import {FieldValue} from "firebase-admin/firestore";
import {db} from "./db";
import {spend} from "./limits";
import {getVideoKeyInfo, PROVIDERS} from "./videoKeys";
import {dispatchShortJob} from "./github";

/** Queues one Short for a user with their saved key. One Short per user per day (Indian time). */
export async function createShort(uid, topicRaw) {
  const saved = await getVideoKeyInfo(uid);
  if (!saved) throw new Error("Save your video API key first, in the Daily Short panel.");
  const topic = String(topicRaw || "").replace(/\s+/g, " ").trim().slice(0, 200);
  if (topic && topic.length < 5) throw new Error("Give the topic at least a few words, or leave it empty.");
  await spend(uid, "short");
  const id = db().collection("daily_jobs").doc().id;
  const day = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
  const status = db().collection("daily_status").doc(uid);
  await db().collection("daily_jobs").doc(id).set({uid, topic, provider: saved.provider, status: "queued", day, createdAt: FieldValue.serverTimestamp()});
  await status.set({jobId: id, status: "queued", title: "", videoUrl: "", error: "", reportedAt: new Date()}, {merge: true});
  try {
    await dispatchShortJob(id);
  } catch (e) {
    await status.set({status: "failed", error: String(e.message || e).slice(0, 400), reportedAt: new Date()}, {merge: true});
    throw e;
  }
  return {id, topic: topic || "your saved topic", provider: PROVIDERS[saved.provider]?.label || saved.provider};
}
