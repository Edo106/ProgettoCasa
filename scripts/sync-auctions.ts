import { prisma } from "../lib/prisma";
import { fetchAstalegaleAuctionPage } from "../lib/astalegale-auction-client";
import { AuctionSnapshotStore } from "../lib/auction-snapshot-store";
import { synchronizeAuctions } from "../lib/auction-sync";
import { fetchAuctionPage } from "../lib/pvp-auction-client";

async function main() {
  try {
    await synchronizeAuctions(
      new AuctionSnapshotStore(prisma),
      fetchAuctionPage,
      fetchAstalegaleAuctionPage,
    );
    console.log("Auction synchronization completed.");
  } catch (error) {
    console.error("Auction synchronization failed:", error);
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

void main();
