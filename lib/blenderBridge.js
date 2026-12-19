// Client for the operator's Blender bridge (ultroon-blender-bridge/bridge_http.py), reached over an
// authenticated tunnel. Server-side only: never send these values to the browser.
//
// Env (set in Vercel, never in chat or in the repo):
//   BLENDER_BRIDGE_URL    e.g. https://bridge.example.com  (no trailing path)
//   BLENDER_BRIDGE_TOKEN  the bridge's BRIDGE_API_TOKEN
//
// Reads are short and synchronous. Edits and renders are background jobs that are polled,
// because a Vercel function cannot wait the 300 s a render can take.

// Short reads only, matching READ_TIMEOUTS in bridge_http.py. Each limit is a little above the bridge's own.
const READ_TIMEOUT_MS={get_addon_info:12000,get_scene_info:25000,list_scene_items:25000,get_object_info:25000};

export class BridgeError extends Error{
  constructor(kind,message,status=502){super(message);this.name="BridgeError";this.kind=kind;this.status=status}
}

function config(){
  const url=(process.env.BLENDER_BRIDGE_URL||"").trim().replace(/\/+$/,"");
  const token=(process.env.BLENDER_BRIDGE_TOKEN||"").trim();
  if(!url||!token)throw new BridgeError("unconfigured","The Blender bridge is not configured.",503);
  return {url,token};
}

async function request(method,path,body,timeoutMs){
  const {url,token}=config();
  let res;
  try{
    res=await fetch(url+path,{
      method,
      headers:{Authorization:`Bearer ${token}`,...(body?{"Content-Type":"application/json"}:{})},
      body:body?JSON.stringify(body):undefined,
      signal:AbortSignal.timeout(timeoutMs),
      cache:"no-store",
    });
  }catch(e){
    if(e?.name==="TimeoutError"||e?.name==="AbortError"){
      throw new BridgeError("timeout",`Blender did not answer within ${Math.round(timeoutMs/1000)} seconds.`,504);
    }
    throw new BridgeError("unavailable","Could not reach the Blender bridge. Check that it and its tunnel are running.",503);
  }
  let data={};
  try{data=await res.json()}catch{}
  if(res.status===401)throw new BridgeError("auth","The Blender bridge rejected its token.",502);
  if(!res.ok){
    const kind=typeof data.kind==="string"?data.kind:"error";
    const status=res.status>=400&&res.status<600?res.status:502;
    throw new BridgeError(kind,typeof data.error==="string"?data.error:`Bridge error ${res.status}`,status);
  }
  return data;
}

// Health: get_addon_info through the bridge.
export function bridgeHealth(){
  return request("GET","/v1/health",null,READ_TIMEOUT_MS.get_addon_info);
}

// Short synchronous read. `type` must be one of READ_TIMEOUT_MS, which is checked again on the bridge.
export function bridgeRead(type,params={}){
  const timeout=READ_TIMEOUT_MS[type];
  if(!timeout)throw new BridgeError("not_allowed",`'${type}' is not a read command.`,400);
  return request("POST","/v1/read",{type,params},timeout);
}

// Starts an edit or render as a background job on the bridge. Returns {job_id, status}.
export function startBridgeJob(code,label=""){
  return request("POST","/v1/jobs",{code,label},15000);
}

// Job status: {job_id, status: "running"|"succeeded"|"failed", result?, error?}.
export function bridgeJob(jobId){
  if(!/^[a-f0-9]{32}$/.test(String(jobId||"")))throw new BridgeError("bad_request","Invalid job id.",400);
  return request("GET",`/v1/jobs/${jobId}`,null,15000);
}
