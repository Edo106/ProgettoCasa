import Link from "next/link";
import { Suspense } from "react";
import { AuctionCard } from "@/components/auction-card";
import { AuctionListView } from "@/components/auction-list-view";
import { AuctionFiltersForm } from "@/components/auction-filters-form";
import { AuctionMap } from "@/components/auction-map";
import { AuctionSearchLoading } from "@/components/auction-search-loading";
import { geocodeAuctions } from "@/lib/auction-geocoding";
import { getAuctionResults, parseAuctionFilters } from "@/lib/auction-queries";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

type SearchParams = Record<string, string | string[] | undefined>;

const dateFormatter = new Intl.DateTimeFormat("it-IT", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Europe/Rome",
});

function resultsUrl(params: SearchParams, snapshotId: string, page: number, view: string) {
  const query = new URLSearchParams();
  for (const key of ["city", "propertyCategory", "minPrice", "maxPrice", "fromDate", "toDate", "sort", "direction"]) {
    const value = params[key];
    if (typeof value === "string" && value) query.set(key, value);
  }
  query.set("snapshot", snapshotId);
  query.set("page", String(page));
  query.set("view", view);
  return `/aste?${query.toString()}`;
}

function buildSortUrl(params: SearchParams, column: string) {
  const query = new URLSearchParams();
  const currentSort = typeof params.sort === "string" ? params.sort : "";
  const currentDirection = typeof params.direction === "string" ? params.direction : "asc";
  
  for (const key of ["city", "propertyCategory", "minPrice", "maxPrice", "fromDate", "toDate", "view", "snapshot", "page"]) {
    const value = params[key];
    if (typeof value === "string" && value) query.set(key, value);
  }
  
  if (currentSort === column) {
    query.set("direction", currentDirection === "asc" ? "desc" : "asc");
  } else {
    query.set("direction", "asc");
  }
  query.set("sort", column);
  
  return `/aste?${query.toString()}`;
}

export default async function AuctionsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const parsed = parseAuctionFilters(params);
  const rawPage = typeof params.page === "string" ? params.page : "";
  const page = /^[1-9]\d*$/.test(rawPage) && Number.isSafeInteger(Number(rawPage))
    ? Number(rawPage)
    : 1;
  const pageError = params.page && (!rawPage || page === 1 && rawPage !== "1")
    ? "La pagina richiesta non è valida."
    : null;
  const values = Object.fromEntries(
    ["city", "propertyCategory", "minPrice", "maxPrice", "fromDate", "toDate"].map((key) => [
      key,
      typeof params[key] === "string" ? params[key] : "",
    ]),
  );
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
      <section className="mb-6 rounded-xl border border-zinc-200 bg-white p-4">
        <h1 className="mb-2 text-2xl font-bold text-zinc-900">Aste immobiliari</h1>
        <p className="mb-4 text-sm text-zinc-600">
          Le informazioni sono indicative: il Portale delle Vendite Pubbliche è la fonte ufficiale per dettagli e partecipazione.
        </p>
        <details>
          <summary className="cursor-pointer rounded-md border border-zinc-300 px-3 py-2 text-sm font-medium text-zinc-700">
            Apri filtri
          </summary>
          <div className="mt-3">
            <AuctionFiltersForm values={values} view={params.view === "map" ? "map" : "list"} />
          </div>
        </details>
        {(parsed.error || pageError) && (
          <p role="alert" className="mt-3 text-sm text-red-700">{parsed.error || pageError}</p>
        )}
      </section>

      <Suspense fallback={<AuctionSearchLoading />}>
        <AuctionResults params={params} filters={parsed.filters} page={page} />
      </Suspense>
    </div>
  );
}

async function AuctionResults({
  params,
  filters,
  page,
}: {
  params: SearchParams;
  filters: ReturnType<typeof parseAuctionFilters>["filters"];
  page: number;
}) {
  const snapshot = typeof params.snapshot === "string" ? params.snapshot : undefined;
  const view = params.view === "map" ? "map" : params.view === "list" ? "list" : "grid";
  const sort = typeof params.sort === "string" ? params.sort : undefined;
  const direction = params.direction === "desc" ? "desc" : "asc";
  let result: Awaited<ReturnType<typeof getAuctionResults>> | null = null;
  try {
    result = await getAuctionResults(prisma, "pvp", filters, page, snapshot, sort, direction);
  } catch (error) {
    console.error("Errore nel caricamento delle aste:", error);
  }

  const mapKey = process.env.MAPTILER_API_KEY;
  const mapped = result?.kind === "results" && view === "map" && mapKey
    ? await geocodeAuctions(result.items, mapKey)
    : null;

  return (
    <>
      {result?.lastSuccessfulAt && (
        <p className="mb-3 text-sm text-zinc-600">
          Ultimo aggiornamento completo: {dateFormatter.format(result.lastSuccessfulAt)}
        </p>
      )}
      {(result?.stale || result?.updateFailed) && (
        <p role="status" className="mb-4 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          {result.updateFailed ? "L&apos;ultimo aggiornamento non è riuscito. " : ""}
          {result.stale ? "I dati potrebbero non essere aggiornati." : "Sono mostrati i dati dell'ultimo aggiornamento completo."}
        </p>
      )}
      {!result || result.kind === "unavailable" ? (
        <p className="rounded-xl border border-zinc-200 bg-white p-6 text-zinc-700">
          Gli annunci delle aste non sono al momento disponibili. Riprova più tardi.
        </p>
      ) : result.kind === "expired" ? (
        <p className="rounded-xl border border-zinc-200 bg-white p-6 text-zinc-700">
          Questa versione dei risultati è scaduta. <Link className="text-blue-700 underline" href="/aste">Carica i risultati aggiornati</Link>.
        </p>
      ) : result.kind === "empty" ? (
        <p className="rounded-xl border border-zinc-200 bg-white p-6 text-zinc-700">Non sono disponibili annunci di aste immobiliari.</p>
      ) : result.kind === "no-matches" ? (
        <p className="rounded-xl border border-zinc-200 bg-white p-6 text-zinc-700">
          Nessun annuncio corrisponde ai filtri. <Link className="text-blue-700 underline" href="/aste">Cancella i filtri</Link>.
        </p>
      ) : (
        <>
          <nav aria-label="Visualizzazione annunci" className="mb-4 flex gap-2 text-sm">
            <Link aria-current={view === "list" ? "page" : undefined} className="rounded-md border border-zinc-300 px-3 py-2 aria-[current=page]:bg-blue-600 aria-[current=page]:text-white" href={resultsUrl(params, result.snapshotId!, result.page, "list")}>Tabella</Link>
            <Link aria-current={view === "grid" ? "page" : undefined} className="rounded-md border border-zinc-300 px-3 py-2 aria-[current=page]:bg-blue-600 aria-[current=page]:text-white" href={resultsUrl(params, result.snapshotId!, result.page, "grid")}>Schede</Link>
            <Link aria-current={view === "map" ? "page" : undefined} className="rounded-md border border-zinc-300 px-3 py-2 aria-[current=page]:bg-blue-600 aria-[current=page]:text-white" href={resultsUrl(params, result.snapshotId!, result.page, "map")}>Mappa</Link>
          </nav>
          {view === "list" ? (
            <AuctionListView
              items={result.items}
              currentSort={sort as "city" | "propertyCategory" | "startingPrice" | "auctionAt" | undefined}
              currentDirection={direction}
              buildSortUrl={(column) => buildSortUrl(params, column)}
            />
          ) : view === "grid" ? (
            <section aria-label="Annunci di aste immobiliari" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {result.items.map((auction) => <AuctionCard key={auction.id} auction={auction} />)}
            </section>
          ) : !mapKey ? (
            <p role="status">La mappa non è al momento disponibile.</p>
          ) : (
            <>
              <p className="mb-3 text-sm text-zinc-600">La mappa mostra gli annunci localizzabili di questa pagina. Le posizioni sono indicative.</p>
              {!!mapped?.unavailable && <p role="status" className="mb-3 text-sm text-zinc-600">Annunci senza posizione individuabile: {mapped.unavailable}.</p>}
              {!!mapped?.failed && <p role="status" className="mb-3 text-sm text-red-700">Impossibile individuare alcuni indirizzi ({mapped.failed}). Riprova più tardi.</p>}
              {mapped && !mapped.items.length && !mapped.failed && <p>Nessun annuncio di questa pagina può essere mostrato sulla mappa.</p>}
              {mapped && <AuctionMap auctions={mapped.items} />}
            </>
          )}
          {result.totalPages > 1 && result.snapshotId && (
            <nav aria-label="Pagine degli annunci" className="mt-6 flex items-center justify-between gap-3 text-sm">
              {result.page > 1
                ? <Link className="rounded-md border border-zinc-300 px-3 py-2" href={resultsUrl(params, result.snapshotId, result.page - 1, view)}>Precedente</Link>
                : <span />}
              <span>Pagina {result.page} di {result.totalPages}</span>
              {result.page < result.totalPages
                ? <Link className="rounded-md border border-zinc-300 px-3 py-2" href={resultsUrl(params, result.snapshotId, result.page + 1, view)}>Successiva</Link>
                : <span />}
            </nav>
          )}
        </>
      )}
    </>
  );
}
