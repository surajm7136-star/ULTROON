import {getApps,initializeApp,cert} from "firebase-admin/app";
import {getFirestore} from "firebase-admin/firestore";
function fixKey(raw){
  const k=String(raw).trim().replace(/^["']|["']$/g,"").replace(/\\+n/g,"\n");
  const m=k.match(/-----BEGIN PRIVATE KEY-----([\s\S]*?)-----END PRIVATE KEY-----/);
  if(!m)throw new Error("Private key is missing the BEGIN/END lines");
  const body=m[1].replace(/[^A-Za-z0-9+/=]/g,"");
  return "-----BEGIN PRIVATE KEY-----\n"+body.match(/.{1,64}/g).join("\n")+"\n-----END PRIVATE KEY-----\n";
}
function creds(){
  const sa=process.env.FIREBASE_SERVICE_ACCOUNT;
  if(sa){
    let j;
    try{j=JSON.parse(sa.trim())}catch{throw new Error("FIREBASE_SERVICE_ACCOUNT is not valid JSON: paste the whole file")}
    return {projectId:j.project_id,clientEmail:j.client_email,privateKey:fixKey(j.private_key||"")};
  }
  const e=process.env;
  if(!e.FIREBASE_PROJECT_ID||!e.FIREBASE_CLIENT_EMAIL||!e.FIREBASE_PRIVATE_KEY)throw new Error("Firebase env vars missing in Vercel");
  return {projectId:e.FIREBASE_PROJECT_ID.trim(),clientEmail:e.FIREBASE_CLIENT_EMAIL.trim(),privateKey:fixKey(e.FIREBASE_PRIVATE_KEY)};
}
export function db(){
  if(!getApps().length)initializeApp({credential:cert(creds())});
  return getFirestore();
}
