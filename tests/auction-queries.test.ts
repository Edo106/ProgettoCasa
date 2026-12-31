import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { PrismaClient } from "@prisma/client";
import { AuctionSnapshotStore } from "../lib/auction-snapshot-store";
import { getAuctionResults, parseAuctionFilters } from "../lib/auction-queries";

const prisma = new PrismaClient();
const collectionIds = new Set<string>();

after(async () => {
  await prisma.auctionCollectionState.deleteMany({ where: { id: { in: [...collectionIds] } } });
  await prisma.auctionSnapshot.deleteMany({ where: { collectionId: { in: [...collectionIds] } } });
  await prisma.$disconnect();
});

test("validates inclusive price and real calendar date ranges", () => {
  assert.ok(parseAuctionFilters({ minPrice: "20", maxPrice: "10" }).error);
  assert.ok(parseAuctionFilters({ fromDate: "2026-02-31" }).error);
  assert.ok(parseAuctionFilters({ minPrice: "-1" }).error);
  assert.equal(parseAuctionFilters({ fromDate: "2026-03-29", toDate: "2026-03-29" }).error, null);
  assert.deepEqual(parseAuctionFilters({ location: "  Roma  " }).filters, { location: "Roma" });
  assert.deepEqual(parseAuctionFilters({ location: "  " }).filters, {});
  assert.ok(parseAuctionFilters({ location: ["Roma", "Milano"] }).error);
});

test("combines filters, excludes missing fields, and retains snapshot pagination", async () => {
  const collectionId = `test-${randomUUID()}`;
  collectionIds.add(collectionId);
  const store = new AuctionSnapshotStore(prisma, collectionId);
  const run = await store.start();
  await store.addPage(run, [
    { sourceId: "1", sourceUrl: "https://example.test/1", city: "Roma", province: "RM", address: "Via Appia 1", startingPrice: "100", auctionAt: new Date("2099-03-29T21:59:00Z"), propertyCategory: "IMMOBILE_RESIDENZIALE" },
    { sourceId: "2", sourceUrl: "https://example.test/2", city: "Milano", province: "MI", address: "Corso Italia 2", startingPrice: "100", auctionAt: new Date("2099-03-29T22:00:00Z"), propertyCategory: "IMMOBILE_RESIDENZIALE" },
    { sourceId: "3", sourceUrl: "https://example.test/3", city: "Roma", startingPrice: null, auctionAt: null, propertyCategory: "IMMOBILE_RESIDENZIALE" },
    { sourceId: "4", sourceUrl: "https://example.test/4", city: "Roma", startingPrice: "100", auctionAt: new Date("2099-03-29T21:00:00Z"), status: "AGGIUDICATA", propertyCategory: "IMMOBILE_RESIDENZIALE" },
    { sourceId: "5", sourceUrl: "https://example.test/5", city: "Roma", startingPrice: "100", auctionAt: new Date("2020-03-29T21:00:00Z"), propertyCategory: "IMMOBILE_RESIDENZIALE" },
    { sourceId: "6", sourceUrl: "https://example.test/6", city: "Roma", startingPrice: "100", auctionAt: new Date("2099-03-29T21:00:00Z"), status: "DESERTA", propertyCategory: "IMMOBILE_RESIDENZIALE" },
  ], 6);
  await store.publish(run, 6, 6);

  const parsed = parseAuctionFilters({ city: "rom", minPrice: "100", maxPrice: "100", fromDate: "2099-03-29", toDate: "2099-03-29" });
  assert.equal(parsed.error, null);
  const result = await getAuctionResults(prisma, collectionId, parsed.filters, 1, run.snapshotId);
  assert.equal(result.kind, "results");
  assert.deepEqual(result.items.map((item) => item.sourceId), ["1"]);

  const unfiltered = await getAuctionResults(prisma, collectionId, {}, 1, run.snapshotId);
  assert.deepEqual(unfiltered.items.map((item) => item.sourceId), ["1", "2"]);
  for (const location of ["rom", "rm", "appia"]) {
    const matches = await getAuctionResults(prisma, collectionId, parseAuctionFilters({ location }).filters, 1, run.snapshotId);
    assert.deepEqual(matches.items.map((item) => item.sourceId), ["1"]);
  }
  const combined = await getAuctionResults(prisma, collectionId, parseAuctionFilters({ location: "appia", city: "Milano" }).filters, 1, run.snapshotId);
  assert.equal(combined.kind, "no-matches");
  const past = await getAuctionResults(prisma, collectionId, parseAuctionFilters({ toDate: "2021-01-01" }).filters, 1);
  assert.equal(past.kind, "no-matches");
  const noMatches = await getAuctionResults(prisma, collectionId, { city: "Napoli" }, 1);
  assert.equal(noMatches.kind, "no-matches");
});

test("keeps pagination pinned to its snapshot after publication of a new one", async () => {
  const collectionId = `test-${randomUUID()}`;
  collectionIds.add(collectionId);
  const store = new AuctionSnapshotStore(prisma, collectionId);
  const first = await store.start();
  const records = Array.from({ length: 25 }, (_, index) => ({
    sourceId: String(index + 1).padStart(2, "0"),
    sourceUrl: `https://example.test/${index + 1}`,
    auctionAt: new Date("2099-01-01T10:00:00Z"),
    propertyCategory: "IMMOBILE_RESIDENZIALE",
  }));
  const allRecords = [
    ...records,
    { sourceId: "00", sourceUrl: "https://example.test/ended", auctionAt: new Date("2020-01-01T10:00:00Z"), propertyCategory: "IMMOBILE_RESIDENZIALE" },
    { sourceId: "26", sourceUrl: "https://example.test/awarded", auctionAt: new Date("2099-01-01T10:00:00Z"), status: "AGGIUDICATA", propertyCategory: "IMMOBILE_RESIDENZIALE" },
  ];
  await store.addPage(first, allRecords, allRecords.length);
  await store.publish(first, allRecords.length, allRecords.length);
  const second = await store.start();
  await store.publish(second, 0, 0);

  const result = await getAuctionResults(prisma, collectionId, {}, 2, first.snapshotId);
  assert.equal(result.kind, "results");
  assert.equal(result.snapshotId, first.snapshotId);
  assert.equal(result.totalPages, 2);
  assert.deepEqual(result.items.map((item) => item.sourceId), ["25"]);
  const current = await getAuctionResults(prisma, collectionId, {}, 1);
  assert.equal(current.kind, "empty");
});

test("reports an empty listing when all announcements are concluded or undated", async () => {
  const collectionId = `test-${randomUUID()}`;
  collectionIds.add(collectionId);
  const store = new AuctionSnapshotStore(prisma, collectionId);
  const run = await store.start();
  await store.addPage(run, [
    { sourceId: "1", sourceUrl: "https://example.test/1", auctionAt: new Date("2020-01-01T10:00:00Z"), propertyCategory: "IMMOBILE_RESIDENZIALE" },
    { sourceId: "2", sourceUrl: "https://example.test/2", auctionAt: new Date("2099-01-01T10:00:00Z"), status: "AGGIUDICATA", propertyCategory: "IMMOBILE_RESIDENZIALE" },
    { sourceId: "3", sourceUrl: "https://example.test/3", propertyCategory: "IMMOBILE_RESIDENZIALE" },
  ], 3);
  await store.publish(run, 3, 3);

  const result = await getAuctionResults(prisma, collectionId, {}, 1);
  assert.equal(result.kind, "empty");
  assert.equal(result.totalPages, 0);
  assert.deepEqual(result.items, []);
});

test("reports unavailable, failed, stale and expired collection states", async () => {
  const collectionId = `test-${randomUUID()}`;
  collectionIds.add(collectionId);
  const store = new AuctionSnapshotStore(prisma, collectionId);
  assert.equal((await getAuctionResults(prisma, collectionId, {}, 1)).kind, "unavailable");

  const first = await store.start();
  await store.publish(first, 0, 0);
  await prisma.auctionSnapshot.update({
    where: { id: first.snapshotId },
    data: { completedAt: new Date(Date.now() - 25 * 60 * 60 * 1000) },
  });
  const failed = await store.start();
  await store.fail(failed, "Source unavailable");
  const result = await getAuctionResults(prisma, collectionId, {}, 1);
  assert.equal(result.kind, "empty");
  assert.equal(result.stale, true);
  assert.equal(result.updateFailed, true);

  await prisma.auctionSnapshot.update({
    where: { id: first.snapshotId },
    data: { retiredAt: new Date(Date.now() - 25 * 60 * 60 * 1000) },
  });
  assert.equal((await getAuctionResults(prisma, collectionId, {}, 1, first.snapshotId)).kind, "expired");
});
