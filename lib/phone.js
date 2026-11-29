export const PHONE={ring_phone:"Ring my phone",flashlight_on:"Turn on flashlight",flashlight_off:"Turn off flashlight",dnd_on:"Turn on Do Not Disturb",dnd_off:"Turn off Do Not Disturb",set_volume:"Set media volume",open_app:"Open app",speak:"Say aloud"};
export const APPS=["whatsapp","youtube","youtube studio","maps","camera","calculator","chrome","gmail","calendar","clock"];
export function cleanPhoneAction(a){
  const action=String(a?.action||"");
  if(!Object.prototype.hasOwnProperty.call(PHONE,action))return null;
  let value=String(a?.value||"").trim().slice(0,200);
  if(action==="open_app"){value=value.toLowerCase();if(!APPS.includes(value))return null}
  else if(action==="set_volume"){const n=Math.round(Number(value));if(!(n>=0&&n<=100))return null;value=String(n)}
  else if(action==="speak"){value=value.replace(/[|\n\r]/g," ").trim();if(!value)return null}
  else value="";
  return {action,value,label:PHONE[action]+(value?": "+value+(action==="set_volume"?"%":""):"")};
}
export async function sendToPhone(a){
  if(process.env.PHONE_ACTIONS==="off")throw new Error("Phone actions are switched off");
  const topic=process.env.NTFY_TOPIC;
  if(!topic||topic.length<24)throw new Error("NTFY_TOPIC is missing or too short (use 24+ random characters)");
  const c=cleanPhoneAction(a);
  if(!c)throw new Error("That phone action is not allowed");
  const r=await fetch("https://ntfy.sh/"+encodeURIComponent(topic),{method:"POST",body:"ULTRON|"+c.action+"|"+c.value});
  if(!r.ok)throw new Error("ntfy error "+r.status);
  return "Sent to your phone: "+c.label+".";
}
