export const SETTINGS={wifi:"android.settings.WIFI_SETTINGS",bluetooth:"android.settings.BLUETOOTH_SETTINGS",sound:"android.settings.SOUND_SETTINGS",display:"android.settings.DISPLAY_SETTINGS",battery_saver:"android.settings.BATTERY_SAVER_SETTINGS",location:"android.settings.LOCATION_SOURCE_SETTINGS",airplane:"android.settings.AIRPLANE_MODE_SETTINGS"};
export const ACTIONS=["flashlight_on","flashlight_off","vibrate","set_alarm","set_timer","call","sms","whatsapp","navigate","open_settings"];
const s=(v,n)=>String(v??"").replace(/[\r\n]+/g," ").trim().slice(0,n);
function num(v,wa){
  let n=String(v||"").replace(/[\s\-().]/g,"");
  if(!/^\+?\d{5,15}$/.test(n))return null;
  if(wa){n=n.replace("+","");if(/^\d{10}$/.test(n))n="91"+n}
  return n;
}
const dur=sec=>sec>=3600?Math.floor(sec/3600)+" h "+Math.round((sec%3600)/60)+" min":sec>=60?Math.round(sec/60)+" min":sec+" sec";
export function cleanDeviceAction(a){
  const action=s(a?.action,30);
  if(!ACTIONS.includes(action))return null;
  const c={action};
  if(action==="flashlight_on")c.label="Turn on the flashlight";
  else if(action==="flashlight_off")c.label="Turn off the flashlight";
  else if(action==="vibrate")c.label="Vibrate the phone";
  else if(action==="set_alarm"){
    const h=Number(a.hour),m=Number(a.minute);
    if(!(Number.isInteger(h)&&h>=0&&h<=23&&Number.isInteger(m)&&m>=0&&m<=59))return null;
    c.hour=h;c.minute=m;c.text=s(a.label,60);
    c.label="Set alarm for "+String(h).padStart(2,"0")+":"+String(m).padStart(2,"0")+(c.text?" ("+c.text+")":"");
  }else if(action==="set_timer"){
    const sec=Math.round(Number(a.seconds));
    if(!(sec>=1&&sec<=86400))return null;
    c.seconds=sec;c.text=s(a.label,60);
    c.label="Set timer for "+dur(sec)+(c.text?" ("+c.text+")":"");
  }else if(action==="call"){
    const n=num(a.number,false);if(!n)return null;
    c.number=n;c.label="Open the dialler for "+n;
  }else if(action==="sms"){
    const n=num(a.number,false);if(!n)return null;
    c.number=n;c.text=s(a.text,500);c.label="Open a text to "+n+(c.text?': "'+c.text+'"':"");
  }else if(action==="whatsapp"){
    const n=num(a.number,true);if(!n)return null;
    c.number=n;c.text=s(a.text,500);c.label="Open WhatsApp chat with +"+n+(c.text?': "'+c.text+'"':"");
  }else if(action==="navigate"){
    const d=s(a.destination,120);if(!d)return null;
    c.destination=d;c.label="Show directions to "+d;
  }else if(action==="open_settings"){
    const p=s(a.page,30);if(!Object.prototype.hasOwnProperty.call(SETTINGS,p))return null;
    c.page=p;c.label="Open "+p.replace("_"," ")+" settings";
  }
  return c;
}
export function buildTarget(c){
  const e=encodeURIComponent;
  if(c.action==="set_alarm")return "intent:#Intent;action=android.intent.action.SET_ALARM;i.android.intent.extra.alarm.HOUR="+c.hour+";i.android.intent.extra.alarm.MINUTES="+c.minute+(c.text?";S.android.intent.extra.alarm.MESSAGE="+e(c.text):"")+";end";
  if(c.action==="set_timer")return "intent:#Intent;action=android.intent.action.SET_TIMER;i.android.intent.extra.alarm.LENGTH="+c.seconds+(c.text?";S.android.intent.extra.alarm.MESSAGE="+e(c.text):"")+";end";
  if(c.action==="call")return "tel:"+c.number;
  if(c.action==="sms")return "sms:"+c.number+(c.text?"?body="+e(c.text):"");
  if(c.action==="whatsapp")return "https://wa.me/"+c.number+(c.text?"?text="+e(c.text):"");
  if(c.action==="navigate")return "https://www.google.com/maps/dir/?api=1&destination="+e(c.destination);
  if(c.action==="open_settings")return "intent:#Intent;action="+SETTINGS[c.page]+";end";
  return null;
}
let torchStream=null;
async function torch(on){
  if(!on){torchStream?.getTracks().forEach(t=>t.stop());torchStream=null;return "Flashlight off."}
  if(torchStream)return "The flashlight is already on.";
  if(!navigator.mediaDevices?.getUserMedia)throw new Error("This browser cannot reach the camera");
  const st=await navigator.mediaDevices.getUserMedia({video:{facingMode:"environment"}});
  const tr=st.getVideoTracks()[0];
  const caps=tr.getCapabilities?tr.getCapabilities():{};
  if(!caps.torch){st.getTracks().forEach(x=>x.stop());throw new Error("This browser cannot control the flashlight")}
  await tr.applyConstraints({advanced:[{torch:true}]});
  torchStream=st;
  return "Flashlight on. Keep Ultron open, and ask me to turn it off.";
}
export async function runDevice(c){
  if(c.action==="flashlight_on")return torch(true);
  if(c.action==="flashlight_off")return torch(false);
  if(c.action==="vibrate"){
    if(!navigator.vibrate)throw new Error("This browser cannot vibrate the phone");
    navigator.vibrate([200,100,200,100,400]);return "Vibrating.";
  }
  const t=buildTarget(c);
  if(!t)throw new Error("Unknown action");
  if(t.startsWith("https:"))window.open(t,"_blank");else window.location.href=t;
  const done={set_alarm:"Opening Clock with the alarm filled in. Confirm it there if asked.",set_timer:"Opening Clock with the timer filled in. Start it there if asked.",call:"Opening the dialler. Tap call yourself.",sms:"Opening your text app. Press send yourself.",whatsapp:"Opening WhatsApp. Press send yourself.",navigate:"Opening Maps.",open_settings:"Opening settings."};
  return done[c.action]||"Done.";
}
