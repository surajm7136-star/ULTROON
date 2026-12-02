import {db} from "../../../../lib/db";
import {currentUid} from "../../../../lib/auth";
import {DEVICE_ID_PATTERN,parseP256PublicKey} from "../../../../lib/deviceAuth";

// Registers this phone for the signed-in user. Each approval later needs this phone's fingerprint or face.
export async function POST(req){
  const uid=await currentUid(req);
  if(!uid)return Response.json({error:"Sign in to Ultron first."},{status:401});
  const {deviceId,publicKey,label}=await req.json().catch(()=>({}));
  if(!DEVICE_ID_PATTERN.test(String(deviceId||"")))return Response.json({error:"Bad device id"},{status:400});
  if(!parseP256PublicKey(publicKey))return Response.json({error:"Public key must be a P-256 key"},{status:400});
  await db().collection("trusted_devices").doc(String(deviceId)).set({
    uid,
    publicKey:String(publicKey),
    label:String(label||"Android device").slice(0,60),
    registeredAt:new Date()
  });
  return Response.json({ok:true});
}
