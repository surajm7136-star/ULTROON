import {db} from "../../../../lib/db";
import {passcodeOk} from "../../../../lib/deviceAuth";

// Creates a pending approval that trusted phones can review. Protected by the app passcode.
export async function POST(req){
  const {passcode,label}=await req.json().catch(()=>({}));
  if(!passcodeOk(passcode))return Response.json({error:"Wrong passcode"},{status:401});
  const text=String(label??"").replace(/[\r\n]+/g," ").trim().slice(0,300);
  if(!text)return Response.json({error:"Describe the action"},{status:400});
  const ref=await db().collection("pending_approvals").add({label:text,status:"pending",createdAt:new Date()});
  return Response.json({ok:true,id:ref.id});
}
