import {passcodeOk} from "../../../../lib/deviceAuth";
import {createPendingApproval} from "../../../../lib/approvals";

// Creates a pending approval that trusted phones can review. Protected by the app passcode.
export async function POST(req){
  const {passcode,label}=await req.json().catch(()=>({}));
  if(!passcodeOk(passcode))return Response.json({error:"Wrong passcode"},{status:401});
  const text=String(label??"").replace(/[\r\n]+/g," ").trim().slice(0,300);
  if(!text)return Response.json({error:"Describe the action"},{status:400});
  const id=await createPendingApproval({label:text,source:"api"});
  if(!id)return Response.json({error:"Could not save the approval"},{status:500});
  return Response.json({ok:true,id});
}
