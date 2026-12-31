"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition, type FormEvent } from "react";
import { auctionPropertyCategories } from "@/lib/auction-categories";
import { AuctionSearchLoading } from "./auction-search-loading";

type Props = {
  values: Record<string, string>;
  view: "list" | "map";
};

const fields = [
  { name: "city", label: "Città", type: "text" },
  { name: "propertyCategory", label: "Tipologia", type: "select", options: auctionPropertyCategories },
  { name: "minPrice", label: "Prezzo minimo (€)", type: "number" },
  { name: "maxPrice", label: "Prezzo massimo (€)", type: "number" },
  { name: "fromDate", label: "Data asta da", type: "date" },
  { name: "toDate", label: "Data asta a", type: "date" },
];

export function AuctionFiltersForm({ values, view }: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const query = new URLSearchParams();
    new FormData(event.currentTarget).forEach((value, key) => {
      if (typeof value === "string") query.append(key, value);
    });
    startTransition(() => {
      router.push(`/aste?${query.toString()}`);
    });
  }

  return (
    <form key={JSON.stringify(values)} action="/aste" method="get" onSubmit={handleSubmit}>
      {view === "map" && <input type="hidden" name="view" value="map" />}
      {values.location && <input type="hidden" name="location" value={values.location} />}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {fields.map((field) => (
          <label key={field.name} className="flex min-w-0 flex-col gap-1 text-sm font-medium text-zinc-700">
            {field.label}
            {field.type === "select" ? (
              <select
                name={field.name}
                defaultValue={values[field.name] ?? ""}
                className="min-w-0 rounded-lg border border-zinc-300 bg-white px-3 py-2 font-normal"
              >
                <option value="">Seleziona...</option>
                {(field.options || []).map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            ) : (
              <input
                type={field.type}
                name={field.name}
                defaultValue={values[field.name] ?? ""}
                min={field.type === "number" ? "0" : undefined}
                step={field.type === "number" && (field.name === "minPrice" || field.name === "maxPrice") ? "1000" : field.type === "number" ? "0.01" : undefined}
                className="min-w-0 rounded-lg border border-zinc-300 bg-white px-3 py-2 font-normal"
              />
            )}
          </label>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="submit" disabled={isPending} className="rounded-md bg-orange-800 px-4 py-2 text-sm font-medium text-white hover:bg-orange-900 disabled:opacity-50">
          Applica filtri
        </button>
        <Link href="/aste" className="rounded-md border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-100">
          Cancella filtri
        </Link>
      </div>
      {isPending && <div className="mt-3"><AuctionSearchLoading /></div>}
    </form>
  );
}
