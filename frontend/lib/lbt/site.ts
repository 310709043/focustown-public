/**
 * The public origin of the site. Canonicals, hreflang, the sitemap and
 * structured data all build absolute URLs from this, so it must be the
 * host that serves pages: the apex 301s to www.
 */
export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL || "https://www.lowbatterytown.com"
).replace(/\/+$/, "");

export const BRAND = "LowBatteryTown";
export const BRAND_ZH = "低電量小鎮";
/** Owner-approved short names, also explained in the public chat guide. */
export const BRAND_ALIASES = [BRAND_ZH, "LowBattery", "低電量", "Low"];

/** Date the homepage and guide last changed in substance (sitemap lastmod). */
export const CONTENT_UPDATED = "2026-12-18";

/**
 * hreflang x-default: where search engines send visitors whose language we
 * do not offer. English, so the rest of the world lands on a page it can
 * read; the root path itself still follows the visitor's browser language
 * (routing.defaultLocale is unchanged).
 */
export const X_DEFAULT_LOCALE = "en";

/** Official profiles, for the Organization structured data (sameAs). */
export const SOCIAL_PROFILES = [
  "https://www.instagram.com/lowbatterytown",
  "https://www.threads.net/@lowbatterytown",
];

/**
 * Share image of the guide (`slug` "guide") or one of its articles, drawn by
 * scripts/og-images.mjs with the page's title. Site-relative; metadataBase
 * makes it absolute in the meta tags.
 */
export function guideOgImage(locale: string, slug: string): string {
  return `/lbt/og/${locale}/${slug}.jpg`;
}

/** JSON for an inline <script type="application/ld+json">, safe against `</script>`. */
export function jsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
