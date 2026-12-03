import { SITE_URL, SITE_NAME, SITE_DESCRIPTION } from "../lib/site";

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
export default function L({children}){return(<html lang="en"><body style={{margin:0,background:"#060912",color:"#fff",fontFamily:"system-ui,sans-serif"}}>{children}</body></html>)}
