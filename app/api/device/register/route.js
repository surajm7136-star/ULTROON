import {db} from "../../../../lib/db";
import {passcodeOk,DEVICE_ID_PATTERN,parseP256PublicKey} from "../../../../lib/deviceAuth";

export async function POST(req){
  const {passcode,deviceId,publicKey,label}=await req.json().catch(()=>({}));
  if(!passcodeOk(passcode))return Response.json({error:"Wrong passcode"},{status:401});
  if(!DEVICE_ID_PATTERN.test(String(deviceId||"")))return Response.json({error:"Bad device id"},{status:400});
  if(!parseP256PublicKey(publicKey))return Response.json({error:"Public key must be a P-256 key"},{status:400});
  await db().collection("trusted_devices").doc(String(deviceId)).set({
    publicKey:String(publicKey),
    label:String(label||"Android device").slice(0,60),
    registeredAt:new Date()
  });
  return Response.json({ok:true});
}
