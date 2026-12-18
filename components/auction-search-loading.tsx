export function AuctionSearchLoading() {
  return (
    <p role="status" className="flex items-center gap-2 text-sm text-zinc-600">
      <span aria-hidden="true" className="h-4 w-4 animate-spin rounded-full border-2 border-zinc-300 border-t-blue-600" />
      Ricerca aste in corso...
    </p>
  );
}
