import {db} from "./db";

// A short record of each call Claude makes to a user's Studio. Only the tool name, the outcome and a
// one-line summary are kept, never the story text or the file contents.
const COL="mcp_activity";
const clip=(s,n)=>String(s||"").replace(/\s+/g," ").trim().slice(0,n);

export async function logActivity(uid,{tool,ok,summary}){
  await db().collection(COL).add({uid,tool:clip(tool,60),ok:!!ok,summary:clip(summary,200),at:new Date()});
}

/** The user's most recent Claude calls, newest first. */
export async function recentActivity(uid,limit=50){
  const s=await db().collection(COL).where("uid","==",uid).limit(300).get();
  const toMs=v=>v?.toDate?v.toDate().getTime():new Date(v||0).getTime();
  return s.docs.map(d=>{const x=d.data();return {id:d.id,tool:x.tool||"",ok:!!x.ok,summary:x.summary||"",at:toMs(x.at)}})
    .sort((a,b)=>b.at-a.at).slice(0,limit);
}
