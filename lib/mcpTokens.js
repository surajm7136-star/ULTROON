import {randomBytes} from "crypto";
import {db} from "./db";
import {sha} from "./auth";

// Keys that let Claude connect to Ultron Studio. Only a hash of each key is stored, never the key itself.
const COL="mcp_tokens";

/** Replaces the owner's key. The old key stops working at once. Returns the new key, shown once. */
export async function rotateKey(uid){
  const key="ulm_"+randomBytes(32).toString("base64url");
  const batch=db().batch();
  const old=await db().collection(COL).where("uid","==",uid).get();
  old.docs.forEach(d=>batch.delete(d.ref));
  batch.set(db().collection(COL).doc(sha(key)),{uid,createdAt:new Date()});
  await batch.commit();
  return key;
}

/** Removes every key for this user. */
export async function revokeKey(uid){
  const batch=db().batch();
  const old=await db().collection(COL).where("uid","==",uid).get();
  old.docs.forEach(d=>batch.delete(d.ref));
  await batch.commit();
}

export async function hasKey(uid){
  const s=await db().collection(COL).where("uid","==",uid).limit(1).get();
  return !s.empty;
}

/** The user id a key belongs to, or null when the key is unknown. */
export async function uidForKey(key){
  if(!key||!key.startsWith("ulm_"))return null;
  const d=await db().collection(COL).doc(sha(key)).get();
  return d.exists?String(d.data().uid):null;
}
