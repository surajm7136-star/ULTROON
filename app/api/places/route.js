// Nearby stores from Google Places (New). Needs GOOGLE_MAPS_API_KEY with the Places API enabled.
import {currentUid} from "../../../lib/auth";
export async function POST(req){
  if(!(await currentUid(req)))return Response.json({error:"Sign in first."},{status:401});
  const {lat,lng}=await req.json();
  const key=process.env.GOOGLE_MAPS_API_KEY;
  if(!key)return Response.json({status:"setup"});
  if(typeof lat!=="number"||typeof lng!=="number"||Math.abs(lat)>90||Math.abs(lng)>180)return Response.json({error:"Bad location"},{status:400});
  const r=await fetch("https://places.googleapis.com/v1/places:searchNearby",{method:"POST",headers:{"Content-Type":"application/json","X-Goog-Api-Key":key,"X-Goog-FieldMask":"places.id,places.displayName,places.formattedAddress,places.rating,places.googleMapsUri,places.currentOpeningHours.openNow"},body:JSON.stringify({includedTypes:["store","shopping_mall","supermarket"],maxResultCount:6,rankPreference:"DISTANCE",locationRestriction:{circle:{center:{latitude:lat,longitude:lng},radius:2000}}})});
  if(!r.ok)return Response.json({error:"Places error "+r.status},{status:502});
  const d=await r.json();
  return Response.json({status:"ok",places:(d.places||[]).map(p=>({id:p.id,name:p.displayName?.text||"",address:p.formattedAddress||"",rating:p.rating??null,open:p.currentOpeningHours?.openNow??null,url:p.googleMapsUri||""}))});
}
