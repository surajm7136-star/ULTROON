import {db} from "../../../../lib/db";
import {currentUid} from "../../../../lib/auth";
// The signed-in account: name, email and whether Google is connected.
export async function GET(req){
  const uid=await currentUid(req);
  if(!uid)return Response.json({user:null},{status:401});
  const firestore=db();
  const d=(await firestore.collection("users").doc(uid).get()).data()||{};
  const google=(await firestore.collection("users").doc(uid).collection("private").doc("google").get()).exists;
  return Response.json({user:{uid,name:d.name||"",email:d.email||"",picture:d.picture||"",google}});
}
