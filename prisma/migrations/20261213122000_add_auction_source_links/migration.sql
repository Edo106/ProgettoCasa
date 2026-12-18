SET statement_timeout = 0;

ALTER TABLE "public"."AuctionAnnouncement"
ADD COLUMN "sourceName" TEXT NOT NULL DEFAULT 'pvp',
ADD COLUMN "identityKey" TEXT NOT NULL DEFAULT '';

UPDATE "public"."AuctionAnnouncement"
SET "identityKey" = 'pvp:' || "sourceId";

ALTER TABLE "public"."AuctionAnnouncement"
ALTER COLUMN "identityKey" DROP DEFAULT;

DROP INDEX "public"."AuctionAnnouncement_snapshotId_sourceId_key";

CREATE UNIQUE INDEX "AuctionAnnouncement_snapshotId_identityKey_key"
ON "public"."AuctionAnnouncement"("snapshotId", "identityKey");

CREATE TABLE "public"."AuctionAnnouncementSource" (
    "id" TEXT NOT NULL,
    "announcementId" TEXT NOT NULL,
    "sourceName" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "sourceUrl" TEXT NOT NULL,

    CONSTRAINT "AuctionAnnouncementSource_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "AuctionAnnouncementSource_announcementId_sourceName_sourceI_key"
ON "public"."AuctionAnnouncementSource"("announcementId", "sourceName", "sourceId");

CREATE INDEX "AuctionAnnouncementSource_announcementId_idx"
ON "public"."AuctionAnnouncementSource"("announcementId");

ALTER TABLE "public"."AuctionAnnouncementSource"
ADD CONSTRAINT "AuctionAnnouncementSource_announcementId_fkey"
FOREIGN KEY ("announcementId") REFERENCES "public"."AuctionAnnouncement"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

INSERT INTO "public"."AuctionAnnouncementSource" (
    "id", "announcementId", "sourceName", "sourceId", "sourceUrl"
)
SELECT 'legacy-' || "id", "id", "sourceName", "sourceId", "sourceUrl"
FROM "public"."AuctionAnnouncement";

RESET statement_timeout;
