import {getGoogleContext} from "../../../../lib/google";
export async function GET(){return new Response(await getGoogleContext(),{headers:{"Content-Type":"text/plain"}})}
