import {db} from "../../../../lib/db";
import {googleAccessToken} from "../../../../lib/google";

// Gives the daily video job a short-lived YouTube access token for one account.
// Only callable with the CRON_SECRET bearer token, so it is never reachable by browsers or other users.
export const dynamic="force-dynamic";

export async function POST(req){
  const secret=process.env.CRON_SECRET;
  if(!secret||req.headers.get("authorization")!=="Bearer "+secret)return Response.json({error:"Not allowed"},{status:401});
  const {uid}=await req.json().catch(()=>({}));
  if(!uid||typeof uid!=="string")return Response.json({error:"uid missing"},{status:400});
  const exists=(await db().collection("users").doc(uid).get()).exists;
  if(!exists)return Response.json({error:"Unknown account"},{status:404});
  const access_token=await googleAccessToken(uid);
  if(!access_token)return Response.json({error:"Google is not connected for this account"},{status:409});
  return Response.json({access_token,expires_in:3300});
}
