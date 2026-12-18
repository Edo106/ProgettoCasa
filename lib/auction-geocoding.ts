import type { AuctionAnnouncement } from "@prisma/client";

export type MapAuction = {
  id: string;
  description: string | null;
  location: string;
  price: string | null;
  auctionAt: string | null;
  sourceUrl: string;
  latitude: number;
  longitude: number;
};

export async function geocodeAuctions(
  auctions: AuctionAnnouncement[],
  apiKey: string,
  fetcher: typeof fetch = fetch,
): Promise<{ items: MapAuction[]; unavailable: number; failed: number }> {
  const results = await Promise.all(auctions.map(async (auction) => {
    if (!auction.address || !auction.city) return { kind: "unavailable" as const };
    const query = [auction.address, auction.city, auction.province, "Italia"].filter(Boolean).join(", ");
    const url = new URL(`https://api.maptiler.com/geocoding/${encodeURIComponent(query)}.json`);
    url.searchParams.set("key", apiKey);
    url.searchParams.set("country", "it");
    url.searchParams.set("types", "address");
    url.searchParams.set("limit", "1");
    try {
      const response = await fetcher(url, { signal: AbortSignal.timeout(10000), next: { revalidate: 86400 } });
      if (!response.ok) return { kind: "failed" as const };
      const data = await response.json();
      const center = data?.features?.[0]?.center;
      if (!Array.isArray(center) || center.length < 2 ||
          typeof center[0] !== "number" || !Number.isFinite(center[0]) || center[0] < -180 || center[0] > 180 ||
          typeof center[1] !== "number" || !Number.isFinite(center[1]) || center[1] < -90 || center[1] > 90) {
        return { kind: "unavailable" as const };
      }
      return {
        kind: "found" as const,
        item: {
          id: auction.id,
          description: auction.description,
          location: [auction.address, auction.city, auction.province].filter(Boolean).join(", "),
          price: auction.startingPrice?.toString() ?? null,
          auctionAt: auction.auctionAt?.toISOString() ?? null,
          sourceUrl: auction.sourceUrl,
          longitude: center[0],
          latitude: center[1],
        },
      };
    } catch {
      return { kind: "failed" as const };
    }
  }));
  return {
    items: results.flatMap((result) => result.kind === "found" ? [result.item] : []),
    unavailable: results.filter((result) => result.kind === "unavailable").length,
    failed: results.filter((result) => result.kind === "failed").length,
  };
}
