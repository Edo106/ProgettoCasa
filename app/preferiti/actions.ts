"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function updateFavorite(formData: FormData) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) redirect("/accedi");

  const rawId = formData.get("listingId");
  const operation = formData.get("operation");
  if (typeof rawId !== "string" || !/^[1-9]\d*$/.test(rawId)) {
    throw new Error("Annuncio non valido.");
  }
  const listingId = Number(rawId);
  if (!Number.isSafeInteger(listingId) || listingId > 2147483647 || (operation !== "add" && operation !== "remove")) {
    throw new Error("Richiesta non valida.");
  }

  if (operation === "add") {
    await prisma.favorite.upsert({
      where: { userId_listingId: { userId: session.user.id, listingId } },
      create: { userId: session.user.id, listingId },
      update: {},
    });
  } else {
    await prisma.favorite.deleteMany({ where: { userId: session.user.id, listingId } });
  }

  revalidatePath("/preferiti");
  revalidatePath(`/annunci/${listingId}`);
}
