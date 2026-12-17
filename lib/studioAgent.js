import {list,del} from "@vercel/blob";
import {db} from "./db";
import {itemMeta,setItemMeta,deleteItemMeta} from "./studioItems";
import {startStudioRender} from "./studio";
import {VOICES,isVoice} from "./studioVoices";
import {builtinItems} from "./builtinAssets";

// The owner's chat tools for Ultron Studio. Every function works only inside that user's own studio/{uid}/ folder.
const pathName=p=>p.replace(/^studio\/[^/]+\/(character|background)\//,"");

async function items(uid){
  const [{blobs},meta]=await Promise.all([list({prefix:`studio/${uid}/`,limit:200}),itemMeta(uid)]);
  return [...builtinItems(),...blobs.map(b=>{
    const m=meta[b.pathname]||{};
    const role=b.pathname.includes("/character/")?"character":b.pathname.includes("/background/")?"background":"";
    return {path:b.pathname,role,label:m.name||pathName(b.pathname),voice:m.voice||"",emote:m.emote||""};
  })].filter(x=>x.role);
}

// Finds one file by its name (or part of it). Refuses when the name could mean more than one file.
function findItem(all,query,role){
  const q=String(query||"").trim().toLowerCase();
  if(!q)throw new Error("Tell me which file, by its name.");
  const pool=role?all.filter(x=>x.role===role):all;
  const exact=pool.filter(x=>x.label.toLowerCase()===q||pathName(x.path).toLowerCase()===q);
  if(exact.length===1)return exact[0];
  const part=pool.filter(x=>x.label.toLowerCase().includes(q)||x.path.toLowerCase().includes(q));
  if(part.length===1)return part[0];
  if(!exact.length&&!part.length)throw new Error(`I could not find "${query}" in your studio.`);
  throw new Error(`"${query}" matches more than one file (${(exact.length?exact:part).map(x=>x.label).join(", ")}). Use the full name.`);
}

const toMs=v=>v?.toDate?v.toDate().getTime():new Date(v||0).getTime();

export async function studioVideos(uid,limit=10){
  const s=await db().collection("studio_jobs").where("uid","==",uid).limit(200).get();
  return s.docs.map(d=>{const x=d.data();return {id:d.id,status:x.status||"",title:x.title||"",videoUrl:x.videoUrl||"",updatedAt:toMs(x.updatedAt||x.createdAt)}})
    .sort((a,b)=>b.updatedAt-a.updatedAt).slice(0,limit);
}

export async function studioSummary(uid){
  const all=await items(uid);
  const chars=all.filter(x=>x.role==="character"), bgs=all.filter(x=>x.role==="background");
  const vids=await studioVideos(uid,5);
  return [
    "Characters: "+(chars.map(c=>`${c.label}${c.voice?" (voice "+c.voice+")":""}${c.emote?" (emote "+c.emote+")":""}`).join("; ")||"none"),
    "Backgrounds: "+(bgs.map(b=>b.label).join("; ")||"none"),
    "Recent videos: "+(vids.map(v=>`${v.title||"untitled"} [${v.status}]${v.videoUrl?" "+v.videoUrl:""}`).join("; ")||"none"),
  ].join("\n");
}

export async function studioRename(uid,query,newName){
  const it=findItem(await items(uid),query);
  const name=String(newName||"").trim();
  if(!name)throw new Error("Give the new name.");
  await setItemMeta(uid,it.path,{name});
  return `Renamed ${it.label} to "${name.slice(0,40)}".`;
}

export async function studioSetVoice(uid,query,voice){
  const it=findItem(await items(uid),query,"character");
  if(!isVoice(voice))throw new Error("Unknown voice. Choose one of: "+VOICES.map(v=>v.id).join(", ")+".");
  await setItemMeta(uid,it.path,{voice});
  return `${it.label} will speak with ${voice}.`;
}

export async function studioSetEmote(uid,query,emote){
  const it=findItem(await items(uid),query,"character");
  await setItemMeta(uid,it.path,{emote:String(emote||"")});
  return emote?`${it.label} will play "${String(emote).slice(0,60)}" in its Shorts.`:`${it.label} will react randomly in its Shorts.`;
}

export async function studioDelete(uid,query){
  const it=findItem(await items(uid),query);
  await del(it.path);
  await deleteItemMeta(uid,it.path);
  return `Deleted ${it.label}.`;
}

export async function studioRender(uid,args){
  const all=await items(uid);
  const names=Array.isArray(args?.characters)?args.characters:(args?.character?[args.character]:[]);
  if(!names.length)throw new Error("Name at least one character to put on stage.");
  const characters=names.map(n=>findItem(all,n,"character").path);
  const background=findItem(all,args?.background,"background").path;
  await startStudioRender(uid,{characters,background,story:args?.story,scale:args?.scale,seconds:args?.seconds});
  return `Started a Short with ${names.join(" and ")}. It takes a few minutes and will show up in the video library.`;
}
