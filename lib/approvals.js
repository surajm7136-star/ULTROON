import {db} from "./db";
import {createCalendarEvent,postCommentReply} from "./gcal";
import {HttpError} from "./deviceAuth";

const DECISIONS=new Map([["approve","approved"],["reject","rejected"]]);

// Sends a generic ping to the approval ntfy topic. The message carries no details.
export async function notifyApprovalWaiting(){
  const topic=process.env.NTFY_APPROVAL_TOPIC;
  if(!topic||topic.length<24)return;
  try{
    await fetch("https://ntfy.sh/"+encodeURIComponent(topic),{method:"POST",body:"ULTRON_APPROVAL",headers:{Title:"Ultron"}});
  }catch{}
}

// Stores a pending approval and pings the phone. Returns the id, or null if storage failed.
export async function createPendingApproval({tool,args,label,source}){
  try{
    const ref=await db().collection("pending_approvals").add({
      tool:tool||null,args:args||null,label:String(label||"").slice(0,300),
      source:String(source||"unknown"),status:"pending",createdAt:new Date()
    });
    await notifyApprovalWaiting();
    return ref.id;
  }catch{return null}
}

// Runs the real action for an approved tool. Only tools listed here can run.
export async function runApproval(tool,args,uid){
  if(tool==="create_event")return createCalendarEvent(uid,args);
  if(tool==="reply_comment")return postCommentReply(uid,args);
  throw new HttpError("Unknown action",400);
}

// Moves a pending approval to approved or rejected in one transaction, so it can only be decided once.
export async function claimApproval(approvalId,decision,by){
  const next=DECISIONS.get(decision);
  if(!next)throw new HttpError("Unknown decision",400);
  const firestore=db();
  const ref=firestore.collection("pending_approvals").doc(String(approvalId));
  const logRef=firestore.collection("approval_log").doc();
  return firestore.runTransaction(async tx=>{
    const snap=await tx.get(ref);
    if(!snap.exists)throw new HttpError("Approval not found",404);
    const a=snap.data();
    if(a.status!=="pending")throw new HttpError(`This action was already ${a.status}`,409);
    tx.update(ref,{status:next,decidedBy:String(by),decidedAt:new Date()});
    tx.set(logRef,{approvalId:ref.id,label:a.label||"",tool:a.tool||null,decision:next,by:String(by),at:new Date()});
    return {tool:a.tool||null,args:a.args||null,label:a.label||""};
  });
}

// Puts an approved action back to pending when running it failed, so it can be retried.
export async function releaseApproval(approvalId,reason,by){
  try{
    const firestore=db();
    const ref=firestore.collection("pending_approvals").doc(String(approvalId));
    await ref.update({status:"pending",lastError:String(reason).slice(0,300)});
    await firestore.collection("approval_log").add({
      approvalId:String(approvalId),decision:"execution_failed",by:String(by),error:String(reason).slice(0,300),at:new Date()
    });
  }catch{}
}
