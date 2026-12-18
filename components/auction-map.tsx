"use client";

import { useEffect, useRef, useState } from "react";
import "leaflet/dist/leaflet.css";
import type { MapAuction } from "@/lib/auction-geocoding";

const currency = new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR" });
const auctionDate = new Intl.DateTimeFormat("it-IT", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Europe/Rome",
});

export function AuctionMap({ auctions }: { auctions: MapAuction[] }) {
  const container = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState<MapAuction | null>(null);
  const [mapError, setMapError] = useState(false);

  useEffect(() => {
    let disposed = false;
    let map: import("leaflet").Map | undefined;
    if (!auctions.length) return;
    import("leaflet").then((L) => {
      if (disposed || !container.current) return;
      map = L.map(container.current);
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      }).addTo(map);
      const icon = L.divIcon({
        className: "",
        html: '<span style="display:block;width:18px;height:18px;border:2px solid white;border-radius:50%;background:#1d4ed8;box-shadow:0 1px 4px #333"></span>',
        iconSize: [18, 18],
        iconAnchor: [9, 9],
      });
      const bounds = L.latLngBounds([]);
      auctions.forEach((auction) => {
        const point: [number, number] = [auction.latitude, auction.longitude];
        bounds.extend(point);
        L.marker(point, { icon, title: auction.description || "Annuncio asta", keyboard: true })
          .addTo(map!)
          .on("click", () => setSelected(auction));
      });
      map.fitBounds(bounds, { padding: [30, 30], maxZoom: 15 });
    }).catch(() => setMapError(true));
    return () => {
      disposed = true;
      map?.remove();
    };
  }, [auctions]);

  if (!auctions.length) return null;
  return (
    <section aria-label="Mappa degli annunci di aste immobiliari">
      {mapError && <p role="alert">Impossibile caricare la mappa. Riprova più tardi.</p>}
      <div ref={container} className="h-[28rem] w-full rounded-xl" aria-label="Mappa interattiva" />
      {selected && (
        <article className="mt-4 rounded-xl border border-zinc-200 bg-white p-4">
          <h2 className="font-semibold">{selected.description || "Descrizione non disponibile"}</h2>
          <p>{selected.location}</p>
          <p>{selected.price === null ? "Prezzo non disponibile" : currency.format(Number(selected.price))}</p>
          <p>Data asta: {selected.auctionAt ? auctionDate.format(new Date(selected.auctionAt)) : "Non disponibile"}</p>
          <a className="text-blue-700 underline" href={selected.sourceUrl} target="_blank" rel="noopener noreferrer">
            Vedi annuncio originale
          </a>
        </article>
      )}
    </section>
  );
}
