import {googleAccessToken} from "../../../lib/google";
// Structured data for the dashboard: the user's recent YouTube videos and upcoming calendar events.
export async function POST(req){
  const {passcode}=await req.json();
  if(!process.env.APP_PASSCODE||passcode!==process.env.APP_PASSCODE)return Response.json({error:"Wrong passcode"},{status:401});
  const tok=await googleAccessToken();
  if(!tok)return Response.json({google:false,videos:[],events:[],channel:""});
  const G=url=>fetch(url,{headers:{Authorization:"Bearer "+tok}}).then(r=>r.ok?r.json():null).catch(()=>null);
  const now=new Date();
  const ch=await G("https://www.googleapis.com/youtube/v3/channels?part=snippet,contentDetails&mine=true");
  const c0=ch?.items?.[0];
  const up=c0?.contentDetails?.relatedPlaylists?.uploads;
  const pl=up?await G(`https://www.googleapis.com/youtube/v3/playlistItems?part=snippet&maxResults=6&playlistId=${up}`):null;
  const ids=(pl?.items||[]).map(i=>i.snippet?.resourceId?.videoId).filter(Boolean).join(",");
  const vids=ids?await G(`https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics&id=${ids}`):null;
  const videos=(vids?.items||[]).map(v=>({id:v.id,title:v.snippet.title,thumb:v.snippet.thumbnails?.medium?.url||"",views:Number(v.statistics?.viewCount)||0,url:"https://www.youtube.com/watch?v="+v.id}));
  const ev=await G(`https://www.googleapis.com/calendar/v3/calendars/primary/events?singleEvents=true&orderBy=startTime&maxResults=6&timeMin=${now.toISOString()}&timeMax=${new Date(+now+7*864e5).toISOString()}`);
  const events=(ev?.items||[]).map(e=>({title:e.summary||"Busy",when:e.start?.dateTime||e.start?.date||""}));
  return Response.json({google:true,channel:c0?.snippet?.title||"",videos,events});
}
