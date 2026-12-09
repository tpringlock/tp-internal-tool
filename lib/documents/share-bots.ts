/**
 * Link-preview crawlers (chat apps, social networks, search engines). They
 * open a share page to read its title and preview image; such visits are not
 * logged as a person opening the link (C4).
 */
export const PREVIEW_BOT_PATTERNS: readonly string[] = [
  "facebookexternalhit",
  "facebot",
  "zalo",
  "twitterbot",
  "slackbot",
  "telegrambot",
  "whatsapp",
  "linkedinbot",
  "discordbot",
  "googlebot",
  "bingbot",
  "skypeuripreview",
];

/** True when the User-Agent belongs to a known link-preview crawler. */
export function isPreviewBot(userAgent: string | null | undefined): boolean {
  if (!userAgent) return false;
  const ua = userAgent.toLowerCase();
  // Zalo's in-app browser also says "Zalo" but carries a normal browser UA
  // (Mozilla ... Mobile Safari / Chrome). The preview fetcher does not.
  return PREVIEW_BOT_PATTERNS.some((p) => {
    if (!ua.includes(p)) return false;
    if (p === "zalo" || p === "whatsapp") return !/\b(mobile safari|chrome\/|crios\/|version\/)/.test(ua);
    return true;
  });
}
