// Voices a character can speak with. These are Edge TTS voice ids, used for the narration in rendered Shorts.
export const VOICES=[
  {id:"en-US-AndrewNeural",label:"Andrew (US, male)"},
  {id:"en-US-GuyNeural",label:"Guy (US, male)"},
  {id:"en-US-AriaNeural",label:"Aria (US, female)"},
  {id:"en-US-JennyNeural",label:"Jenny (US, female)"},
  {id:"en-GB-RyanNeural",label:"Ryan (UK, male)"},
  {id:"en-GB-SoniaNeural",label:"Sonia (UK, female)"},
  {id:"en-IN-PrabhatNeural",label:"Prabhat (India, male)"},
  {id:"en-IN-NeerjaNeural",label:"Neerja (India, female)"},
];
export const DEFAULT_VOICE="en-US-AndrewNeural";
export const isVoice=v=>VOICES.some(x=>x.id===v);
