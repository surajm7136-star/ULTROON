import { SITE_URL } from "../lib/site";

// Serves /robots.txt. Public pages are crawlable; API routes are not.
export default function robots(){
  return {
    rules:[{userAgent:"*",allow:"/",disallow:["/api/"]}],
    sitemap:SITE_URL+"/sitemap.xml",
  };
}
