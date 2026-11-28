import {createCalendarEvent} from "../../../lib/gcal";
export async function POST(req){
  const {tool,args,passcode}=await req.json();
  if(!process.env.APP_PASSCODE||passcode!==process.env.APP_PASSCODE)return Response.json({error:"Wrong passcode"},{status:401});
  if(tool!=="create_event")return Response.json({error:"Unknown action"},{status:400});
  try{return Response.json({ok:true,message:await createCalendarEvent(args)})}
  catch(e){return Response.json({error:e.message},{status:500})}
}
