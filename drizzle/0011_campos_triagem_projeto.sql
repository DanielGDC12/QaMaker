ALTER TABLE "project_points" ADD COLUMN "assignee_email" text;--> statement-breakpoint
ALTER TABLE "project_points" ADD COLUMN "priority" text;--> statement-breakpoint
ALTER TABLE "project_points" ADD COLUMN "device" text;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "platform" text;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "store_url" text;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "runrun_url" text;--> statement-breakpoint
ALTER TABLE "project_points" ADD CONSTRAINT "project_points_assignee_email_users_email_fk" FOREIGN KEY ("assignee_email") REFERENCES "public"."users"("email") ON DELETE no action ON UPDATE no action;