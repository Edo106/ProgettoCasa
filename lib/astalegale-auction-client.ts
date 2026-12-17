import type { AuctionRecord } from "./auction-snapshot-store";
import { romeDateTime } from "./auction-dates";
import type { AuctionSourcePage } from "./pvp-auction-client";

const ENDPOINT = "https://api.astalegale.net/Search";
const SITE = "https://www.astalegale.net";
const PAGE_SIZE = 12;

type JsonObject = Record<string, unknown>;

function object(value: unknown, label: string): JsonObject {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`Invalid Astalegale ${label}`);
  }
  return value as JsonObject;
}

function text(value: unknown, label: string): string | null {
  if (value === null || value === undefined || value === "" || value === "-") return null;
  if (typeof value !== "string") throw new Error(`Invalid Astalegale ${label}`);
  return value.trim() || null;
}

function sourceId(value: unknown): string {
  if (
    (typeof value === "number" && Number.isSafeInteger(value) && value > 0) ||
    (typeof value === "string" && /^[A-Za-z0-9_-]{1,120}$/.test(value))
  ) {
    return String(value);
  }
  throw new Error("Invalid Astalegale announcement identifier");
}

function integer(value: unknown, label: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
    throw new Error(`Invalid Astalegale ${label}`);
  }
  return value;
}

function auctionDate(value: unknown): Date | null {
  const raw = text(value, "auction date");
  if (!raw) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return romeDateTime(`${raw}T00:00`);
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(raw)) {
    const [day, month, year] = raw.split("/");
    return romeDateTime(`${year}-${month}-${day}T00:00`);
  }
  if (/[zZ]$|[+-]\d\d:\d\d$/.test(raw)) {
    const date = new Date(raw);
    if (Number.isNaN(date.getTime())) throw new Error("Invalid Astalegale auction date");
    return date;
  }
  return romeDateTime(raw);
}

function sourceIdentity(item: JsonObject, id: string): string {
  if (typeof item.source === "string" && item.source.toUpperCase() === "PVP") {
    const rawUrl = text(item.externalDetailUrl, "original announcement URL");
    if (rawUrl) {
      try {
        const url = new URL(rawUrl);
        const linkedId = url.searchParams.get("idAnnuncio");
        if (
          url.protocol === "https:" &&
          url.hostname === "pvp.giustizia.it" &&
          url.pathname === "/pvp/it/detail_annuncio.page" &&
          linkedId &&
          /^[1-9]\d*$/.test(linkedId)
        ) {
          return `pvp:${linkedId}`;
        }
      } catch {
        return `astalegale:${id}`;
      }
    }
  }
  return `astalegale:${id}`;
}

function normalize(value: unknown): { id: string; record: AuctionRecord | null } {
  const item = object(value, "announcement");
  const id = sourceId(item.id);
  if (item.isPro === true) return { id, record: null };

  const description = text(item.descrizione, "description");
  const address = text(item.titolo, "address");
  const price = item.prezzoNum;
  let startingPrice: string | null = null;
  if (price !== null && price !== undefined && price !== "" && price !== "-") {
    const raw = String(price);
    if (
      (typeof price !== "number" && typeof price !== "string") ||
      !/^\d{1,12}(?:\.\d{1,2})?$/.test(raw)
    ) {
      throw new Error("Invalid Astalegale auction price");
    }
    startingPrice = raw;
  }

  const friendlyId = text(item.friendlyId, "friendly identifier") ?? id;
  return {
    id,
    record: {
      sourceId: id,
      sourceName: "astalegale",
      identityKey: sourceIdentity(item, id),
      sourceUrl: `${SITE}/Aste/Detail/${encodeURIComponent(friendlyId)}`,
      description: description ?? address,
      city: text(item.comune, "city"),
      province: text(item.provincia, "province"),
      address,
      startingPrice,
      auctionAt: auctionDate(item.dataAsta),
      status: text(item.esito, "status"),
      propertyCategory: text(item.tipologia, "property category") ?? "IMMOBILE",
    },
  };
}

export async function fetchAstalegaleAuctionPage(
  page: number,
  fetcher: typeof fetch = fetch,
): Promise<AuctionSourcePage> {
  if (!Number.isSafeInteger(page) || page < 0) throw new Error("Invalid Astalegale page number");
  const url = new URL(ENDPOINT);
  let response: Response | undefined;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      response = await fetcher(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          Type: "Immobili",
          Page: page + 1,
          PageSize: PAGE_SIZE,
          SortBy: "DataAstaAsc",
        }),
        signal: AbortSignal.timeout(30_000),
      });
    } catch (error) {
      if (!(error instanceof TypeError || error instanceof DOMException)) throw error;
      if (attempt === 2) throw new Error("Astalegale connection failed", { cause: error });
      await new Promise((resolve) => setTimeout(resolve, 200 * 2 ** attempt));
      continue;
    }
    if (response.status === 429) throw new Error("Astalegale rate limit reached");
    if (response.status === 401 || response.status === 403) {
      throw new Error("Astalegale access denied");
    }
    if (response.status >= 500 && attempt < 2) {
      await new Promise((resolve) => setTimeout(resolve, 200 * 2 ** attempt));
      continue;
    }
    break;
  }
  if (!response?.ok) {
    throw new Error(`Astalegale returned HTTP ${response?.status ?? "unknown"}`);
  }

  const envelope = object(await response.json(), "response");
  const results = object(envelope.results, "results");
  const totalElements = integer(results.totalResults, "result count");
  if (!Array.isArray(results.currentPage)) throw new Error("Invalid Astalegale page results");
  const normalized = results.currentPage.map(normalize);
  const totalPages = Math.ceil(totalElements / PAGE_SIZE);
  if (
    normalized.length > PAGE_SIZE ||
    page >= Math.max(totalPages, 1) ||
    (page === 0 && totalElements > 0 && normalized.length === 0)
  ) {
    throw new Error("Inconsistent Astalegale page metadata");
  }
  return {
    records: normalized.flatMap((item) => item.record ? [item.record] : []),
    sourceIds: normalized.map((item) => item.id),
    number: page,
    totalPages,
    totalElements,
    first: page === 0,
    last: totalPages === 0 || page === totalPages - 1,
  };
}
