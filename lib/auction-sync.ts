import { AuctionSnapshotStore } from "./auction-snapshot-store";
import { fetchAuctionPage, type AuctionSourcePage } from "./pvp-auction-client";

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

    const synchronizeSource = async (fetchPage: (page: number) => Promise<AuctionSourcePage>) => {
      const seen = new Set<string>();
      let totalPages: number | undefined;
      let totalElements: number | undefined;
      let pageNumber = 0;

      do {
        const page = await fetchPage(pageNumber);
        if (page.number !== pageNumber) throw new Error("Unexpected auction source page");
        if (totalPages === undefined) {
          totalPages = page.totalPages;
          totalElements = page.totalElements;
        } else if (page.totalPages !== totalPages || page.totalElements !== totalElements) {
          throw new Error("Auction source totals changed during synchronization");
        }
        for (const id of page.sourceIds) {
          if (seen.has(id)) throw new Error("Duplicate auction source identifier");
          seen.add(id);
        }
        sourceCount += page.sourceIds.length;
        propertyCount += await store.addPage(run, page.records, page.sourceIds.length);
        pageNumber++;
      } while (pageNumber < (totalPages ?? 0));
      if (seen.size !== totalElements) throw new Error("Auction source traversal is incomplete");
    };

    await synchronizeSource(getPage);
    if (getAstalegalePage) await synchronizeSource(getAstalegalePage);

    await store.publish(run, sourceCount, propertyCount);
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
