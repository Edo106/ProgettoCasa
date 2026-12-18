import assert from "node:assert/strict";
import { test } from "node:test";
import { fetchAstalegaleAuctionPage } from "../lib/astalegale-auction-client";

function response(currentPage: unknown[], totalResults = currentPage.length) {
  return new Response(
    JSON.stringify({ results: { currentPage, totalResults } }),
    { status: 200, headers: { "content-type": "application/json" } },
  );
}

const linkedListing = {
  id: "A123",
  friendlyId: "B2421367-Appartamento",
  source: "PVP",
  externalDetailUrl: "https://pvp.giustizia.it/pvp/it/detail_annuncio.page?idAnnuncio=123",
  descrizione: "Appartamento",
  titolo: "Via Roma 1",
  comune: "Roma",
  provincia: "RM",
  prezzoNum: 100000,
  dataAsta: "2027-07-01",
  tipologia: "Residenziale",
};

test("maps Astalegale results and links only explicit PVP matches", async () => {
  let requestBody: Record<string, unknown> | undefined;
  const page = await fetchAstalegaleAuctionPage(0, async (_input, init) => {
    requestBody = JSON.parse(String(init?.body));
    return response([linkedListing]);
  });

  assert.deepEqual(requestBody, {
    Type: "Immobili",
    Page: 1,
    PageSize: 12,
    SortBy: "DataAstaAsc",
  });
  assert.equal(page.sourceIds[0], "A123");
  assert.equal(page.records[0].identityKey, "pvp:123");
  assert.equal(page.records[0].sourceName, "astalegale");
  assert.equal(page.records[0].sourceUrl, "https://www.astalegale.net/Aste/Detail/B2421367-Appartamento");
  assert.equal(page.records[0].address, "Via Roma 1");
  assert.ok(page.records[0].auctionAt instanceof Date);
  assert.equal(page.records[0].auctionAt.toISOString(), "2027-06-30T22:00:00.000Z");
});

test("keeps unlinked listings separate and counts unavailable listings", async () => {
  const page = await fetchAstalegaleAuctionPage(0, async () =>
    response([
      {
        ...linkedListing,
        id: "A124",
        source: "PVP",
        externalDetailUrl: "https://pvp.giustizia.it.attacker.test/pvp/it/detail_annuncio.page?idAnnuncio=123",
      },
      { ...linkedListing, id: "A125", isPro: true },
    ]),
  );

  assert.equal(page.records[0].identityKey, "astalegale:A124");
  assert.deepEqual(page.sourceIds, ["A124", "A125"]);
  assert.equal(page.records.length, 1);
});

test("requests subsequent pages using the source pagination contract", async () => {
  let requestBody: Record<string, unknown> | undefined;
  const page = await fetchAstalegaleAuctionPage(1, async (_input, init) => {
    requestBody = JSON.parse(String(init?.body));
    return response([linkedListing], 13);
  });

  assert.equal(requestBody?.Page, 2);
  assert.equal(page.number, 1);
  assert.equal(page.totalPages, 2);
  assert.equal(page.last, true);
});

test("rejects malformed results and stops on rate limits", async () => {
  await assert.rejects(
    fetchAstalegaleAuctionPage(0, async () => response([{ ...linkedListing, prezzoNum: -1 }])),
    /price/i,
  );
  let calls = 0;
  await assert.rejects(
    fetchAstalegaleAuctionPage(0, async () => {
      calls++;
      return new Response(null, { status: 429 });
    }),
    /rate limit/i,
  );
  assert.equal(calls, 1);
});
