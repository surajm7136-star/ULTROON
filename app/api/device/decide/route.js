import {verifyDeviceRequest} from "../../../../lib/deviceAuth";
import {claimApproval,runApproval,releaseApproval} from "../../../../lib/approvals";

const DECISIONS=new Set(["approve","reject"]);

export async function POST(req){
  const {deviceId,approvalId,decision,timestamp,signature}=await req.json().catch(()=>({}));
  if(!DECISIONS.has(decision))return Response.json({error:"Unknown decision"},{status:400});
  if(!approvalId||String(approvalId).includes("/"))return Response.json({error:"Bad approval id"},{status:400});

  const r=await verifyDeviceRequest({
    deviceId,timestamp,signature,
    message:`decide|${deviceId}|${approvalId}|${decision}|${timestamp}`
  });
  if(r.error)return Response.json({error:r.error},{status:r.status});
  // The phone's registered owner. Actions run for this account, never for a uid sent in the request.
  const ownerUid=String(r.device.uid||"");

  try{
    // The claim is a transaction, so an approval can be decided only once across phone and web.
    const claimed=await claimApproval(approvalId,decision,String(deviceId));
    let message="";
    if(decision==="approve"&&claimed.tool){
      try{
        message=await runApproval(claimed.tool,claimed.args,ownerUid,{approved:true});
      }catch(e){
        await releaseApproval(approvalId,e.message,String(deviceId));
        throw e;
      }
    }
    return Response.json({ok:true,status:decision==="approve"?"approved":"rejected",message});
  }catch(e){
    return Response.json({error:e.message},{status:e.status||500});
  }
}
