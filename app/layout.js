import Script from "next/script";
import { SITE_URL, SITE_NAME, SITE_DESCRIPTION } from "../lib/site";

// Microsoft Clarity analytics. Loads after the page is interactive.
const CLARITY=`(function(c,l,a,r,i,t,y){c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);})(window, document, "clarity", "script", "zn2pjfpteu");`;

export const metadata={
  metadataBase:new URL(SITE_URL),
  title:{default:"ULTRON: voice and chat assistant",template:"%s | ULTRON"},
  description:SITE_DESCRIPTION,
  alternates:{canonical:"/"},
  robots:{index:true,follow:true},
  verification:{google:"W1hng9neVfvxA5gZ6lC_NPUsIIlCltO6sX9mts1szSA"},
  openGraph:{
    type:"website",
    url:"/",
    siteName:SITE_NAME,
    title:"ULTRON: voice and chat assistant",
    description:SITE_DESCRIPTION,
    images:[{url:"/icon-512.png",width:512,height:512,alt:"ULTRON"}],
  },
  manifest:"/manifest.json",
};
export const viewport={themeColor:"#060912",width:"device-width",initialScale:1,viewportFit:"cover"};
export default function L({children}){return(<html lang="en"><body style={{margin:0,background:"#060912",color:"#fff",fontFamily:"system-ui,sans-serif"}}>{children}<Script id="clarity-script" strategy="afterInteractive" dangerouslySetInnerHTML={{__html:CLARITY}}/></body></html>)}
