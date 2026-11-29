import {getApps,initializeApp,cert} from "firebase-admin/app";
import {getFirestore} from "firebase-admin/firestore";
function fixKey(raw){
  const k=String(raw).trim().replace(/^["']|["']$/g,"").replace(/\\+n/g,"\n");
  const m=k.match(/-----BEGIN PRIVATE KEY-----([\s\S]*?)-----END PRIVATE KEY-----/);
  if(!m)throw new Error("Private key is missing the BEGIN/END lines");
  const body=m[1].replace(/[^A-Za-z0-9+/=]/g,"");
  return "-----BEGIN PRIVATE KEY-----\n"+body.match(/.{1,64}/g).join("\n")+"\n-----END PRIVATE KEY-----\n";
}
function parseSA(sa){
  const t=String(sa).trim();
  try{const j=JSON.parse(t);return {projectId:j.project_id,clientEmail:j.client_email,privateKey:fixKey(j.private_key||"")}}
  catch(e){if(e.message.startsWith("Private key"))throw e}
  const g=r=>(t.match(r)||[])[1];
  const projectId=g(/"project_id"\s*:\s*"([^"]+)"/),clientEmail=g(/"client_email"\s*:\s*"([^"]+)"/),pk=g(/"private_key"\s*:\s*"([\s\S]*?-----END PRIVATE KEY-----[\s\S]*?)"/);
  if(!projectId||!clientEmail||!pk)throw new Error(`FIREBASE_SERVICE_ACCOUNT is incomplete (starts with "${t[0]}", ${t.length} characters; a full file is about 2,300). Copy the whole .json file again, from { to }`);
  return {projectId,clientEmail,privateKey:fixKey(pk)};
}
function creds(){
  const e=process.env;
  if(e.FIREBASE_SERVICE_ACCOUNT)return parseSA(e.FIREBASE_SERVICE_ACCOUNT);
  if(!e.FIREBASE_PROJECT_ID||!e.FIREBASE_CLIENT_EMAIL||!e.FIREBASE_PRIVATE_KEY)throw new Error("Firebase env vars missing in Vercel");
  return {projectId:e.FIREBASE_PROJECT_ID.trim(),clientEmail:e.FIREBASE_CLIENT_EMAIL.trim(),privateKey:fixKey(e.FIREBASE_PRIVATE_KEY)};
}
export function db(){
  if(!getApps().length)initializeApp({credential:cert(creds())});
  return getFirestore();
}
