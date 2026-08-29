/**
 * Regenerates src/lib/brands.ts from simple-icons, so the app carries only the
 * marks it renders. Run with: npm run brands
 */
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";

const si = createRequire(import.meta.url)("simple-icons");

const PICKS = [
  ["siUber", "Uber", "Ride home"],
  ["siSwiggy", "Swiggy", "Food delivery"],
  ["siZomato", "Zomato", "Dining out"],
  ["siBookmyshow", "BookMyShow", "Movies & events"],
  ["siSpotify", "Spotify", "Subscriptions"],
  ["siAirbnb", "Airbnb", "Stays"],
];

const brands = PICKS.map(([key, title, blurb]) => {
  const icon = si[key];
  if (!icon) throw new Error(`simple-icons has no ${key}`);
  return { slug: icon.slug, title, blurb, hex: icon.hex, path: icon.path };
});

writeFileSync(
  "src/lib/brands.ts",
  `// Official brand marks, extracted from simple-icons at build time so the app
// ships six paths instead of the whole icon set. Regenerate with:
//   npm run brands
export type Brand = { slug: string; title: string; blurb: string; hex: string; path: string };

export const brands: Brand[] = ${JSON.stringify(brands, null, 2)};
`
);

console.log(`wrote ${brands.length} brands`);
