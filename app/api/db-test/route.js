import {db} from "../../../lib/db";
export async function GET(req){
  const p=new URL(req.url).searchParams.get("p");
  if(!process.env.APP_PASSCODE||p!==process.env.APP_PASSCODE)return new Response("Wrong passcode",{status:401});
  try{
    const ref=await db().collection("healthcheck").add({at:new Date().toISOString()});
    const snap=await ref.get();
    await ref.delete();
    return new Response("Firebase OK: wrote and read "+snap.id);
  }catch(e){return new Response("Firebase error: "+e.message,{status:500})}
}
