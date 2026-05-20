CREATE TABLE "project_templates" (
	"id" varchar(36) PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"description" text NOT NULL,
	"category" varchar(30) NOT NULL,
	"cover_image" text,
	"source_project_id" varchar(36),
	"generated_code" text,
	"generated_files" jsonb DEFAULT '[]'::jsonb,
	"data_model" jsonb,
	"tags" jsonb DEFAULT '[]'::jsonb,
	"usage_count" bigint DEFAULT 0,
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL
);
--> statement-breakpoint
CREATE INDEX "idx_project_templates_category" ON "project_templates" USING btree ("category");