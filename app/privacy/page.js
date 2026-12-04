// Privacy policy for Ultron. Linked from the Play Store listing and the app's Settings.
import { SITE_NAME } from "../../lib/site";

const PRIVACY_TITLE="Ultron privacy policy";
const PRIVACY_DESCRIPTION="How Ultron stores, uses and deletes your data, including Google user data and how to delete your account.";
export const metadata={
  title:PRIVACY_TITLE,
  description:PRIVACY_DESCRIPTION,
  alternates:{canonical:"/privacy"},
  openGraph:{type:"website",url:"/privacy",siteName:SITE_NAME,title:PRIVACY_TITLE,description:PRIVACY_DESCRIPTION},
};
const contact=process.env.CONTACT_EMAIL||"";
const box={maxWidth:720,margin:"0 auto",padding:"28px 18px 60px",fontFamily:"system-ui,-apple-system,Segoe UI,Roboto,sans-serif",lineHeight:1.6,color:"#EEF3FF",background:"#070B16",minHeight:"100vh"};
export default function Privacy(){
  return <main style={box}>
    <h1 style={{fontSize:26,marginBottom:4}}>Ultron privacy policy</h1>
    <p style={{color:"#8FA0C4",marginTop:0}}>Last updated: 2 December 2026</p>

    <h2 style={{fontSize:18,marginTop:24}}>What Ultron stores on the server</h2>
    <ul>
      <li>Your Google profile: name, email address and profile picture, from Google sign-in.</li>
      <li>Your Google connection: a refresh token, encrypted at rest. It lets Ultron read your YouTube channel and calendar, post the comment replies and calendar events you ask for or switch on, update your video titles, descriptions and tags, upload and schedule videos you send from the app, and save a daily channel report. Ultron only changes YouTube content you have asked it to handle, and you can turn automation off at any time.</li>
      <li>Memories you save, and call summaries you choose to save.</li>
      <li>Usage counts per day, used to limit how much one account can use the service.</li>
      <li>Sign-in tokens and sign-in codes, which expire.</li>
    </ul>

    <h2 style={{fontSize:18,marginTop:24}}>What stays on your phone</h2>
    <ul>
      <li>Your voice profile for the Android app: numbers derived from your voice, never audio.</li>
      <li>Notifications Ultron reads aloud: held in memory only while needed, and never sent to the server.</li>
      <li>Your chat history in the browser, which you can clear at any time in Settings.</li>
    </ul>

    <h2 style={{fontSize:18,marginTop:24}}>Services that process your requests</h2>
    <p>Ultron sends what you ask to these providers only to answer you: Google (sign-in, YouTube, Calendar, Places), Google Gemini (answers), and ElevenLabs (spoken replies). Each provider handles data under its own terms.</p>
    <p>Ultron's use of information received from Google APIs adheres to the Google API Services User Data Policy, including the Limited Use requirements.</p>

    <h2 style={{fontSize:18,marginTop:24}}>Your choices</h2>
    <ul>
      <li>Turn off the unlock greeting, notification reading or the floating orb at any time in Settings.</li>
      <li>Remove the Google connection from your Google account at myaccount.google.com/permissions.</li>
      <li>Delete your account in Settings. This removes your memories, Google connection, saved calls and sign-in tokens, and revokes Google access.</li>
    </ul>

    <h2 style={{fontSize:18,marginTop:24}}>Contact</h2>
    <p>{contact?<>Questions about this policy: <a href={"mailto:"+contact} style={{color:"#3CC8FF"}}>{contact}</a></>:"Questions about this policy: use the contact details on the Ultron store listing."}</p>
  </main>;
}
