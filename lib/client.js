// Shared helpers for the browser: read API replies safely and turn network failures into plain words.

/** Reads a JSON reply from our API. A non-JSON reply (for example an HTML error page) never throws; it gets a plain message. */
export async function readJson(r){
  const text=await r.text().catch(()=>"");
  let data={};
  try{data=text?JSON.parse(text):{}}catch{data={}}
  if(!r.ok&&!data.error)data.error=friendlyStatus(r.status);
  return data;
}

/** A plain sentence for an HTTP status, used when the server gives no message of its own. */
export function friendlyStatus(status){
  if(status===401)return "Please sign in again.";
  if(status===403)return "You don't have permission for that.";
  if(status===404)return "That could not be found.";
  if(status===429)return "The limit has been reached for now. Try again later.";
  if(status>=500)return `Ultron had a problem on its side (error ${status}). Try again in a moment.`;
  return `Something went wrong (error ${status}).`;
}

/** A plain sentence for any error: network drops become "No connection", everything else keeps its own message. */
export function friendlyError(e){
  if(e instanceof TypeError)return "No connection. Check your internet and try again.";
  return e?.message||"Something went wrong. Try again.";
}
