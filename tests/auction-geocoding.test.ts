import assert from "node:assert/strict";
import { test } from "node:test";
import { Prisma, type AuctionAnnouncement } from "@prisma/client";
import { geocodeAuctions } from "../lib/auction-geocoding";

const auction: AuctionAnnouncement = {
  id: "1",
  snapshotId: "snapshot",
  sourceId: "123",
  sourceName: "pvp",
  identityKey: "pvp:123",
  sourceUrl: "https://example.test/123",
  description: "Appartamento",
  address: "Via Roma 1",
  city: "Roma",
  province: "RM",
  startingPrice: new Prisma.Decimal("100000.50"),
  auctionAt: new Date("2099-01-01T10:00:00Z"),
  status: null,
  propertyCategory: "IMMOBILI",
};

test("geocodes only complete addresses and preserves the auction data", async () => {
  const requests: URL[] = [];
  const result = await geocodeAuctions([auction, { ...auction, id: "2", address: null }], "test-key", async (input) => {
    requests.push(new URL(input.toString()));
    return Response.json({ features: [{ center: [12.5, 41.9] }] });
  });
  assert.equal(requests.length, 1);
  assert.match(decodeURIComponent(requests[0].pathname), /Via Roma 1, Roma, RM, Italia/);
  assert.equal(requests[0].searchParams.get("country"), "it");
  assert.equal(requests[0].searchParams.get("types"), "address");
  assert.deepEqual(result, {
    items: [{
      id: "1", description: "Appartamento", location: "Via Roma 1, Roma, RM",
      price: "100000.5", auctionAt: "2099-01-01T10:00:00.000Z",
      sourceUrl: "https://example.test/123", latitude: 41.9, longitude: 12.5,
    }],
    unavailable: 1,
    failed: 0,
  });
});

test("handles missing, invalid, and failed geocoding responses without inventing locations", async () => {
  const responses = [
    Response.json({ features: [] }),
    Response.json({ features: [{ center: [181, 41] }] }),
    new Response(null, { status: 429 }),
  ];
  const result = await geocodeAuctions([auction, auction, auction, auction], "test-key", async () => {
    const response = responses.shift();
    if (!response) throw new Error("offline");
    return response;
  });
  assert.deepEqual(result, { items: [], unavailable: 2, failed: 2 });
});
