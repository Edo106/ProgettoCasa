import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { PrismaClient } from "@prisma/client";
import { getAuctionResults } from "../lib/auction-queries";
import { AuctionSnapshotStore } from "../lib/auction-snapshot-store";
import { synchronizeAuctions } from "../lib/auction-sync";

const prisma = new PrismaClient();
const collectionIds = new Set<string>();

function createStore() {
  const collectionId = `test-${randomUUID()}`;
  collectionIds.add(collectionId);
  return new AuctionSnapshotStore(prisma, collectionId);
}

after(async () => {
  await prisma.auctionCollectionState.deleteMany({
    where: { id: { in: [...collectionIds] } },
  });
  await prisma.auctionSnapshot.deleteMany({
    where: { collectionId: { in: [...collectionIds] } },
  });
  await prisma.$disconnect();
});

test("publishes a complete snapshot and retains it after a failed run", async () => {
  const store = createStore();
  const first = await store.start();
  await store.publish(first, 0, 0);

  const second = await store.start();
  await store.fail(second, "Source unavailable");

  const state = await prisma.auctionCollectionState.findUniqueOrThrow({
    where: { id: store.collectionId },
    include: { activeSnapshot: true, latestRun: true },
  });
  assert.equal(state.activeSnapshotId, first.snapshotId);
  assert.equal(state.activeSnapshot?.state, "complete");
  assert.equal(state.latestRun?.state, "failed");
  assert.ok(state.lastSuccessfulAt);
});

test("rejects competing runs and prevents an expired worker from publishing", async () => {
  const store = createStore();
  const first = await store.start();
  await assert.rejects(store.start(), /already running/i);

  await prisma.auctionCollectionState.update({
    where: { id: store.collectionId },
    data: { leaseExpiresAt: new Date(0) },
  });
  const second = await store.start();
  await assert.rejects(store.publish(first, 0, 0), /lease/i);
  await store.publish(second, 0, 0);

  const state = await prisma.auctionCollectionState.findUniqueOrThrow({
    where: { id: store.collectionId },
    include: { latestRun: true },
  });
  assert.equal(state.activeSnapshotId, second.snapshotId);
  assert.equal(state.latestRun?.state, "succeeded");
});

test("does not publish an incomplete snapshot", async () => {
  const store = createStore();
  const run = await store.start();
  await store.fail(run, "Incomplete response");

  const state = await prisma.auctionCollectionState.findUniqueOrThrow({
    where: { id: store.collectionId },
  });
  assert.equal(state.activeSnapshotId, null);
  assert.equal(state.latestRunState, "failed");
});

test("rejects negative auction prices in persisted snapshots", async () => {
  const store = createStore();
  const run = await store.start();
  await assert.rejects(store.addPage(run, [{
    sourceId: "1",
    sourceUrl: "https://example.test/1",
    startingPrice: "-1",
    propertyCategory: "IMMOBILE_RESIDENZIALE",
  }], 1));
  await store.fail(run, "Invalid price");
});

test("keeps a replaced snapshot for 24 hours before cleanup", async () => {
  const store = createStore();
  const first = await store.start();
  await store.publish(first, 0, 0);
  const second = await store.start();
  await store.publish(second, 0, 0);

  await store.cleanup();
  assert.ok(await prisma.auctionSnapshot.findUnique({ where: { id: first.snapshotId } }));
  await prisma.auctionSnapshot.update({
    where: { id: first.snapshotId },
    data: { retiredAt: new Date(Date.now() - 25 * 60 * 60 * 1000) },
  });
  await store.cleanup();
  assert.equal(await prisma.auctionSnapshot.findUnique({ where: { id: first.snapshotId } }), null);
  assert.ok(await prisma.auctionSnapshot.findUnique({ where: { id: second.snapshotId } }));
});

test("publishes when source totals grow and records repeat across pages", async () => {
  const store = createStore();
  const pages = [["1"], ["1", "2"], ["3"]];
  await synchronizeAuctions(store, async (number) => {
    const sourceIds = pages[number];
    return {
      number,
      sourceIds,
      records: sourceIds.map((sourceId) => ({
        sourceId,
        sourceUrl: `https://example.test/${sourceId}`,
        propertyCategory: "IMMOBILE_RESIDENZIALE",
      })),
      totalPages: number === 0 ? 2 : 3,
      totalElements: number === 0 ? 2 : 3,
      first: number === 0,
      last: number === 2,
    };
  });
  const state = await prisma.auctionCollectionState.findUniqueOrThrow({
    where: { id: store.collectionId },
    include: { activeSnapshot: true },
  });
  assert.equal(state.latestRunState, "succeeded");
  assert.equal(state.activeSnapshot?.sourceRecordCount, 4);
  assert.equal(state.activeSnapshot?.propertyRecordCount, 3);
  const records = await prisma.auctionAnnouncement.findMany({
    where: { snapshotId: state.activeSnapshotId! },
    orderBy: { sourceId: "asc" },
  });
  assert.deepEqual(records.map((record) => record.sourceId), ["1", "2", "3"]);
});

test("stops at the current last page when source totals shrink", async () => {
  const store = createStore();
  const visited: number[] = [];
  await synchronizeAuctions(store, async (number) => {
    visited.push(number);
    return {
      number,
      sourceIds: [String(number + 1)],
      records: [],
      totalPages: number === 0 ? 3 : 2,
      totalElements: number === 0 ? 3 : 2,
      first: number === 0,
      last: number === 1,
    };
  });
  assert.deepEqual(visited, [0, 1]);
  const state = await prisma.auctionCollectionState.findUniqueOrThrow({
    where: { id: store.collectionId },
  });
  assert.equal(state.latestRunState, "succeeded");
});

test("publishes source additions, changes, and removals in a new snapshot", async () => {
  const store = createStore();
  const page = (ids: string[], price: string) => async () => ({
    number: 0,
    sourceIds: ids,
    records: ids.map((sourceId) => ({
      sourceId,
      sourceUrl: `https://example.test/${sourceId}`,
      startingPrice: price,
      propertyCategory: "IMMOBILE_RESIDENZIALE",
    })),
    totalPages: 1,
    totalElements: ids.length,
    first: true,
    last: true,
  });
  await synchronizeAuctions(store, page(["1", "2"], "100"));
  await synchronizeAuctions(store, page(["2", "3"], "200"));
  const state = await prisma.auctionCollectionState.findUniqueOrThrow({
    where: { id: store.collectionId },
  });
  assert.ok(state.activeSnapshotId);
  const records = await prisma.auctionAnnouncement.findMany({
    where: { snapshotId: state.activeSnapshotId },
    orderBy: { sourceId: "asc" },
  });
  assert.deepEqual(records.map((record) => record.sourceId), ["2", "3"]);
  assert.equal(records[0].startingPrice?.toString(), "200");
});

test("excludes past auctions from both sources while preserving source counts and undated records", async () => {
  const store = createStore();
  const page = (sourceName: string) => async () => {
    const records = [
      { sourceId: `${sourceName}-past`, auctionAt: new Date("2000-01-01T00:00:00Z") },
      { sourceId: `${sourceName}-future`, auctionAt: new Date("2100-01-01T00:00:00Z") },
      { sourceId: `${sourceName}-undated`, auctionAt: null },
    ].map((record) => ({
      ...record,
      sourceName,
      sourceUrl: `https://example.test/${record.sourceId}`,
      propertyCategory: "IMMOBILE_RESIDENZIALE",
    }));
    return {
      number: 0,
      sourceIds: records.map((record) => record.sourceId),
      records,
      totalPages: 1,
      totalElements: records.length,
      first: true,
      last: true,
    };
  };

  await synchronizeAuctions(store, page("pvp"), page("astalegale"));
  const state = await prisma.auctionCollectionState.findUniqueOrThrow({
    where: { id: store.collectionId },
    include: { activeSnapshot: true, latestRun: true },
  });
  assert.ok(state.activeSnapshotId);
  const records = await prisma.auctionAnnouncement.findMany({
    where: { snapshotId: state.activeSnapshotId },
    orderBy: { sourceId: "asc" },
  });
  assert.deepEqual(records.map((record) => record.sourceId), [
    "astalegale-future", "astalegale-undated", "pvp-future", "pvp-undated",
  ]);
  assert.equal(state.activeSnapshot?.sourceRecordCount, 6);
  assert.equal(state.activeSnapshot?.propertyRecordCount, 4);
  assert.equal(state.latestRun?.state, "succeeded");
});

test("publishes primary and already fetched records when Astalegale fails", async () => {
  for (const failAt of [0, 1]) {
    const store = createStore();
    const page = (sourceName: string) => ({
      number: 0,
      sourceIds: [sourceName],
      records: [{
        sourceId: sourceName,
        sourceName,
        sourceUrl: `https://example.test/${sourceName}`,
        auctionAt: new Date("2100-01-01T00:00:00Z"),
        propertyCategory: "IMMOBILE_RESIDENZIALE",
      }],
      totalPages: sourceName === "pvp" ? 1 : 2,
      totalElements: sourceName === "pvp" ? 1 : 2,
      first: true,
      last: sourceName === "pvp",
    });

    await synchronizeAuctions(store, async () => page("pvp"), async (number) => {
      if (number === failAt) throw new Error("Astalegale unavailable");
      return page("astalegale");
    });
    const result = await getAuctionResults(prisma, store.collectionId, {}, 1);
    assert.equal(result.kind, "results");
    assert.equal(result.sourceIncomplete, true);
    assert.deepEqual(result.items.map((item) => item.sourceId).sort(),
      failAt === 0 ? ["pvp"] : ["astalegale", "pvp"]);
    const state = await prisma.auctionCollectionState.findUniqueOrThrow({
      where: { id: store.collectionId },
      include: { latestRun: true },
    });
    assert.equal(state.latestRunState, "succeeded");
    assert.match(state.latestRun?.errorSummary ?? "", /Astalegale/);
  }
});

test("preserves the previous snapshot when the primary source fails", async () => {
  const store = createStore();
  const previous = await store.start();
  await store.publish(previous, 0, 0);
  await assert.rejects(
    synchronizeAuctions(store, async () => { throw new Error("PVP unavailable"); }),
    /PVP unavailable/,
  );
  const state = await prisma.auctionCollectionState.findUniqueOrThrow({
    where: { id: store.collectionId },
  });
  assert.equal(state.activeSnapshotId, previous.snapshotId);
  assert.equal(state.latestRunState, "failed");
});

test("does not suppress storage failures while processing Astalegale", async () => {
  const store = createStore();
  const addPage = store.addPage.bind(store);
  store.addPage = async (run, records, sourceCount) => {
    if (records.some((record) => record.sourceName === "astalegale")) {
      throw new Error("Database unavailable");
    }
    return addPage(run, records, sourceCount);
  };
  const emptyPage = {
    number: 0, sourceIds: [], records: [], totalPages: 0, totalElements: 0, first: true, last: true,
  };
  await assert.rejects(synchronizeAuctions(store, async () => emptyPage, async () => ({
    number: 0,
    sourceIds: ["a"],
    records: [{
      sourceId: "a", sourceName: "astalegale", sourceUrl: "https://example.test/a",
      propertyCategory: "IMMOBILE_RESIDENZIALE",
    }],
    totalPages: 1, totalElements: 1, first: true, last: true,
  })), /Database unavailable/);
  const state = await prisma.auctionCollectionState.findUniqueOrThrow({
    where: { id: store.collectionId },
  });
  assert.equal(state.activeSnapshotId, null);
  assert.equal(state.latestRunState, "failed");
});

test("merges explicit cross-source matches but keeps distinct lots at the same address", async () => {
  const store = createStore();
  const pvpPage = async () => ({
    number: 0,
    sourceIds: ["123"],
    records: [{
      sourceId: "123",
      sourceUrl: "https://pvp.giustizia.it/pvp/it/detail_annuncio.page?idAnnuncio=123",
      city: "Roma",
      address: "Via Roma 1",
      propertyCategory: "IMMOBILE_RESIDENZIALE",
    }],
    totalPages: 1,
    totalElements: 1,
    first: true,
    last: true,
  });
  const astalegalePage = async () => ({
    number: 0,
    sourceIds: ["A123", "A124"],
    records: [
      {
        sourceId: "A123",
        sourceName: "astalegale",
        identityKey: "pvp:123",
        sourceUrl: "https://www.astalegale.net/Aste/Detail/A123",
        city: "Roma",
        address: "Via Roma 1",
        propertyCategory: "Residenziale",
      },
      {
        sourceId: "A124",
        sourceName: "astalegale",
        identityKey: "astalegale:A124",
        sourceUrl: "https://www.astalegale.net/Aste/Detail/A124",
        city: "Roma",
        address: "Via Roma 1",
        propertyCategory: "Residenziale",
      },
    ],
    totalPages: 1,
    totalElements: 2,
    first: true,
    last: true,
  });

  await synchronizeAuctions(store, pvpPage, astalegalePage);
  const state = await prisma.auctionCollectionState.findUniqueOrThrow({
    where: { id: store.collectionId },
  });
  assert.ok(state.activeSnapshotId);
  const records = await prisma.auctionAnnouncement.findMany({
    where: { snapshotId: state.activeSnapshotId },
    include: { sources: { orderBy: { sourceName: "asc" } } },
    orderBy: { sourceId: "asc" },
  });

  assert.equal(records.length, 2);
  assert.deepEqual(records[0].sources.map((source) => source.sourceName), ["astalegale", "pvp"]);
  assert.deepEqual(records[1].sources.map((source) => source.sourceName), ["astalegale"]);
});
