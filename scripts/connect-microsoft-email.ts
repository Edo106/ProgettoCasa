import "dotenv/config";
import { emailConfigurationError, saveMicrosoftRefreshToken, SCOPES, TOKEN_URL } from "../lib/email";
import { prisma } from "../lib/prisma";

async function main() {
  if (process.env.AUTH_EMAIL_PROVIDER && process.env.AUTH_EMAIL_PROVIDER !== "microsoft") {
    throw new Error("Imposta AUTH_EMAIL_PROVIDER=microsoft prima di collegare l'account.");
  }
  const error = emailConfigurationError();
  if (error) throw new Error(error);
  const clientId = process.env.MICROSOFT_CLIENT_ID!;
  const deviceResponse = await fetch("https://login.microsoftonline.com/consumers/oauth2/v2.0/devicecode", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: clientId, scope: SCOPES }),
  });
  if (!deviceResponse.ok) throw new Error(`Avvio autorizzazione non riuscito (HTTP ${deviceResponse.status}).`);
  const device: { device_code?: string; user_code?: string; verification_uri?: string; expires_in?: number; interval?: number } = await deviceResponse.json();
  if (!device.device_code || !device.user_code || !device.verification_uri ||
      !device.expires_in || !device.interval) throw new Error("Risposta Microsoft incompleta.");
  console.log(`Visita ${device.verification_uri} e inserisci il codice ${device.user_code}.`);

  const expiresAt = Date.now() + device.expires_in * 1000;
  while (Date.now() < expiresAt) {
    await new Promise((resolve) => setTimeout(resolve, device.interval! * 1000));
    const response = await fetch(TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: clientId,
        grant_type: "urn:ietf:params:oauth:grant-type:device_code",
        device_code: device.device_code,
      }),
    });
    const data: { error?: string; access_token?: string; refresh_token?: string } = await response.json();
    if (!response.ok) {
      if (data.error === "authorization_pending") continue;
      throw new Error(`Autorizzazione Microsoft non riuscita: ${data.error ?? `HTTP ${response.status}`}.`);
    }
    if (!data.access_token || !data.refresh_token) throw new Error("Risposta token Microsoft incompleta.");
    const profileResponse = await fetch("https://graph.microsoft.com/v1.0/me?$select=mail,userPrincipalName", {
      headers: { Authorization: `Bearer ${data.access_token}` },
      cache: "no-store",
    });
    if (!profileResponse.ok) throw new Error(`Verifica account Microsoft non riuscita (HTTP ${profileResponse.status}).`);
    const profile: { mail?: string | null; userPrincipalName?: string | null } = await profileResponse.json();
    const expected = process.env.AUTH_EMAIL_FROM!.toLowerCase();
    if (![profile.mail, profile.userPrincipalName].some((value) => value?.toLowerCase() === expected)) {
      throw new Error("L'account Microsoft autorizzato non corrisponde a AUTH_EMAIL_FROM.");
    }
    await saveMicrosoftRefreshToken(data.refresh_token);
    console.log("Account Microsoft collegato.");
    return;
  }
  throw new Error("Autorizzazione Microsoft scaduta; riprova.");
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : "Connessione Microsoft non riuscita.");
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
