import {db} from "./db";
import {encryptSecret, decryptSecret} from "./auth";

// Video providers a user can connect. Each user brings their own key, which is stored encrypted.
export const PROVIDERS = {
  happyhorse: {label: "HappyHorse 1.0 (via Pollo.ai)"},
  kling: {label: "Kling 2.6 (via Pollo.ai)"},
};

export async function saveVideoKey(uid, provider, key) {
  await db().collection("video_keys").doc(uid).set({
    provider,
    key: encryptSecret(key),
    hint: key.slice(-4),
    savedAt: new Date(),
  });
}

/** What the page may show: the provider and the last four characters, never the key. */
export async function getVideoKeyInfo(uid) {
  const d = (await db().collection("video_keys").doc(uid).get()).data();
  return d ? {provider: d.provider, hint: d.hint || ""} : null;
}

/** The full key, for the worker that makes the user's Short. Never sent to a browser. */
export async function getVideoKey(uid) {
  const d = (await db().collection("video_keys").doc(uid).get()).data();
  return d ? {provider: d.provider, key: decryptSecret(d.key)} : null;
}

export async function deleteVideoKey(uid) {
  await db().collection("video_keys").doc(uid).delete();
}
