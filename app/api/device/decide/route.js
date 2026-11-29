import {db} from "../../../../lib/db";
import {verifyDeviceRequest,HttpError} from "../../../../lib/deviceAuth";

const DECISIONS=new Map([["approve","approved"],["reject","rejected"]]);

export async function POST(req){
  const {deviceId,approvalId,decision,timestamp,signature}=await req.json().catch(()=>({}));
  if(!DECISIONS.has(decision))return Response.json({error:"Unknown decision"},{status:400});
  if(!approvalId||String(approvalId).includes("/"))return Response.json({error:"Bad approval id"},{status:400});

  const r=await verifyDeviceRequest({
    deviceId,timestamp,signature,
    message:`decide|${deviceId}|${approvalId}|${decision}|${timestamp}`
  });
  if(r.error)return Response.json({error:r.error},{status:r.status});

  const firestore=db();
  const ref=firestore.collection("pending_approvals").doc(String(approvalId));
  const logRef=firestore.collection("approval_log").doc();
  try{
    // Transaction: a pending action can be decided once, and the log entry is written atomically.
    const status=await firestore.runTransaction(async tx=>{
      const snap=await tx.get(ref);
      if(!snap.exists)throw new HttpError("Approval not found",404);
      const a=snap.data();
      if(a.status!=="pending")throw new HttpError(`This action was already ${a.status}`,409);
      const next=DECISIONS.get(decision);
      tx.update(ref,{status:next,decidedBy:String(deviceId),decidedAt:new Date()});
      tx.set(logRef,{approvalId:ref.id,label:a.label,decision:next,deviceId:String(deviceId),at:new Date()});
      return next;
    });
    return Response.json({ok:true,status});
  }catch(e){
    return Response.json({error:e.message},{status:e.status||500});
  }
}
