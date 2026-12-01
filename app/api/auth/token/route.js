import {randomBytes} from "crypto";
import {db} from "../../../../lib/db";
import {currentUid,sha} from "../../../../lib/auth";
// A long-lived token for the Android app's floating orb (sent as Authorization: Bearer). Needs a signed-in session.
export async function POST(req){
  const uid=await currentUid(req);
  if(!uid)return Response.json({error:"Sign in first."},{status:401});
  const token=randomBytes(32).toString("base64url");
  await db().collection("api_tokens").doc(sha(token)).set({uid,createdAt:new Date(),expiresAt:Date.now()+180*864e5});
  return Response.json({token});
}
