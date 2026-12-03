import { SITE_URL } from "../lib/site";

// Serves /sitemap.xml. Lists only public pages; API routes are excluded.
export default function sitemap(){
  return [
    {url:SITE_URL+"/",changeFrequency:"weekly",priority:1},
    {url:SITE_URL+"/privacy",lastModified:new Date("2026-12-02"),changeFrequency:"monthly",priority:0.5},
  ];
}
