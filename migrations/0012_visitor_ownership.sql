CREATE TABLE "visitor_settings" (
	"visitor_id" varchar(64) PRIMARY KEY NOT NULL,
	"encrypted_settings" text NOT NULL,
	"updated_at" bigint NOT NULL
);
--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "owner_id" varchar(64) DEFAULT 'owner' NOT NULL;--> statement-breakpoint
CREATE INDEX "idx_projects_owner" ON "projects" USING btree ("owner_id");