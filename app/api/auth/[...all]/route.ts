import { toNextJsHandler } from "better-auth/next-js";
import { auth } from "@/lib/auth";
import { verifyEmailSetup } from "@/lib/email";

const handler = toNextJsHandler(auth);

export const GET = handler.GET;

export async function POST(request: Request) {
  const path = new URL(request.url).pathname.replace(/\/+$/, "");
  const requiresEmail = [
    "/api/auth/sign-up/email",
    "/api/auth/request-password-reset",
    "/api/auth/send-verification-email",
  ].includes(path);

  if (requiresEmail) {
    try {
      await verifyEmailSetup();
    } catch (error) {
      console.error("Autenticazione non disponibile: configurazione email non valida.", error);
      return Response.json({ error: "Servizio email non configurato." }, { status: 503 });
    }
  }

  return handler.POST(request);
}
