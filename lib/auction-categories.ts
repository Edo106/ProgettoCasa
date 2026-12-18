export const auctionPropertyCategories = [
  { value: "IMMOBILE_RESIDENZIALE", label: "Immobile residenziale" },
  { value: "IMMOBILE_COMMERCIALE", label: "Immobile commerciale" },
  { value: "IMMOBILE_INDUSTRIALE", label: "Immobile industriale" },
  { value: "IMPIANTO_SPORTIVO", label: "Impianto sportivo" },
  { value: "ALTRA_CATEGORIA", label: "Altra categoria" },
] as const;

/** Returns the display label for a known category, or the original value otherwise. */
export function formatAuctionCategory(value: string): string {
  return auctionPropertyCategories.find((category) => category.value === value)?.label ?? value;
}
