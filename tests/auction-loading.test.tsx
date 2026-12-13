import assert from "node:assert/strict";
import { PassThrough } from "node:stream";
import { test, mock } from "node:test";
import { renderToPipeableStream } from "react-dom/server";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import AuctionsPage from "../app/aste/page";
import { prisma } from "../lib/prisma";

test("streams a loading indicator until filtered results, empty results or errors are ready", async () => {
  for (const outcome of ["results", "empty", "error"] as const) {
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
    })) as typeof snapshot;
    prisma.auctionAnnouncement.count = (async () => outcome === "empty" ? 0 : 1) as typeof count;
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
    } finally {
      prisma.auctionCollectionState.findUnique = collection;
      prisma.auctionSnapshot.findFirst = snapshot;
      prisma.auctionAnnouncement.count = count;
      prisma.auctionAnnouncement.findMany = items;
      log.mock.restore();
    }
  }
});
