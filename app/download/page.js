// Download page for the Ultron Android app and the web app.
// The interactive UI lives in components/DownloadPage.js; this file keeps the metadata.
import DownloadPage from "../../components/DownloadPage";
import { SITE_NAME } from "../../lib/site";

const TITLE = "Download ULTRON";
const DESCRIPTION = "Get the ULTRON Android app: a voice and chat assistant with a floating orb, memories, Google integration and Shorts studio.";
export const metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/download" },
  openGraph: { type: "website", url: "/download", siteName: SITE_NAME, title: TITLE, description: DESCRIPTION },
};

// Where the Android APK is downloaded from. Set NEXT_PUBLIC_APK_URL in Vercel to the
// release asset link. Falls back to a file in public/ if that is not set.
const APK_URL = process.env.NEXT_PUBLIC_APK_URL || "/ultron.apk";

export default function Page() {
  return <DownloadPage apkUrl={APK_URL} version="1.1" />;
}
