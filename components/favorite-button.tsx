import Link from "next/link";
import { updateFavorite } from "@/app/preferiti/actions";

export function FavoriteButton({
  listingId,
  signedIn,
  isFavorite,
}: {
  listingId: number;
  signedIn: boolean;
  isFavorite: boolean;
}) {
  if (!signedIn) {
    return <Link href="/accedi" className="inline-flex text-sm font-medium text-blue-700 hover:underline">Accedi per salvare nei preferiti</Link>;
  }

  return (
    <form action={updateFavorite}>
      <input type="hidden" name="listingId" value={listingId} />
      <input type="hidden" name="operation" value={isFavorite ? "remove" : "add"} />
      <button type="submit" className="rounded-md border border-blue-700 px-3 py-2 text-sm font-medium text-blue-700 hover:bg-blue-50">
        {isFavorite ? "Rimuovi dai preferiti" : "Aggiungi ai preferiti"}
      </button>
    </form>
  );
}
