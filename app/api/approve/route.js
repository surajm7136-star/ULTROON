import {createCalendarEvent,postCommentReply} from "../../../lib/gcal";
import {sendToPhone} from "../../../lib/phone";
export async function POST(req){
  const {tool,args,passcode}=await req.json();
  if(!process.env.APP_PASSCODE||passcode!==process.env.APP_PASSCODE)return Response.json({error:"Wrong passcode"},{status:401});
  try{
    let message;
    if(tool==="create_event")message=await createCalendarEvent(args);
    else if(tool==="reply_comment")message=await postCommentReply(args);
    else if(tool==="phone_action")message=await sendToPhone(args);
    else return Response.json({error:"Unknown action"},{status:400});
    return Response.json({ok:true,message});
  }catch(e){return Response.json({error:e.message},{status:500})}
}
