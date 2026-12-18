import type { AuctionAnnouncement } from "@prisma/client";
import Link from "next/link";
import { formatAuctionCategory } from "@/lib/auction-categories";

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

type SortColumn = "city" | "propertyCategory" | "startingPrice" | "auctionAt";
type SortDirection = "asc" | "desc";

interface AuctionListViewProps {
  items: AuctionAnnouncement[];
  currentSort?: SortColumn;
  currentDirection?: SortDirection;
  buildSortUrl: (column: SortColumn) => string;
}

export function AuctionListView({
  items,
  currentSort,
  currentDirection,
  buildSortUrl,
}: AuctionListViewProps) {
  const showStatus = items.some((auction) => auction.status?.trim());
  const getSortIcon = (column: SortColumn) => {
    if (currentSort !== column) {
      return (
        <svg className="inline h-4 w-4 ml-1 text-zinc-400" fill="currentColor" viewBox="0 0 20 20">
          <path d="M3 3a1 1 0 000 2h11a1 1 0 100-2H3zM3 7a1 1 0 000 2h5a1 1 0 000-2H3zM3 11a1 1 0 100 2h4a1 1 0 100-2H3zM15 8a1 1 0 10-2 0v2.586l-.293-.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l2-2a1 1 0 00-1.414-1.414L15 10.586V8z" />
        </svg>
      );
    }

    if (currentDirection === "asc") {
      return (
        <svg className="inline h-4 w-4 ml-1 text-teal-700" fill="currentColor" viewBox="0 0 20 20">
          <path d="M3 3a1 1 0 000 2h11a1 1 0 100-2H3zM3 7a1 1 0 000 2h5a1 1 0 000-2H3zM3 11a1 1 0 100 2h4a1 1 0 100-2H3zM15 8a1 1 0 10-2 0v2.586l-.293-.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l2-2a1 1 0 00-1.414-1.414L15 10.586V8z" />
        </svg>
      );
    }

    return (
      <svg className="inline h-4 w-4 ml-1 text-teal-700" fill="currentColor" viewBox="0 0 20 20">
        <path d="M3 3a1 1 0 000 2h11a1 1 0 100-2H3zM3 7a1 1 0 000 2h7a1 1 0 100-2H3zM3 11a1 1 0 100 2h4a1 1 0 100-2H3zM5 20a1 1 0 01-1-1v-2.586l-.293.293a1 1 0 01-1.414-1.414l2-2a1 1 0 011.414 0l2 2a1 1 0 01-1.414 1.414L5 16.414V19a1 1 0 01-1 1z" />
      </svg>
    );
  };

  const sortableHeader = (column: SortColumn, label: string) => (
    <th className="px-4 py-3 text-left text-sm font-semibold text-zinc-900">
      <Link href={buildSortUrl(column)} className="inline-flex items-center hover:text-teal-800">
        {label}
        {getSortIcon(column)}
      </Link>
    </th>
  );

  return (
    <div className="overflow-x-auto rounded-lg border border-stone-200 bg-white">
      <table className="w-full">
        <thead>
          <tr className="border-b border-teal-100 bg-teal-50">
            <th className="px-4 py-3 text-left text-sm font-semibold text-zinc-900"></th>
            {sortableHeader("city", "Località")}
            {sortableHeader("propertyCategory", "Tipologia")}
            {sortableHeader("startingPrice", "Prezzo")}
            {sortableHeader("auctionAt", "Data Asta")}
            {showStatus && <th className="px-4 py-3 text-left text-sm font-semibold text-zinc-900">Esito</th>}
          </tr>
        </thead>
        <tbody>
          {items.map((auction) => {
            const location = [auction.city, auction.province].filter(Boolean).join(", ");
            return (
              <tr key={auction.id} className="border-b border-stone-200 hover:bg-amber-50">
                <td className="px-4 py-3 text-sm">
                  <a
                    href={auction.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex rounded-md bg-teal-800 px-3 py-1 text-xs font-medium text-white hover:bg-teal-900"
                  >
                    Dettagli
                  </a>
                </td>
                <td className="px-4 py-3 text-sm text-zinc-900 font-medium">{location || "—"}</td>
                <td className="px-4 py-3 text-sm text-zinc-700">{auction.propertyCategory ? formatAuctionCategory(auction.propertyCategory) : "—"}</td>
                <td className="px-4 py-3 text-sm font-bold text-teal-800">
                  {auction.startingPrice === null
                    ? "—"
                    : currency.format(auction.startingPrice.toNumber())}
                </td>
                <td className="px-4 py-3 text-sm text-zinc-700">
                  {auction.auctionAt ? auctionDate.format(auction.auctionAt).replace(", ", " ") : "—"}
                </td>
                {showStatus && <td className="px-4 py-3 text-sm text-zinc-700">{auction.status?.trim() || null}</td>}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
