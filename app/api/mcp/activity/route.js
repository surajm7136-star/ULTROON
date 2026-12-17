import {currentUid} from "../../../../lib/auth";
import {recentActivity} from "../../../../lib/mcpActivity";

// The signed-in user's Claude activity: recent calls and totals. Each user sees only their own.
export const dynamic="force-dynamic";

export async function GET(request){
  const uid=await currentUid(request);
  if(!uid)return Response.json({error:"Sign in to see Claude activity."},{status:401});
  try{
    const items=await recentActivity(uid,50);
    const startOfToday=new Date();startOfToday.setHours(0,0,0,0);
    const byTool={};
    for(const x of items)byTool[x.tool]=(byTool[x.tool]||0)+1;
    return Response.json({
      items,
      totals:{
        calls:items.length,
        today:items.filter(x=>x.at>=startOfToday.getTime()).length,
        failed:items.filter(x=>!x.ok).length,
        renders:byTool.studio_render||0,
        lastAt:items[0]?.at||0,
      },
    });
  }catch(e){
    return Response.json({error:e.message},{status:500});
  }
}
