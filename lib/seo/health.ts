import type { VenueFacts } from "@/lib/seo/json-ld";
import { restaurantPicture } from "@/lib/seo/metadata";
import { openingHoursSpecification } from "@/lib/seo/opening-hours";
import { searchablePages, type VisibilityFacts } from "@/lib/seo/visibility";

export interface SeoCheck {
  id: string;
  label: string;
  passed: boolean;
  tip: string;
  /** Without it the restaurant cannot appear in search results at all. */
  required?: boolean;
  /** Where the owner can put it right. Empty: on this screen. */
  href: string;
}

const GENERAL = "/dashboard/settings?section=general";
const MENU = "/dashboard/menu";
const SHORT_DESCRIPTION = 50;

export interface MenuCounts {
  dishes: number;
  withPicture: number;
  withDescription: number;
}

const most = (part: number, all: number) => all > 0 && part * 2 >= all;

/** What is done and what is missing, measured on the saved data. It says nothing about ranking. */
export function seoHealth(venue: VenueFacts, facts: VisibilityFacts, menu: MenuCounts) {
  const checks: SeoCheck[] = [
    { id: "profile", required: true, label: "Public profile is switched on", passed: facts.seo.publicProfileEnabled, tip: "Switch on the public profile.", href: "" },
    { id: "indexing", required: true, label: "Search engines may list it", passed: facts.seo.allowIndexing, tip: "Switch on search engine listing.", href: "" },
    { id: "menu", required: true, label: "The menu has available dishes", passed: facts.dishCount > 0, tip: "An empty menu is not shown to search engines. Add a dish.", href: MENU },
    { id: "description", label: `Description of ${SHORT_DESCRIPTION} letters or more`, passed: (venue.description ?? "").trim().length >= SHORT_DESCRIPTION, tip: "Describe your food and place in one or two sentences.", href: "" },
    { id: "address", label: "Street address", passed: Boolean(venue.address?.trim()), tip: "Add the address, so that nearby guests can find you.", href: GENERAL },
    { id: "city", label: "City", passed: Boolean(venue.seo.city), tip: "Add your city. It is used in titles and local results.", href: "" },
    { id: "phone", label: "Phone number", passed: Boolean(venue.phone?.trim()), tip: "Add a phone number that guests may call.", href: GENERAL },
    { id: "hours", label: "Opening days and hours", passed: Boolean(openingHoursSpecification(venue)), tip: "Set both times, and days such as “Mon - Sun”.", href: GENERAL },
    { id: "cuisines", label: "Kind of food", passed: venue.seo.cuisines.length > 0, tip: "Add one to three, such as Pakistani or BBQ.", href: "" },
    { id: "picture", label: "Picture for shared links", passed: Boolean(restaurantPicture(venue)), tip: "Add a cover, a logo or a sharing picture as JPG or PNG.", href: "" },
    { id: "map", label: "Google Maps link", passed: Boolean(venue.seo.googleMapsUrl), tip: "Paste your Google Maps link.", href: "" },
    { id: "dish-pictures", label: "Most dishes have a picture", passed: most(menu.withPicture, menu.dishes), tip: "Pictures also appear when a dish is shared.", href: MENU },
    { id: "dish-descriptions", label: "Most dishes have a description", passed: most(menu.withDescription, menu.dishes), tip: "A dish needs a description or a picture to get its own search page.", href: MENU },
  ];
  const passed = checks.filter((check) => check.passed).length;
  return { passed, total: checks.length, score: Math.round((passed / checks.length) * 100), checks, pages: searchablePages(facts) };
}
