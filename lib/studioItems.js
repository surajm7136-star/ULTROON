import {db} from "./db";
import {isVoice} from "./studioVoices";

// Display name, voice and emote for each studio file. The file itself stays in Blob under its path;
// these settings live in Firestore, one document per file, so they can change without re-uploading.
const col=()=>db().collection("studio_items");
const idOf=path=>encodeURIComponent(path);
const clean=s=>String(s||"").replace(/[\u0000-\u001f]/g,"").trim();

export async function itemMeta(uid){
  const s=await col().where("uid","==",uid).limit(500).get();
  const meta={};
  for(const d of s.docs){
    const x=d.data();
    meta[x.path]={name:x.name||"",voice:x.voice||"",emote:x.emote||""};
  }
  return meta;
}

export async function setItemMeta(uid,path,patch){
  if(!path.startsWith(`studio/${uid}/`))throw new Error("That file is not in your studio.");
  const out={};
  if("name" in patch)out.name=clean(patch.name).slice(0,40);
  if("voice" in patch){
    const v=clean(patch.voice);
    if(v&&!isVoice(v))throw new Error("Unknown voice.");
    out.voice=v;
  }
  if("emote" in patch)out.emote=clean(patch.emote).slice(0,60);
  await col().doc(idOf(path)).set({uid,path,...out,updatedAt:new Date()},{merge:true});
  return out;
}

export async function deleteItemMeta(uid,path){
  if(!path.startsWith(`studio/${uid}/`))return;
  await col().doc(idOf(path)).delete().catch(()=>{});
}
