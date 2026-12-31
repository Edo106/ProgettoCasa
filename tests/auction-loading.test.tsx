import assert from "node:assert/strict";
import { PassThrough } from "node:stream";
import { test, mock } from "node:test";
import { renderToPipeableStream, renderToStaticMarkup } from "react-dom/server";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import AuctionsPage from "../app/aste/page";
import { AuctionFiltersForm } from "../components/auction-filters-form";
import { prisma } from "../lib/prisma";
import { getAuctionResults, parseAuctionFilters } from "../lib/auction-queries";

test("location search queries city, province and address without changing the city filter", async () => {
  const collection = prisma.auctionCollectionState.findUnique;
  const snapshot = prisma.auctionSnapshot.findFirst;
  const count = prisma.auctionAnnouncement.count;
  const items = prisma.auctionAnnouncement.findMany;
  prisma.auctionCollectionState.findUnique = (async () => ({ activeSnapshotId: "snapshot" })) as unknown as typeof collection;
  prisma.auctionSnapshot.findFirst = (async () => ({
    id: "snapshot", retiredAt: null, completedAt: new Date(), propertyRecordCount: 1,
  })) as typeof snapshot;
  prisma.auctionAnnouncement.count = (async () => 1) as typeof count;
  prisma.auctionAnnouncement.findMany = (async (args: { where?: { OR?: unknown; city?: unknown } }) => {
    assert.deepEqual(args.where?.OR, [
      { city: { contains: "appia", mode: "insensitive" } },
      { province: { contains: "appia", mode: "insensitive" } },
      { address: { contains: "appia", mode: "insensitive" } },
    ]);
    assert.deepEqual(args.where?.city, { contains: "Roma", mode: "insensitive" });
    return [];
  }) as unknown as typeof items;
  try {
    await getAuctionResults(prisma, "pvp", parseAuctionFilters({ location: " appia ", city: "Roma" }).filters, 1);
  } finally {
    prisma.auctionCollectionState.findUnique = collection;
    prisma.auctionSnapshot.findFirst = snapshot;
    prisma.auctionAnnouncement.count = count;
    prisma.auctionAnnouncement.findMany = items;
  }
});

test("shows readable property categories while retaining the selected filter value", () => {
  const html = renderToStaticMarkup(
    <AppRouterContext.Provider value={{} as never}>
      <AuctionFiltersForm values={{ propertyCategory: "IMMOBILE_COMMERCIALE" }} view="list" />
    </AppRouterContext.Provider>,
  );
  assert.match(html, /value="IMMOBILE_RESIDENZIALE">Immobile residenziale<\/option>/);
  assert.match(html, /value="IMMOBILE_COMMERCIALE" selected="">Immobile commerciale<\/option>/);
  assert.match(html, /value="IMMOBILE_INDUSTRIALE">Immobile industriale<\/option>/);
  assert.match(html, /value="IMPIANTO_SPORTIVO">Impianto sportivo<\/option>/);
  assert.match(html, /value="ALTRA_CATEGORIA">Altra categoria<\/option>/);
});

test("streams a loading indicator until filtered results, empty results or errors are ready", async () => {
  for (const outcome of ["results", "empty", "error", "partial"] as const) {
    let finish!: () => void;
    const pending = new Promise<void>((resolve) => { finish = resolve; });
    const collection = prisma.auctionCollectionState.findUnique;
    const snapshot = prisma.auctionSnapshot.findFirst;
    const count = prisma.auctionAnnouncement.count;
    const items = prisma.auctionAnnouncement.findMany;
    prisma.auctionCollectionState.findUnique = (async () => {
      await pending;
      if (outcome === "error") throw new Error("Database unavailable");
      return { activeSnapshotId: "snapshot", latestRunState: "complete", leaseExpiresAt: null };
    }) as unknown as typeof collection;
    prisma.auctionSnapshot.findFirst = (async () => ({
      id: "snapshot", retiredAt: null, completedAt: new Date(), propertyRecordCount: 1,
      run: outcome === "partial" ? { errorSummary: "Astalegale incomplete" } : null,
    })) as unknown as typeof snapshot;
    prisma.auctionAnnouncement.count = (async () => outcome === "empty" ? 0 : outcome === "partial" ? 25 : 1) as typeof count;
    prisma.auctionAnnouncement.findMany = (async () => []) as unknown as typeof items;
    const log = mock.method(console, "error", () => {});

    try {
      const page = await AuctionsPage({ searchParams: Promise.resolve({
        city: "Roma", minPrice: "100", maxPrice: "500", fromDate: "2026-01-01", toDate: "2026-12-31",
      }) });
      let html = "";
      const stream = new PassThrough();
      stream.on("data", (chunk) => { html += chunk.toString(); });
      const completed = new Promise<void>((resolve, reject) => {
        stream.on("end", resolve);
        stream.on("error", reject);
      });

      const shell = new Promise<void>((resolve, reject) => {
        const renderer = renderToPipeableStream(
          <AppRouterContext.Provider value={{} as never}>{page}</AppRouterContext.Provider>,
          {
            onShellReady() { renderer.pipe(stream); resolve(); },
            onShellError: reject,
          },
        );
      });
      await shell;
      await new Promise((resolve) => setImmediate(resolve));
      const filters = html.match(/<details>(.*?)<\/details>/)?.[1];
      assert.ok(filters, "filters should be in a closed details element");
      assert.match(filters, /<summary[^>]*>Apri filtri<\/summary>/);
      for (const [name, value] of Object.entries({
        city: "Roma", minPrice: "100", maxPrice: "500", fromDate: "2026-01-01", toDate: "2026-12-31",
      })) {
        assert.match(filters, new RegExp(`name="${name}"[^>]*value="${value}"`));
      }
      assert.match(filters, /Applica filtri/);
      assert.match(filters, /Cancella filtri/);
      assert.match(html, /Ricerca aste in corso/);
      assert.doesNotMatch(html, /Nessun annuncio corrisponde|non sono al momento disponibili/);

      finish();
      await completed;
      assert.match(html, /\$RC\(/);
      if (outcome === "empty") assert.match(html, /Nessun annuncio corrisponde ai filtri/);
      if (outcome === "error") assert.match(html, /Gli annunci delle aste non sono al momento disponibili/);
      if (outcome === "results") assert.match(html, /Annunci di aste immobiliari/);
      if (outcome === "partial") {
        const resultsPosition = html.indexOf("Annunci di aste immobiliari");
        const paginationPosition = html.indexOf("Pagine degli annunci");
        const updatePosition = html.indexOf("Ultimo aggiornamento completato");
        const warningPosition = html.indexOf("Alcune fonti non sono disponibili");
        assert.ok(resultsPosition >= 0 && paginationPosition > resultsPosition &&
          updatePosition > paginationPosition && warningPosition > updatePosition);
      }
    } finally {
      prisma.auctionCollectionState.findUnique = collection;
      prisma.auctionSnapshot.findFirst = snapshot;
      prisma.auctionAnnouncement.count = count;
      prisma.auctionAnnouncement.findMany = items;
      log.mock.restore();
    }
  }
});

test("map uses filtered page results and preserves filters and snapshot in navigation", async () => {
  const collection = prisma.auctionCollectionState.findUnique;
  const snapshot = prisma.auctionSnapshot.findFirst;
  const count = prisma.auctionAnnouncement.count;
  const items = prisma.auctionAnnouncement.findMany;
  const originalFetch = globalThis.fetch;
  const originalKey = process.env.MAPTILER_API_KEY;
  process.env.MAPTILER_API_KEY = "test-key";
  prisma.auctionCollectionState.findUnique = (async () => ({ activeSnapshotId: "snapshot" })) as unknown as typeof collection;
  prisma.auctionSnapshot.findFirst = (async () => ({
    id: "snapshot", retiredAt: null, completedAt: new Date(), propertyRecordCount: 25,
  })) as typeof snapshot;
  prisma.auctionAnnouncement.count = (async () => 25) as typeof count;
  prisma.auctionAnnouncement.findMany = (async (args: { skip?: number; where?: { city?: unknown; OR?: unknown } }) => {
    assert.equal(args?.skip, 24);
    assert.deepEqual(args?.where?.city, { contains: "Roma", mode: "insensitive" });
    assert.deepEqual(args?.where?.OR, [
      { city: { contains: "Appia", mode: "insensitive" } },
      { province: { contains: "Appia", mode: "insensitive" } },
      { address: { contains: "Appia", mode: "insensitive" } },
    ]);
    return [{
      id: "1", description: "Casa", address: "Via Roma 1", city: "Roma", province: "RM",
      startingPrice: null, auctionAt: new Date("2099-01-01T10:00:00Z"),
      sourceUrl: "https://example.test/1",
    }];
  }) as unknown as typeof items;
  globalThis.fetch = async () => Response.json({ features: [{ center: [12.5, 41.9] }] });

  try {
    const page = await AuctionsPage({ searchParams: Promise.resolve({
      location: "Appia", city: "Roma", snapshot: "snapshot", page: "2", view: "map",
    }) });
    let html = "";
    const stream = new PassThrough();
    stream.on("data", (chunk) => { html += chunk.toString(); });
    await new Promise<void>((resolve, reject) => {
      stream.on("end", resolve);
      stream.on("error", reject);
      const renderer = renderToPipeableStream(
        <AppRouterContext.Provider value={{} as never}>{page}</AppRouterContext.Provider>,
        { onAllReady() { renderer.pipe(stream); }, onError: reject },
      );
    });
    assert.match(html, /Mappa degli annunci di aste immobiliari/);
    assert.match(html, /name="location"[^>]*value="Appia"/);
    assert.match(html, /Cerca per provincia, città o indirizzo/);
    assert.match(html, /name="view" value="map"/);
    assert.match(html, /location=Appia&amp;city=Roma&amp;snapshot=snapshot&amp;page=1&amp;view=map/);
    assert.match(html, /location=Appia&amp;city=Roma&amp;snapshot=snapshot&amp;page=2/);
    assert.match(html, /location=Appia&amp;city=Roma&amp;propertyCategory=IMMOBILE_COMMERCIALE/);
    assert.doesNotMatch(html, /test-key/);
  } finally {
    prisma.auctionCollectionState.findUnique = collection;
    prisma.auctionSnapshot.findFirst = snapshot;
    prisma.auctionAnnouncement.count = count;
    prisma.auctionAnnouncement.findMany = items;
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.MAPTILER_API_KEY;
    else process.env.MAPTILER_API_KEY = originalKey;
  }
});
