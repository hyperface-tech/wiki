CREATE TABLE "commentReactions" (
	"commentId" uuid,
	"userId" uuid,
	"emoji" varchar(16),
	"createdAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "commentReactions_pkey" PRIMARY KEY("commentId","userId","emoji")
);
--> statement-breakpoint
ALTER TABLE "comments" ADD COLUMN "labels" jsonb DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE "commentReactions" ADD CONSTRAINT "commentReactions_commentId_comments_id_fkey" FOREIGN KEY ("commentId") REFERENCES "comments"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "commentReactions" ADD CONSTRAINT "commentReactions_userId_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE;