import {getApps,initializeApp,cert} from "firebase-admin/app";
import {getFirestore} from "firebase-admin/firestore";
function fixKey(raw){
  const k=raw.trim().replace(/^["']|["']$/g,"").replace(/\\+n/g,"\n");
  const m=k.match(/-----BEGIN PRIVATE KEY-----([\s\S]*?)-----END PRIVATE KEY-----/);
  if(!m)throw new Error("FIREBASE_PRIVATE_KEY is missing the BEGIN/END lines");
  const body=m[1].replace(/[^A-Za-z0-9+/=]/g,"");
  return "-----BEGIN PRIVATE KEY-----\n"+body.match(/.{1,64}/g).join("\n")+"\n-----END PRIVATE KEY-----\n";
}
export function db(){
  if(!process.env.FIREBASE_PROJECT_ID||!process.env.FIREBASE_CLIENT_EMAIL||!process.env.FIREBASE_PRIVATE_KEY)throw new Error("Firebase env vars missing in Vercel");
  if(!getApps().length)initializeApp({credential:cert({projectId:process.env.FIREBASE_PROJECT_ID,clientEmail:process.env.FIREBASE_CLIENT_EMAIL,privateKey:fixKey(process.env.FIREBASE_PRIVATE_KEY)})});
  return getFirestore();
}
