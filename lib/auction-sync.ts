import { AuctionSnapshotStore } from "./auction-snapshot-store";
import { fetchAuctionPage, type AuctionSourcePage } from "./pvp-auction-client";

/**
 * Publishes a snapshot after traversing both sources, excluding auctions already started
 * when each page is processed. Changing source results can make the snapshot incomplete.
 * Records without a date are retained. Astalegale fetch failures publish partial results;
 * primary source or storage failures leave the previous snapshot active.
 */
export async function synchronizeAuctions(
  store: AuctionSnapshotStore,
  getPage: (page: number) => Promise<AuctionSourcePage> = fetchAuctionPage,
  getAstalegalePage?: (page: number) => Promise<AuctionSourcePage>,
) {
  const run = await store.start();
  let published = false;
  try {
    let sourceCount = 0;
    let propertyCount = 0;

    const synchronizeSource = async (
      fetchPage: (page: number) => Promise<AuctionSourcePage>,
      optional = false,
    ) => {
      const seen = new Set<string>();
      let totalPages: number | undefined;
      let totalElements: number | undefined;
      let pageNumber = 0;
      let changed = false;

      do {
        let page: AuctionSourcePage;
        try {
          page = await fetchPage(pageNumber);
          if (page.number !== pageNumber) throw new Error("Unexpected auction source page");
        } catch (error) {
          if (!optional) throw error;
          console.error("Astalegale synchronization failed; publishing available results:", error);
          return false;
        }
        if (totalPages !== undefined &&
            (page.totalPages !== totalPages || page.totalElements !== totalElements)) {
          changed = true;
        }
        totalPages = page.totalPages;
        totalElements = page.totalElements;
        for (const id of page.sourceIds) {
          if (seen.has(id)) changed = true;
          seen.add(id);
        }
        sourceCount += page.sourceIds.length;
        const now = Date.now();
        const currentRecords = page.records.filter((record) => {
          if (record.auctionAt == null) return true;
          const auctionAt = new Date(record.auctionAt).getTime();
          if (Number.isNaN(auctionAt)) throw new Error("Invalid auction date");
          return auctionAt > now;
        });
        propertyCount += await store.addPage(run, currentRecords, page.sourceIds.length);
        pageNumber++;
      } while (pageNumber < (totalPages ?? 0));
      if (changed || seen.size !== totalElements) {
        console.warn("Auction source changed during synchronization; results may be incomplete");
      }
      return true;
    };

    await synchronizeSource(getPage);
    const astalegaleComplete = !getAstalegalePage || await synchronizeSource(getAstalegalePage, true);

    await store.publish(run, sourceCount, propertyCount, !astalegaleComplete);
    published = true;
    await store.cleanup();
  } catch (error) {
    if (!published) {
      try {
        await store.fail(run, "Auction synchronization failed; see server logs");
      } catch (failureError) {
        throw new AggregateError([error, failureError], "Auction synchronization and failure recording failed");
      }
    }
    throw error;
  }
}
