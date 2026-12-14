import {currentUid} from "../../../../lib/auth";
import {db} from "../../../../lib/db";

// The chat polls this until an archive is extracted. Only the user who uploaded it can read the result.
export const dynamic="force-dynamic";

export async function GET(req){
  const uid=await currentUid(req);
  if(!uid)return Response.json({error:"Sign in first."},{status:401});
  const id=new URL(req.url).searchParams.get("id")||"";
  const snap=await db().collection("archive_jobs").doc(id).get();
  if(!snap.exists||snap.data().uid!==uid)return Response.json({error:"Unknown archive."},{status:404});
  const d=snap.data();
  return Response.json({
    status:d.status||"queued",
    error:d.error||"",
    text:d.status==="done"?d.text||"":"",
  });
}
