import {runApproval,claimApproval,releaseApproval} from "../../../lib/approvals";
export async function POST(req){
  const {tool,args,passcode,approvalId,decision="approve"}=await req.json();
  if(!process.env.APP_PASSCODE||passcode!==process.env.APP_PASSCODE)return Response.json({error:"Wrong passcode"},{status:401});
  try{
    if(approvalId){
      // Chat-created approval: claim it first so the phone and the web cannot both run it.
      await claimApproval(approvalId,decision,"web");
      if(decision==="reject")return Response.json({ok:true,message:"Rejected. Nothing was done."});
      try{
        const message=await runApproval(tool,args);
        return Response.json({ok:true,message});
      }catch(e){
        await releaseApproval(approvalId,e.message,"web");
        throw e;
      }
    }
    const message=await runApproval(tool,args);
    return Response.json({ok:true,message});
  }catch(e){return Response.json({error:e.message},{status:e.status||500})}
}
