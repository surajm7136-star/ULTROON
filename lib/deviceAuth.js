import {createPublicKey,verify} from "crypto";
import {db} from "./db";

export const DEVICE_ID_PATTERN=/^[A-Za-z0-9-]{8,64}$/;
const MAX_CLOCK_SKEW_MS=2*60*1000;

export class HttpError extends Error{
  constructor(message,status){super(message);this.status=status}
}

export function passcodeOk(passcode){
  return Boolean(process.env.APP_PASSCODE)&&passcode===process.env.APP_PASSCODE;
}

export function isFresh(timestamp){
  const t=Number(timestamp);
  return Number.isFinite(t)&&Math.abs(Date.now()-t)<=MAX_CLOCK_SKEW_MS;
}

// Accepts base64 DER SubjectPublicKeyInfo for a P-256 key (what Android Keystore exports).
export function parseP256PublicKey(b64){
  try{
    const key=createPublicKey({key:Buffer.from(String(b64),"base64"),format:"der",type:"spki"});
    if(key.asymmetricKeyType!=="ec"||key.asymmetricKeyDetails?.namedCurve!=="prime256v1")return null;
    return key;
  }catch{return null}
}

// Checks that the device is trusted, the request is fresh, and the ECDSA signature over `message` is valid.
export async function verifyDeviceRequest({deviceId,timestamp,signature,message}){
  if(!DEVICE_ID_PATTERN.test(String(deviceId||"")))return {error:"Bad device id",status:400};
  const snap=await db().collection("trusted_devices").doc(String(deviceId)).get();
  if(!snap.exists)return {error:"This device is not trusted. Register it first.",status:401};
  if(!isFresh(timestamp))return {error:"Request expired. Check the phone's clock.",status:401};
  const key=parseP256PublicKey(snap.data().publicKey);
  let ok=false;
  try{
    ok=!!key&&verify("sha256",Buffer.from(message,"utf8"),{key,dsaEncoding:"der"},Buffer.from(String(signature||""),"base64"));
  }catch{ok=false}
  if(!ok)return {error:"Signature check failed",status:401};
  return {device:snap.data()};
}
