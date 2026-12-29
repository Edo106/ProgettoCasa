import assert from "node:assert/strict";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { AuctionCard } from "../components/auction-card";
import { AuctionListView } from "../components/auction-list-view";

test("shows unavailable fields and links to the original announcement", () => {
  const html = renderToStaticMarkup(
    <AuctionCard auction={{
      id: "card-1",
      snapshotId: "snapshot-1",
      sourceId: "123",
      sourceUrl: "https://pvp.giustizia.it/pvp/it/detail_annuncio.page?idAnnuncio=123",
      description: null,
      city: null,
      province: null,
      address: null,
      startingPrice: null,
      auctionAt: null,
      status: null,
      propertyCategory: "IMMOBILE_RESIDENZIALE",
    }} />,
  );
  assert.match(html, /Descrizione non disponibile/);
  assert.match(html, /Prezzo non disponibile/);
  assert.match(html, /Data asta.*Non disponibile/);
  assert.match(html, />Immobile residenziale<\/span>/);
  assert.match(html, /idAnnuncio=123/);
  assert.match(html, /Visualizza dettaglio/);
  assert.doesNotMatch(html, /rounded-full bg-green-100/);
});

test("shows each original source link for a merged announcement", () => {
  const html = renderToStaticMarkup(
    <AuctionCard auction={{
      id: "card-2",
      snapshotId: "snapshot-1",
      sourceId: "123",
      sourceName: "pvp",
      sourceUrl: "https://pvp.giustizia.it/pvp/it/detail_annuncio.page?idAnnuncio=123",
      description: "Appartamento",
      city: "Roma",
      province: "RM",
      address: "Via Roma 1",
      startingPrice: null,
      auctionAt: null,
      status: "AGGIUDICATA",
      propertyCategory: "IMMOBILE_RESIDENZIALE",
      sources: [
        { sourceName: "pvp", sourceUrl: "https://pvp.giustizia.it/pvp/it/detail_annuncio.page?idAnnuncio=123" },
        { sourceName: "astalegale", sourceUrl: "https://www.astalegale.net/Aste/Detail/A123" },
      ],
    }} />,
  );
  assert.match(html, /idAnnuncio=123/);
  assert.match(html, /Aste\/Detail\/A123/);
  assert.match(html, /Visualizza dettaglio/);
  assert.match(html, /Vedi annuncio originale — Astalegale/);
  assert.match(html, /AGGIUDICATA/);
});

test("places the original announcement link in the first table column", () => {
  const html = renderToStaticMarkup(
    <AuctionListView
      items={[{
        id: "row-1", snapshotId: "snapshot-1", sourceId: "123", sourceName: "pvp",
        identityKey: "pvp:123", sourceUrl: "https://example.test/123",
        description: null, city: "Roma", province: "RM", address: null,
        startingPrice: null, auctionAt: null, status: null, propertyCategory: "IMMOBILE_COMMERCIALE",
      }]}
      buildSortUrl={() => "/aste"}
    />,
  );
  assert.match(html, /<tbody><tr[^>]*><td[^>]*><a href="https:\/\/example\.test\/123"[^>]*>Dettagli<\/a><\/td>/);
  assert.match(html, />Immobile commerciale<\/td>/);
  assert.doesNotMatch(html, />Esito<\/th>/);
});

test("shows the status column only for rows with a status", () => {
  const item = {
    id: "row-1", snapshotId: "snapshot-1", sourceId: "123", sourceName: "pvp",
    identityKey: "pvp:123", sourceUrl: "https://example.test/123",
    description: null, city: "Roma", province: "RM", address: null,
    startingPrice: null, auctionAt: null, status: null, propertyCategory: "IMMOBILE",
  };
  const html = renderToStaticMarkup(
    <AuctionListView
      items={[item, { ...item, id: "row-2", status: "AGGIUDICATA" }]}
      buildSortUrl={() => "/aste"}
    />,
  );
  assert.match(html, />Esito<\/th>/);
  assert.match(html, />AGGIUDICATA<\/td>/);
  assert.match(html, />IMMOBILE<\/td>/);
  assert.match(html, /<td class="px-4 py-3 text-sm text-zinc-700"><\/td>/);
});
