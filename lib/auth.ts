import { betterAuth } from "better-auth";
import { createAuthMiddleware } from "better-auth/api";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { after } from "next/server";
import { sendAuthEmail } from "@/lib/email";
import { prisma } from "@/lib/prisma";

const googleId = process.env.GOOGLE_CLIENT_ID;
const googleSecret = process.env.GOOGLE_CLIENT_SECRET;

export const auth = betterAuth({
  database: prismaAdapter(prisma, { provider: "postgresql" }),
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: true,
    minPasswordLength: 12,
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: async ({ user, url }) => {
      await sendAuthEmail(user.email, "Reimposta la password", "Apri questo link per scegliere una nuova password:", url);
    },
  },
  emailVerification: {
    sendOnSignUp: true,
    sendVerificationEmail: async ({ user, url }) => {
      await sendAuthEmail(user.email, "Verifica la tua email", "Apri questo link per verificare la tua email:", url);
    },
  },
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      if (ctx.path !== "/sign-up/email" || typeof ctx.body?.email !== "string") return;
      const email = ctx.body.email.trim().toLowerCase();
      const existing = await ctx.context.internalAdapter.findUserByEmail(email);
      if (!existing || existing.user.emailVerified) return;
      try {
        await auth.api.sendVerificationEmail({ body: { email, callbackURL: ctx.body.callbackURL } });
      } catch (error) {
        console.error("Invio email di verifica non riuscito:", error);
      }
    }),
  },
  socialProviders: googleId && googleSecret
    ? { google: { clientId: googleId, clientSecret: googleSecret, requireEmailVerification: true } }
    : {},
  rateLimit: {
    enabled: true,
    storage: "database",
    window: 60,
    max: 100,
    customRules: {
      "/sign-in/email": { window: 60, max: 5 },
      "/sign-up/email": { window: 60, max: 5 },
      "/request-password-reset": { window: 60, max: 3 },
      "/send-verification-email": { window: 60, max: 3 },
    },
  },
  advanced: {
    ipAddress: {
      ipAddressHeaders: process.env.VERCEL ? ["x-vercel-forwarded-for"] : [],
    },
    backgroundTasks: {
      handler: (task) => {
        after(async () => {
          try {
            await task;
          } catch (error) {
            console.error("Operazione di autenticazione in background non riuscita:", error);
          }
        });
      },
    },
  },
});
