import {db} from "../../../../lib/db";
import {verifyDeviceRequest} from "../../../../lib/deviceAuth";

export async function POST(req){
  const {deviceId,timestamp,signature}=await req.json().catch(()=>({}));
  const r=await verifyDeviceRequest({deviceId,timestamp,signature,message:`list|${deviceId}|${timestamp}`});
  if(r.error)return Response.json({error:r.error},{status:r.status});
  const snap=await db().collection("pending_approvals").where("status","==","pending").limit(50).get();
  return Response.json({approvals:snap.docs.map(d=>({id:d.id,label:d.data().label}))});
}
