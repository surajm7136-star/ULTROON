import {db} from "./db";
import {encryptSecret} from "./auth";

const MAX_MEMORIES=200;
const MAX_MEMORY_LENGTH=300;

/** Creates or refreshes the user's profile and stores their Google connection (encrypted). */
export async function saveGoogleConnection(uid,{email,name,picture,refreshToken}){
  const user=db().collection("users").doc(uid);
  await user.set({email:String(email||""),name:String(name||"").slice(0,120),picture:String(picture||""),lastSignIn:new Date()},{merge:true});
  await user.collection("private").doc("google").set({refreshToken:encryptSecret(refreshToken),updatedAt:new Date()});
}

export async function userDoc(uid){
  const snap=await db().collection("users").doc(uid).get();
  return snap.exists?snap.data():null;
}

export async function getMemories(uid){
  const d=await userDoc(uid);
  return Array.isArray(d?.memories)?d.memories:[];
}

/** Saves the user's memories. Keeps at most 200 items of up to 300 characters each. */
export async function setMemories(uid,list){
  const clean=(Array.isArray(list)?list:[])
    .map(m=>String(m??"").replace(/\s+/g," ").trim().slice(0,MAX_MEMORY_LENGTH))
    .filter(Boolean)
    .slice(0,MAX_MEMORIES);
  await db().collection("users").doc(uid).set({memories:clean,updatedAt:new Date()},{merge:true});
  return clean;
}

/** Removes everything stored for the user: profile, Google connection, tokens, devices and saved calls. */
export async function deleteAccount(uid){
  const firestore=db();
  await firestore.collection("users").doc(uid).collection("private").doc("google").delete().catch(()=>{});
  await firestore.collection("users").doc(uid).collection("private").doc("youtube").delete().catch(()=>{});
  await firestore.collection("users").doc(uid).delete().catch(()=>{});
  for(const col of ["api_tokens","trusted_devices","calls"]){
    const snap=await firestore.collection(col).where("uid","==",uid).get();
    for(let i=0;i<snap.docs.length;i+=400){
      const batch=firestore.batch();
      snap.docs.slice(i,i+400).forEach(d=>batch.delete(d.ref));
      await batch.commit();
    }
  }
}
