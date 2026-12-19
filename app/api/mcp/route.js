import {uidForKey} from "../../../lib/mcpTokens";
import {studioSummary,studioVideos,studioRender} from "../../../lib/studioAgent";
import {logActivity} from "../../../lib/mcpActivity";
import {isOwner} from "../../../lib/owner";
import {createPendingApproval} from "../../../lib/approvals";
import {bridgeHealth,bridgeRead,bridgeJob} from "../../../lib/blenderBridge";
import {createHash} from "crypto";

// Ultron Studio for Claude, over the Model Context Protocol (JSON-RPC over HTTP).
// Claude connects with the user's key as a bearer token. Each key reaches only its own user's Studio.
export const dynamic="force-dynamic";
// Blender reads can take up to 25 s on the bridge; the default serverless limit is too short for that.
export const maxDuration=60;
const PROTOCOL="2025-06-18";

const TOOLS=[
  {name:"studio_list",description:"List the user's Ultron Studio characters and backgrounds, with their voices and emotes, and the five most recent videos.",inputSchema:{type:"object",properties:{},additionalProperties:false}},
  {name:"studio_videos",description:"List the user's recent Ultron Studio videos, with status and link.",inputSchema:{type:"object",properties:{limit:{type:"integer",minimum:1,maximum:20}},additionalProperties:false}},
  {name:"studio_render",description:"Render a Short in Ultron Studio with one to three characters on a background. It takes a few minutes and then appears in the video library. Use only when the user asks. The story must be at least 10 characters.",inputSchema:{type:"object",required:["characters","background","story"],properties:{characters:{type:"array",items:{type:"string"},minItems:1,maxItems:3,description:"Character names, as the user uses them."},background:{type:"string",description:"Background name."},story:{type:"string",minLength:10,maxLength:600},scale:{type:"number",minimum:0.3,maximum:3},seconds:{type:"number",minimum:6,maximum:45,description:"Video length in seconds (6 to 45). Defaults to 12."}},additionalProperties:false}},
];

// Blender tools for the owner's account only. Edits never run directly: blender_propose_code queues an
// approval, and the owner approves it in Ultron (see lib/approvals.js).
const BLENDER_TOOLS=[
  {name:"blender_status",description:"Check that the owner's Blender bridge and its add-on are reachable.",inputSchema:{type:"object",properties:{},additionalProperties:false}},
  {name:"blender_scene_info",description:"Summary of the open Blender scene: name, object count, and the first objects with locations.",inputSchema:{type:"object",properties:{},additionalProperties:false}},
  {name:"blender_list_objects",description:"List objects, materials and collections whose names contain the query (empty means all).",inputSchema:{type:"object",properties:{query:{type:"string",maxLength:100},limit:{type:"integer",minimum:1,maximum:200}},additionalProperties:false}},
  {name:"blender_object_info",description:"Details for one object by exact name: type, location, rotation, scale and materials.",inputSchema:{type:"object",required:["name"],properties:{name:{type:"string",minLength:1,maxLength:200}},additionalProperties:false}},
  {name:"blender_propose_code",description:"Propose a Blender Python (bpy) script for the owner to approve. Nothing runs until the owner approves it in Ultron. Renders also go through here, and the approved script runs as a background job of up to 5 minutes.",inputSchema:{type:"object",required:["code","summary"],properties:{code:{type:"string",minLength:1,maxLength:65536},summary:{type:"string",minLength:1,maxLength:200,description:"One plain-language line shown to the owner for approval."}},additionalProperties:false}},
  {name:"blender_job_status",description:"Check a background Blender job that was started after approval: running, succeeded or failed, with its result or error.",inputSchema:{type:"object",required:["job_id"],properties:{job_id:{type:"string",pattern:"^[a-f0-9]{32}$"}},additionalProperties:false}},
];
TOOLS.push(...BLENDER_TOOLS);

async function blenderTool(name,a,uid){
  if(!isOwner(uid))throw new Error("Only the owner can use the Blender tools.");
  if(name==="blender_status")return JSON.stringify((await bridgeHealth()).result);
  if(name==="blender_scene_info")return JSON.stringify((await bridgeRead("get_scene_info")).result);
  if(name==="blender_list_objects")return JSON.stringify((await bridgeRead("list_scene_items",{query:String(a.query||"").slice(0,100),limit:clamp(a.limit,1,200,30)})).result);
  if(name==="blender_object_info"){
    const objectName=String(a.name||"").trim();
    if(!objectName)throw new Error("name is required");
    return JSON.stringify((await bridgeRead("get_object_info",{name:objectName})).result);
  }
  if(name==="blender_job_status")return JSON.stringify(await bridgeJob(a.job_id));
  if(name==="blender_propose_code"){
    const code=String(a.code||"");
    const summary=String(a.summary||"").slice(0,200);
    if(!code.trim())throw new Error("code is required");
    if(Buffer.byteLength(code)>65536)throw new Error("code is larger than 64 KB");
    if(!summary.trim())throw new Error("summary is required");
    const sha256=createHash("sha256").update(code).digest("hex");
    const approvalId=await createPendingApproval({tool:"blender.execute_code",args:{code,summary,sha256},label:"Blender: "+summary,source:"mcp"});
    if(!approvalId)throw new Error("Could not save the approval request. Nothing was changed.");
    return `Approval requested (${approvalId}). Nothing runs until the owner approves it in Ultron. Summary: ${summary}`;
  }
  throw new Error(`Unknown tool: ${name}`);
}

const rpc=(id,result)=>({jsonrpc:"2.0",id,result});
const rpcError=(id,code,message)=>({jsonrpc:"2.0",id:id??null,error:{code,message}});
const clamp=(v,lo,hi,fallback)=>{const n=Number(v);return Number.isFinite(n)?Math.min(hi,Math.max(lo,Math.round(n))):fallback};

export async function POST(request){
  const auth=request.headers.get("authorization")||"";
  const key=auth.startsWith("Bearer ")?auth.slice(7).trim():"";
  const uid=await uidForKey(key);
  if(!uid){
    return Response.json(rpcError(null,-32001,"Unauthorized. Connect with a valid Ultron key."),{status:401,headers:{"WWW-Authenticate":'Bearer realm="ultron-studio"'}});
  }
  let body;
  try{body=await request.json()}catch{return Response.json(rpcError(null,-32700,"Parse error"),{status:400})}
  if(Array.isArray(body))return Response.json(rpcError(null,-32600,"Batch requests are not supported."),{status:400});
  const {id,method,params}=body||{};

  // Notifications have no reply.
  if(typeof method==="string"&&method.startsWith("notifications/"))return new Response(null,{status:202});

  try{
    if(method==="initialize"){
      return Response.json(rpc(id,{protocolVersion:PROTOCOL,capabilities:{tools:{}},serverInfo:{name:"ultron-studio",version:"1.0.0"}}));
    }
    if(method==="ping")return Response.json(rpc(id,{}));
    if(method==="tools/list")return Response.json(rpc(id,{tools:TOOLS}));
    if(method==="tools/call"){
      const name=params?.name;
      const a=params?.arguments||{};
      let text;
      if(name==="studio_list"){
        text=await studioSummary(uid);
      }else if(name==="studio_videos"){
        const vids=await studioVideos(uid,clamp(a.limit,1,20,10));
        text=vids.map(v=>`${v.title||"untitled"} [${v.status}]${v.videoUrl?" "+v.videoUrl:""}`).join("\n")||"No videos yet.";
      }else if(name==="studio_render"){
        text=await studioRender(uid,{characters:a.characters,background:a.background,story:a.story,scale:a.scale,seconds:a.seconds});
      }else if(BLENDER_TOOLS.some(t=>t.name===name)){
        text=await blenderTool(name,a,uid);
      }else{
        return Response.json(rpcError(id,-32602,`Unknown tool: ${name}`));
      }
      await logActivity(uid,{tool:name,ok:true,summary:text}).catch(()=>{});
      return Response.json(rpc(id,{content:[{type:"text",text}]}));
    }
    return Response.json(rpcError(id,-32601,`Method not found: ${method}`));
  }catch(e){
    // Tool errors go back as a normal result marked isError, so Claude can explain them.
    await logActivity(uid,{tool:params?.name,ok:false,summary:e.message}).catch(()=>{});
    return Response.json(rpc(id,{content:[{type:"text",text:e.message}],isError:true}));
  }
}

export async function GET(){
  return new Response(null,{status:405,headers:{Allow:"POST"}});
}
