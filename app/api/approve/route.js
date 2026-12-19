import {runApproval,claimApproval,releaseApproval} from "../../../lib/approvals";
import {currentUid} from "../../../lib/auth";
export async function POST(req){
  const uid=await currentUid(req);
  if(!uid)return Response.json({error:"Sign in first."},{status:401});
  const {tool,args,approvalId,decision="approve"}=await req.json();
  try{
    if(approvalId){
      // Chat-created approval: claim it first so the phone and the web cannot both run it.
      // Run the tool and args that were stored with the approval, never the ones sent in this request.
      const stored=await claimApproval(approvalId,decision,"web");
      if(decision==="reject")return Response.json({ok:true,message:"Rejected. Nothing was done."});
      try{
        const message=await runApproval(stored.tool,stored.args,uid,{approved:true});
        return Response.json({ok:true,message});
      }catch(e){
        await releaseApproval(approvalId,e.message,"web");
        throw e;
      }
    }
    const message=await runApproval(tool,args,uid);
    return Response.json({ok:true,message});
  }catch(e){return Response.json({error:e.message},{status:e.status||500})}
}
