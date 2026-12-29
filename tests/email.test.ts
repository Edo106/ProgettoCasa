import assert from "node:assert/strict";
import { afterEach, test, mock } from "node:test";
import { decryptRefreshToken, emailConfigurationError, encryptRefreshToken, sendAuthEmail, verifyEmailSetup } from "../lib/email";
import { prisma } from "../lib/prisma";

const originalEnv = { ...process.env };
afterEach(() => {
  process.env = { ...originalEnv };
  mock.restoreAll();
});

test("selects Microsoft by default and validates each provider", () => {
  delete process.env.AUTH_EMAIL_PROVIDER;
  delete process.env.MICROSOFT_CLIENT_ID;
  assert.ok(emailConfigurationError());
  process.env.MICROSOFT_CLIENT_ID = "client";
  process.env.AUTH_EMAIL_FROM = "sender@example.com";
  process.env.MICROSOFT_TOKEN_ENCRYPTION_KEY = "ab".repeat(32);
  assert.equal(emailConfigurationError(), null);
  process.env.AUTH_EMAIL_PROVIDER = "resend";
  delete process.env.RESEND_API_KEY;
  assert.ok(emailConfigurationError());
  process.env.RESEND_API_KEY = "key";
  assert.equal(emailConfigurationError(), null);
  process.env.AUTH_EMAIL_PROVIDER = "other";
  assert.ok(emailConfigurationError());
});

test("encrypts refresh tokens and rejects tampering or an incorrect key", () => {
  process.env.MICROSOFT_TOKEN_ENCRYPTION_KEY = "ab".repeat(32);
  const ciphertext = encryptRefreshToken("refresh-token");
  assert.equal(decryptRefreshToken(ciphertext), "refresh-token");
  assert.notEqual(encryptRefreshToken("refresh-token"), ciphertext);
  process.env.MICROSOFT_TOKEN_ENCRYPTION_KEY = "cd".repeat(32);
  assert.throws(() => decryptRefreshToken(ciphertext));
});

test("refreshes the credential and sends the email through Graph", async () => {
  delete process.env.AUTH_EMAIL_PROVIDER;
  process.env.MICROSOFT_CLIENT_ID = "client";
  process.env.AUTH_EMAIL_FROM = "sender@example.com";
  process.env.MICROSOFT_TOKEN_ENCRYPTION_KEY = "ab".repeat(32);
  const encryptedToken = encryptRefreshToken("old-refresh");
  const delegate = prisma.microsoftEmailCredential;
  Object.defineProperty(delegate, "findUnique", { configurable: true, value: async () => ({
    id: "microsoft-graph", encryptedToken, clientId: "client", sender: "sender@example.com",
  }) });
  let saved: { where: { encryptedToken: string }; data: { encryptedToken: string } } | undefined;
  Object.defineProperty(delegate, "updateMany", { configurable: true, value: async (args: typeof saved) => {
    saved = args;
    return { count: 1 };
  } });
  const fetchMock = mock.method(globalThis, "fetch", async (input: string | URL | Request, init?: RequestInit) => {
    if (String(input).includes("login.microsoftonline.com")) {
      assert.equal(new URLSearchParams(init?.body as string).get("refresh_token"), "old-refresh");
      return Response.json({ access_token: "access", refresh_token: "new-refresh" });
    }
    assert.equal(String(input), "https://graph.microsoft.com/v1.0/me/sendMail");
    const body = JSON.parse(String(init?.body));
    assert.equal(body.message.toRecipients[0].emailAddress.address, "recipient@example.com");
    assert.match(body.message.body.content, /https:\/\/example.com\/verify/);
    return new Response(null, { status: 202 });
  });

  try {
    await sendAuthEmail("recipient@example.com", "Verifica", "Apri", "https://example.com/verify");
    assert.equal(fetchMock.mock.callCount(), 2);
    assert.equal(saved?.where.encryptedToken, encryptedToken);
    assert.equal(decryptRefreshToken(saved!.data.encryptedToken), "new-refresh");
  } finally {
    Reflect.deleteProperty(delegate, "findUnique");
    Reflect.deleteProperty(delegate, "updateMany");
  }
});

test("refuses to send when the configured Microsoft account has changed", async () => {
  delete process.env.AUTH_EMAIL_PROVIDER;
  process.env.MICROSOFT_CLIENT_ID = "client";
  process.env.AUTH_EMAIL_FROM = "other@example.com";
  process.env.MICROSOFT_TOKEN_ENCRYPTION_KEY = "ab".repeat(32);
  const delegate = prisma.microsoftEmailCredential;
  Object.defineProperty(delegate, "findUnique", { configurable: true, value: async () => ({
    id: "microsoft-graph", encryptedToken: "unused", clientId: "client", sender: "sender@example.com",
  }) });
  const fetchMock = mock.method(globalThis, "fetch", async () => {
    throw new Error("Unexpected request");
  });
  try {
    await assert.rejects(sendAuthEmail("recipient@example.com", "Verifica", "Apri", "https://example.com"), /configurazione Microsoft modificata/i);
    assert.equal(fetchMock.mock.callCount(), 0);
  } finally {
    Reflect.deleteProperty(delegate, "findUnique");
  }
});

test("requires a connected Microsoft account before accepting email requests", async () => {
  delete process.env.AUTH_EMAIL_PROVIDER;
  process.env.MICROSOFT_CLIENT_ID = "client";
  process.env.AUTH_EMAIL_FROM = "sender@example.com";
  process.env.MICROSOFT_TOKEN_ENCRYPTION_KEY = "ab".repeat(32);
  const delegate = prisma.microsoftEmailCredential;
  Object.defineProperty(delegate, "findUnique", { configurable: true, value: async () => null });
  try {
    await assert.rejects(verifyEmailSetup(), /non autorizzato/);
  } finally {
    Reflect.deleteProperty(delegate, "findUnique");
  }
});
