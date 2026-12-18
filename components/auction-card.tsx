import type { AuctionAnnouncement } from "@prisma/client";
import { formatAuctionCategory } from "@/lib/auction-categories";

type AuctionSourceLink = { sourceName: string; sourceUrl: string };
type AuctionCardRecord = Omit<AuctionAnnouncement, "sourceName" | "identityKey"> & {
  sourceName?: string;
  identityKey?: string;
  sources?: AuctionSourceLink[];
};

const currency = new Intl.NumberFormat("it-IT", {
  style: "currency",
  currency: "EUR",
});
const auctionDate = new Intl.DateTimeFormat("it-IT", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Rome",
});

export function AuctionCard({ auction }: { auction: AuctionCardRecord }) {
  const location = [auction.city, auction.province].filter(Boolean).join(", ");
  const sources = auction.sources?.length
    ? auction.sources
    : [{ sourceName: auction.sourceName ?? "pvp", sourceUrl: auction.sourceUrl }];
  return (
    <article className="flex flex-col gap-3 rounded-2xl border border-stone-200 border-t-4 border-t-teal-600 bg-white p-5 shadow-sm">
      <h2 className="text-base font-bold text-zinc-900">
        {location || "Località non disponibile"}
      </h2>
      <p className="text-xl font-bold text-teal-800">
        {auction.startingPrice === null
          ? "Prezzo non disponibile"
          : currency.format(auction.startingPrice.toNumber())}
      </p>
      <p className="text-sm text-zinc-700">
        <span className="font-bold">Data asta:</span> {auction.auctionAt ? auctionDate.format(auction.auctionAt).replace(", ", " - ") : "Non disponibile"}
      </p>
      <p className="text-sm text-zinc-600 max-h-32 overflow-y-auto">
        {auction.description || "Descrizione non disponibile"}
      </p>
      <span className="inline-flex w-fit rounded-full bg-amber-100 px-3 py-1 text-sm font-medium text-amber-900">
        {auction.propertyCategory ? formatAuctionCategory(auction.propertyCategory) : "Non disponibile"}
      </span>
      {auction.status?.trim() && (
        <p className="text-sm text-zinc-700">Esito: {auction.status}</p>
      )}
      <div className="mt-auto flex flex-wrap gap-2">
        {sources.map((source) => (
          <a
            key={`${source.sourceName}:${source.sourceUrl}`}
            href={source.sourceUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex w-fit rounded-md bg-teal-800 px-3 py-2 text-sm font-medium text-white hover:bg-teal-900"
          >
            {source.sourceName === "pvp"
              ? "Dettaglio"
              : `Vedi annuncio originale — ${source.sourceName === "astalegale" ? "Astalegale" : source.sourceName}`}
          </a>
        ))}
      </div>
    </article>
  );
}
