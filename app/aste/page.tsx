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
  for (const key of ["location", "city", "propertyCategory", "minPrice", "maxPrice", "fromDate", "toDate", "sort", "direction"]) {
    const value = params[key];
    if (typeof value === "string" && value) query.set(key, value);
  }
  query.set("snapshot", snapshotId);
  query.set("page", String(page));
  query.set("view", view);
  return `/aste?${query.toString()}`;
}

function buildViewToggleUrl(params: SearchParams, view: "list" | "grid") {
  const query = new URLSearchParams();
  for (const key of ["location", "city", "propertyCategory", "minPrice", "maxPrice", "fromDate", "toDate", "sort", "direction", "snapshot", "page"]) {
    const value = params[key];
    if (typeof value === "string" && value) query.set(key, value);
  }
  query.set("view", view);
  return `/aste?${query.toString()}`;
}

function buildSortUrl(params: SearchParams, column: string) {
  const query = new URLSearchParams();
  const currentSort = typeof params.sort === "string" ? params.sort : "";
  const currentDirection = typeof params.direction === "string" ? params.direction : "asc";
  
  for (const key of ["location", "city", "propertyCategory", "minPrice", "maxPrice", "fromDate", "toDate", "view", "snapshot", "page"]) {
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
    ["location", "city", "propertyCategory", "minPrice", "maxPrice", "fromDate", "toDate"].map((key) => [
      key,
      typeof params[key] === "string" ? params[key] : "",
    ]),
  );
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
      <section className="mb-4 overflow-hidden rounded-2xl bg-gradient-to-br from-teal-800 via-teal-700 to-teal-900 text-white shadow-lg">
        <div className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div>
            <h1 className="text-2xl font-bold">Aste Immobiliari</h1>
            <p className="mt-1 text-sm text-teal-50">
              Scopri le migliori opportunità in tutta Italia
            </p>
            <p className="mt-1 max-w-xl text-xs text-teal-100/80">
              Le informazioni sono indicative: il Portale delle Vendite Pubbliche è la fonte ufficiale per dettagli e partecipazione.
            </p>
          </div>
          <form action="/aste" method="get" className="flex items-center gap-2 rounded-full bg-white p-1.5 text-zinc-900 shadow-lg sm:w-1/2 sm:max-w-lg">
            {["city", "propertyCategory", "minPrice", "maxPrice", "fromDate", "toDate"].map((key) =>
              values[key] ? <input key={key} type="hidden" name={key} value={values[key]} /> : null,
            )}
            {params.view === "map" || params.view === "list" ? <input type="hidden" name="view" value={params.view} /> : null}
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-zinc-100 text-zinc-800" aria-hidden="true">
              <svg className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" strokeLinecap="round" /></svg>
            </span>
            <input
              type="search"
              name="location"
              key={values.location}
              defaultValue={values.location}
              placeholder="Provincia, città o indirizzo"
              aria-label="Cerca per provincia, città o indirizzo"
              className="min-w-0 flex-1 bg-transparent px-1 text-base placeholder:text-zinc-500 focus:outline-none"
            />
            <button type="submit" className="rounded-full bg-teal-800 px-3 py-1.5 text-sm font-medium text-white hover:bg-teal-900">
              Cerca
            </button>
          </form>
        </div>
        <div className="bg-zinc-50 px-4 py-3 text-zinc-900 sm:px-6">
          <div className="flex min-w-0 gap-2 overflow-x-auto pb-1">
            {[
              { label: "Tutti", value: "" },
              { label: "Commerciali", value: "IMMOBILE_COMMERCIALE" },
              { label: "Residenziali", value: "IMMOBILE_RESIDENZIALE" },
              { label: "Industriali", value: "IMMOBILE_INDUSTRIALE" },
            ].map((chip) => {
              const active = (values.propertyCategory || "") === chip.value;
              const query = new URLSearchParams();
              for (const key of ["location", "city", "minPrice", "maxPrice", "fromDate", "toDate"]) {
                if (values[key]) query.set(key, values[key]);
              }
              if (chip.value) query.set("propertyCategory", chip.value);
              const qs = query.toString();
              return (
                <Link
                  key={chip.label}
                  href={qs ? `/aste?${qs}` : "/aste"}
                  className={`shrink-0 rounded-full px-3 py-1.5 text-sm font-semibold shadow-sm ${
                    active ? "bg-teal-800 text-white" : "bg-white text-zinc-700 hover:bg-zinc-100"
                  }`}
                >
                  {chip.label}
                </Link>
              );
            })}
          </div>
          <details className="mt-1 w-full">
            <summary className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-teal-200 bg-white px-3 py-1.5 text-sm font-medium text-teal-900 hover:bg-teal-50">
              Filtri avanzati
            </summary>
            <div className="mt-2 rounded-xl border border-zinc-200 bg-white p-3 sm:p-4">
              <AuctionFiltersForm values={values} view={params.view === "map" ? "map" : "list"} />
            </div>
          </details>
          {(parsed.error || pageError) && (
            <p role="alert" className="mt-2 text-sm text-red-700">{parsed.error || pageError}</p>
          )}
        </div>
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
      {!result || result.kind === "unavailable" ? (
        <p className="rounded-xl border border-zinc-200 bg-white p-6 text-zinc-700">
          Gli annunci delle aste non sono al momento disponibili. Riprova più tardi.
        </p>
      ) : result.kind === "expired" ? (
        <p className="rounded-xl border border-zinc-200 bg-white p-6 text-zinc-700">
          Questa versione dei risultati è scaduta. <Link className="text-teal-800 underline" href="/aste">Carica i risultati aggiornati</Link>.
        </p>
      ) : result.kind === "empty" ? (
        <p className="rounded-xl border border-zinc-200 bg-white p-6 text-zinc-700">Non sono disponibili annunci di aste immobiliari.</p>
      ) : result.kind === "no-matches" ? (
        <p className="rounded-xl border border-zinc-200 bg-white p-6 text-zinc-700">
          Nessun annuncio corrisponde ai filtri. <Link className="text-teal-800 underline" href="/aste">Cancella i filtri</Link>.
        </p>
      ) : (
        <>
          <div className="mb-4 ml-auto flex w-fit items-center gap-2 rounded-lg border border-stone-300 bg-white p-1">
            <Link
              href={buildViewToggleUrl(params, "list")}
              className={`inline-flex items-center justify-center rounded px-3 py-2 ${
                view === "list"
                  ? "bg-teal-800 text-white"
                  : "text-stone-700 hover:bg-stone-100"
              }`}
              aria-label="Visualizza in righe"
            >
              <svg className="h-5 w-5" fill="currentColor" viewBox="0 0 20 20">
                <path fillRule="evenodd" d="M3 4a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1zm0 4a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1zm0 4a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1zm0 4a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1z" clipRule="evenodd" />
              </svg>
            </Link>
            <Link
              href={buildViewToggleUrl(params, "grid")}
              className={`inline-flex items-center justify-center rounded px-3 py-2 ${
                view === "grid"
                  ? "bg-teal-800 text-white"
                  : "text-stone-700 hover:bg-stone-100"
              }`}
              aria-label="Visualizza in griglia"
            >
              <svg className="h-5 w-5" fill="currentColor" viewBox="0 0 20 20">
                <path d="M3 4a1 1 0 011-1h3a1 1 0 011 1v3a1 1 0 01-1 1H4a1 1 0 01-1-1V4zm0 8a1 1 0 011-1h3a1 1 0 011 1v3a1 1 0 01-1 1H4a1 1 0 01-1-1v-3zm8-8a1 1 0 011-1h3a1 1 0 011 1v3a1 1 0 01-1 1h-3a1 1 0 01-1-1V4zm0 8a1 1 0 011-1h3a1 1 0 011 1v3a1 1 0 01-1 1h-3a1 1 0 01-1-1v-3z" />
              </svg>
            </Link>
          </div>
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
      {(result?.lastSuccessfulAt || result?.stale || result?.updateFailed || result?.sourceIncomplete) && (
        <div className="mt-6">
          {result?.lastSuccessfulAt && (
            <p className="mb-3 text-sm text-zinc-600">
              Ultimo aggiornamento completato: {dateFormatter.format(result.lastSuccessfulAt)}
            </p>
          )}
          {(result?.stale || result?.updateFailed) && (
            <p role="status" className="mb-4 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
              {result.updateFailed ? "L&apos;ultimo aggiornamento non è riuscito. " : ""}
              {result.stale ? "I dati potrebbero non essere aggiornati." : "Sono mostrati i dati dell'ultimo aggiornamento riuscito."}
            </p>
          )}
          {result?.sourceIncomplete && (
            <p role="status" className="mb-4 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
              Alcune fonti non sono disponibili o non sono state aggiornate completamente.
            </p>
          )}
        </div>
      )}
    </>
  );
}
