// The owner is the one account set in OWNER_UID. Only the owner can give management commands
// (YouTube automation, video edits, the daily video status). Everyone else keeps their own features.
export function isOwner(uid){
  const owner=(process.env.OWNER_UID||"").trim();
  return !!uid&&!!owner&&uid===owner;
}
