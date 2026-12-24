CREATE TYPE "pageStatus" AS ENUM('draft', 'readyForReview', 'verified');--> statement-breakpoint
ALTER TABLE "pages" ADD COLUMN "status" "pageStatus" DEFAULT 'draft'::"pageStatus" NOT NULL;--> statement-breakpoint
ALTER TABLE "pages" ADD COLUMN "statusUpdatedAt" timestamp;--> statement-breakpoint
ALTER TABLE "pages" ADD COLUMN "statusUpdatedBy" uuid;--> statement-breakpoint
ALTER TABLE "pages" ADD CONSTRAINT "pages_statusUpdatedBy_users_id_fkey" FOREIGN KEY ("statusUpdatedBy") REFERENCES "users"("id") ON DELETE SET NULL;