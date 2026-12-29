CREATE TABLE "MicrosoftEmailCredential" (
    "id" TEXT NOT NULL,
    "encryptedToken" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "sender" TEXT NOT NULL,
    CONSTRAINT "MicrosoftEmailCredential_pkey" PRIMARY KEY ("id")
);
