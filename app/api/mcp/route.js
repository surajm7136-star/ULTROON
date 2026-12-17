import {uidForKey} from "../../../lib/mcpTokens";
import {studioSummary,studioVideos,studioRender} from "../../../lib/studioAgent";
import {logActivity} from "../../../lib/mcpActivity";

// Ultron Studio for Claude, over the Model Context Protocol (JSON-RPC over HTTP).
// Claude connects with the user's key as a bearer token. Each key reaches only its own user's Studio.
export const dynamic="force-dynamic";
const PROTOCOL="2025-06-18";

const TOOLS=[
  {name:"studio_list",description:"List the user's Ultron Studio characters and backgrounds, with their voices and emotes, and the five most recent videos.",inputSchema:{type:"object",properties:{},additionalProperties:false}},
  {name:"studio_videos",description:"List the user's recent Ultron Studio videos, with status and link.",inputSchema:{type:"object",properties:{limit:{type:"integer",minimum:1,maximum:20}},additionalProperties:false}},
  {name:"studio_render",description:"Render a Short in Ultron Studio with one to three characters on a background. It takes a few minutes and then appears in the video library. Use only when the user asks. The story must be at least 10 characters.",inputSchema:{type:"object",required:["characters","background","story"],properties:{characters:{type:"array",items:{type:"string"},minItems:1,maxItems:3,description:"Character names, as the user uses them."},background:{type:"string",description:"Background name."},story:{type:"string",minLength:10,maxLength:600},scale:{type:"number",minimum:0.3,maximum:3},seconds:{type:"number",minimum:6,maximum:45,description:"Video length in seconds (6 to 45). Defaults to 12."}},additionalProperties:false}},
];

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
