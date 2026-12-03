// Public site settings, used for canonical URLs, Open Graph tags, robots.txt and sitemap.xml.
// Set NEXT_PUBLIC_SITE_URL in Vercel if the domain ever changes; the default is the live deployment.
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://ultroon-eight.vercel.app").replace(/\/+$/, "");
export const SITE_NAME = "ULTRON";
export const SITE_DESCRIPTION = "Ultron is a voice and chat assistant with a floating orb, Google sign-in, and your own memories, YouTube and calendar in one place.";
