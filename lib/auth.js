import {createCipheriv,createDecipheriv,createHash,createHmac,randomBytes,timingSafeEqual} from "crypto";
import {db} from "./db";

export const SESSION_COOKIE="ul_session";
const DAY=864e5;

function secret(){
  const s=process.env.AUTH_SECRET;
  if(!s||s.length<16)throw new Error("AUTH_SECRET is missing or shorter than 16 characters in Vercel");
  return s;
}
const hmac=body=>createHmac("sha256",secret()).update(body).digest("base64url");
const same=(a,b)=>{const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&timingSafeEqual(x,y)};
export const sha=s=>createHash("sha256").update(String(s)).digest("hex");

/** Signed cookie value that names the user. Valid for [days]. */
export function signSession(uid,days=30){
  const body=Buffer.from(JSON.stringify({uid,exp:Date.now()+days*DAY})).toString("base64url");
  return body+"."+hmac(body);
}
function readSession(value){
  if(!value||!value.includes("."))return null;
  const [body,sig]=value.split(".");
  if(!same(sig,hmac(body)))return null;
  try{
    const d=JSON.parse(Buffer.from(body,"base64url").toString());
    return d.exp>Date.now()?String(d.uid):null;
  }catch{return null}
}
/** Session cookie valid for [days] days. (Cookie max-age is in seconds, so the days are converted here.) */
export function sessionCookie(value,days=30){
  return {name:SESSION_COOKIE,value,httpOnly:true,secure:true,sameSite:"lax",path:"/",maxAge:days*86400};
}

/**
 * The signed-in user's id. The Android app sends a bearer token; the browser sends the session cookie.
 * Returns null when nobody is signed in.
 */
export async function currentUid(req){
  const auth=req.headers.get("authorization")||"";
  if(auth.startsWith("Bearer ")){
    const snap=await db().collection("api_tokens").doc(sha(auth.slice(7).trim())).get();
    const d=snap.exists?snap.data():null;
    return d&&d.expiresAt>Date.now()?String(d.uid):null;
  }
  return readSession(req.cookies.get(SESSION_COOKIE)?.value);
}

function key(){return createHash("sha256").update(secret()).digest()}
/** AES-256-GCM, used for Google refresh tokens stored in Firestore. */
export function encryptSecret(text){
  const iv=randomBytes(12),c=createCipheriv("aes-256-gcm",key(),iv);
  return Buffer.concat([iv,c.update(text,"utf8"),c.final(),c.getAuthTag()]).toString("base64url");
}
export function decryptSecret(s){
  const b=Buffer.from(s,"base64url");
  const d=createDecipheriv("aes-256-gcm",key(),b.subarray(0,12));
  d.setAuthTag(b.subarray(b.length-16));
  return Buffer.concat([d.update(b.subarray(12,b.length-16)),d.final()]).toString("utf8");
}
