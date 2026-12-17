import {FieldValue} from "firebase-admin/firestore";
import {db} from "./db";

// Per-user daily limits keep one account from using up the shared Gemini and ElevenLabs quota.
const DEFAULTS={chat:300,voice:400,short:1};
const ENV={chat:"DAILY_CHAT_LIMIT",voice:"DAILY_VOICE_LIMIT",short:"DAILY_SHORT_LIMIT"};

export class LimitError extends Error{
  constructor(message){super(message);this.status=429}
}

/** Counts one use of [kind] ("chat" or "voice") for the user today (Indian time). Throws LimitError past the limit. */
export async function spend(uid,kind){
  const max=Number(process.env[ENV[kind]])||DEFAULTS[kind];
  const day=new Date(Date.now()+5.5*3600e3).toISOString().slice(0,10);
  const ref=db().collection("usage").doc(`${uid}_${day}`);
  await ref.set({uid,day,[kind]:FieldValue.increment(1)},{merge:true});
  const snap=await ref.get();
  if((snap.data()?.[kind]||0)>max)throw new LimitError(`Today's ${kind} limit is used up. Try again tomorrow.`);
}
