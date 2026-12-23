CREATE TABLE "pageReactions" (
	"pageId" uuid,
	"userId" uuid,
	"emoji" varchar(16),
	"createdAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "pageReactions_pkey" PRIMARY KEY("pageId","userId","emoji")
);
--> statement-breakpoint
ALTER TABLE "pageReactions" ADD CONSTRAINT "pageReactions_pageId_pages_id_fkey" FOREIGN KEY ("pageId") REFERENCES "pages"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "pageReactions" ADD CONSTRAINT "pageReactions_userId_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE;