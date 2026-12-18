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
const auctionDay = new Intl.DateTimeFormat("it-IT", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  timeZone: "Europe/Rome",
});
const auctionTime = new Intl.DateTimeFormat("it-IT", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Rome",
});

export function AuctionCard({ auction }: { auction: AuctionCardRecord }) {
  const location = [auction.city, auction.province].filter(Boolean).join(", ");
  const sources = auction.sources?.length
    ? auction.sources
    : [{ sourceName: auction.sourceName ?? "pvp", sourceUrl: auction.sourceUrl }];
  const status = auction.status?.trim();
  const description = auction.description?.trim();
  return (
    <article className="flex flex-col gap-4 rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-lg font-bold leading-snug text-zinc-900">
          {location || "Località non disponibile"}
        </h2>
        {status && (
          <span className="shrink-0 rounded-full bg-green-100 px-3 py-1 text-sm font-medium text-green-800">
            {status}
          </span>
        )}
      </div>
      <div className="rounded-2xl bg-stone-100 p-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-zinc-600">Prezzo base d&apos;asta</p>
        <p className="mt-1 text-3xl font-bold text-teal-700">
          {auction.startingPrice === null
            ? "Prezzo non disponibile"
            : currency.format(auction.startingPrice.toNumber())}
        </p>
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
        <div>
          <dt className="text-zinc-500">Data asta</dt>
          <dd className="mt-1 text-base font-bold text-zinc-900">
            {auction.auctionAt ? auctionDay.format(auction.auctionAt) : "Non disponibile"}
          </dd>
        </div>
        <div>
          <dt className="text-zinc-500">Orario</dt>
          <dd className="mt-1 text-base font-bold text-zinc-900">
            {auction.auctionAt ? auctionTime.format(auction.auctionAt) : "Non disponibile"}
          </dd>
        </div>
        <div className="col-span-2">
          <dt className="text-zinc-500">Categoria</dt>
          <dd className="mt-1 text-base font-bold text-zinc-900">
            <span>{auction.propertyCategory ? formatAuctionCategory(auction.propertyCategory) : "Non disponibile"}</span>
          </dd>
        </div>
      </dl>
      <hr className="border-stone-200" />
      <details className="group text-sm text-zinc-600">
        <summary className="cursor-pointer list-none">
          <p className="line-clamp-2 group-open:hidden">{description || "Descrizione non disponibile"}</p>
          {description && (
            <span className="mt-2 flex items-center justify-between">
              <span>Descrizione completa disponibile</span>
              <span className="font-semibold text-teal-700 group-open:hidden">Leggi tutto</span>
              <span className="hidden font-semibold text-teal-700 group-open:inline">Chiudi</span>
            </span>
          )}
        </summary>
        {description && <p className="mt-2 max-h-48 overflow-y-auto">{description}</p>}
      </details>
      <div className="mt-auto flex flex-col gap-2">
        {sources.map((source) => (
          <a
            key={`${source.sourceName}:${source.sourceUrl}`}
            href={source.sourceUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-green-600 px-4 py-3 text-base font-medium text-white hover:bg-green-700"
          >
            {source.sourceName === "pvp"
              ? "Visualizza dettaglio"
              : `Vedi annuncio originale — ${source.sourceName === "astalegale" ? "Astalegale" : source.sourceName}`}
            <span aria-hidden="true">→</span>
          </a>
        ))}
      </div>
    </article>
  );
}
