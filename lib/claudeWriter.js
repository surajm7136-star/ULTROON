// Asks Claude to write a short story for a Studio Short. Needs ANTHROPIC_API_KEY in the server settings.
const API="https://api.anthropic.com/v1/messages";

export async function writeStory({idea,characters=[],background=""}){
  const key=(process.env.ANTHROPIC_API_KEY||"").trim();
  if(!key)throw new Error("Claude is not set up for stories yet. The owner needs to add ANTHROPIC_API_KEY in the server settings.");
  const model=(process.env.ANTHROPIC_MODEL||"claude-haiku-5-5").trim();
  const names=characters.length?characters.join(", "):"the characters on stage";
  const res=await fetch(API,{
    method:"POST",
    headers:{"content-type":"application/json","x-api-key":key,"anthropic-version":"2023-06-01"},
    body:JSON.stringify({
      model,
      max_tokens:300,
      system:"You write very short stories for a 30-second animated Short. Reply with the story only: plain text, two to four sentences, under 500 characters, family friendly, no title, no lists, no quotes around it.",
      messages:[{role:"user",content:`Idea: ${idea}\nCharacters: ${names}\nBackground: ${background||"a simple scene"}`}],
    }),
    signal:AbortSignal.timeout(25000),
  });
  if(!res.ok){
    const t=await res.text().catch(()=>"");
    throw new Error(`Claude could not write the story right now (${res.status}). ${t.slice(0,160)}`.trim());
  }
  const j=await res.json();
  const text=(j.content||[]).filter(b=>b.type==="text").map(b=>b.text).join(" ").replace(/\s+/g," ").trim();
  if(text.length<10)throw new Error("Claude returned an empty story. Try again with a little more detail.");
  return text.slice(0,600);
}
