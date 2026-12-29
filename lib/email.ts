import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { Resend } from "resend";
import { prisma } from "@/lib/prisma";

const TOKEN_URL = "https://login.microsoftonline.com/consumers/oauth2/v2.0/token";
const SCOPES = "offline_access Mail.Send User.Read";
const TOKEN_ID = "microsoft-graph";

export function emailConfigurationError(): string | null {
  const provider = process.env.AUTH_EMAIL_PROVIDER || "microsoft";
  if (provider === "resend") {
    return process.env.RESEND_API_KEY && process.env.AUTH_EMAIL_FROM
      ? null : "RESEND_API_KEY e AUTH_EMAIL_FROM sono necessari.";
  }
  if (provider !== "microsoft") return "AUTH_EMAIL_PROVIDER non valido.";
  if (!process.env.MICROSOFT_CLIENT_ID || !process.env.AUTH_EMAIL_FROM ||
      !/^[0-9a-f]{64}$/i.test(process.env.MICROSOFT_TOKEN_ENCRYPTION_KEY ?? "")) {
    return "MICROSOFT_CLIENT_ID, AUTH_EMAIL_FROM e MICROSOFT_TOKEN_ENCRYPTION_KEY sono necessari.";
  }
  return null;
}

function encryptionKey(): Buffer {
  const key = process.env.MICROSOFT_TOKEN_ENCRYPTION_KEY ?? "";
  if (!/^[0-9a-f]{64}$/i.test(key)) throw new Error("Chiave di cifratura Microsoft non valida.");
  return Buffer.from(key, "hex");
}

export function encryptRefreshToken(token: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), ciphertext].map((part) => part.toString("base64url")).join(".");
}

export function decryptRefreshToken(value: string): string {
  const parts = value.split(".");
  if (parts.length !== 3) throw new Error("Token Microsoft cifrato non valido.");
  const [iv, tag, ciphertext] = parts.map((part) => Buffer.from(part, "base64url"));
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
}

export async function saveMicrosoftRefreshToken(token: string): Promise<void> {
  const encryptedToken = encryptRefreshToken(token);
  const clientId = process.env.MICROSOFT_CLIENT_ID!;
  const sender = process.env.AUTH_EMAIL_FROM!.toLowerCase();
  await prisma.microsoftEmailCredential.upsert({
    where: { id: TOKEN_ID },
    create: { id: TOKEN_ID, encryptedToken, clientId, sender },
    update: { encryptedToken, clientId, sender },
  });
}

async function microsoftCredential() {
  const credential = await prisma.microsoftEmailCredential.findUnique({ where: { id: TOKEN_ID } });
  if (!credential) throw new Error("Account Microsoft non autorizzato: esegui npm run email:connect.");
  if (credential.clientId !== process.env.MICROSOFT_CLIENT_ID ||
      credential.sender !== process.env.AUTH_EMAIL_FROM?.toLowerCase()) {
    throw new Error("Configurazione Microsoft modificata: esegui nuovamente npm run email:connect.");
  }
  return credential;
}

export async function verifyEmailSetup(): Promise<void> {
  const error = emailConfigurationError();
  if (error) throw new Error(error);
  if (process.env.AUTH_EMAIL_PROVIDER !== "resend") {
    const credential = await microsoftCredential();
    decryptRefreshToken(credential.encryptedToken);
  }
}

async function microsoftAccessToken(): Promise<string> {
  const credential = await microsoftCredential();
  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.MICROSOFT_CLIENT_ID!,
      grant_type: "refresh_token",
      refresh_token: decryptRefreshToken(credential.encryptedToken),
      scope: SCOPES,
    }),
    cache: "no-store",
  });
  if (!response.ok) throw new Error(`Rinnovo autorizzazione Microsoft non riuscito (HTTP ${response.status}).`);
  const data: { access_token?: string; refresh_token?: string } = await response.json();
  if (!data.access_token) throw new Error("Risposta token Microsoft incompleta.");
  if (data.refresh_token) {
    await prisma.microsoftEmailCredential.updateMany({
      where: { id: TOKEN_ID, encryptedToken: credential.encryptedToken },
      data: { encryptedToken: encryptRefreshToken(data.refresh_token) },
    });
  }
  return data.access_token;
}

export async function sendAuthEmail(to: string, subject: string, message: string, url: string): Promise<void> {
  const error = emailConfigurationError();
  if (error) throw new Error(error);
  const text = `${message}\n\n${url}\n\nSe non hai richiesto questa operazione, ignora questa email.`;
  if (process.env.AUTH_EMAIL_PROVIDER === "resend") {
    const result = await new Resend(process.env.RESEND_API_KEY).emails.send({
      from: process.env.AUTH_EMAIL_FROM!, to, subject, text,
    });
    if (result.error) throw new Error(`Invio email non riuscito: ${result.error.message}`);
    return;
  }
  const accessToken = await microsoftAccessToken();
  const response = await fetch("https://graph.microsoft.com/v1.0/me/sendMail", {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      message: { subject, body: { contentType: "Text", content: text }, toRecipients: [{ emailAddress: { address: to } }] },
    }),
    cache: "no-store",
  });
  if (!response.ok) throw new Error(`Invio email Microsoft non riuscito (HTTP ${response.status}).`);
}

export { SCOPES, TOKEN_URL };
