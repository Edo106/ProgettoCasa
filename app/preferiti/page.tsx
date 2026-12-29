import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { FavoriteButton } from "@/components/favorite-button";
import { ListingCard } from "@/components/listing-card";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export default async function FavoritesPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) redirect("/accedi");

  const favorites = await prisma.favorite.findMany({
    where: { userId: session.user.id },
    include: { listing: true },
    orderBy: { createdAt: "desc" },
  });

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
      <h1 className="mb-6 text-2xl font-bold text-zinc-900">I tuoi preferiti</h1>
      {favorites.length === 0 ? (
        <p className="rounded-xl border border-zinc-200 bg-white p-6 text-zinc-600">
          Non hai ancora salvato annunci. <Link href="/annunci" className="text-blue-700 underline">Esplora gli annunci</Link>.
        </p>
      ) : (
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {favorites.map(({ listing }) => (
            <div key={listing.id} className="space-y-2">
              <ListingCard {...listing} />
              <FavoriteButton listingId={listing.id} signedIn isFavorite />
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
