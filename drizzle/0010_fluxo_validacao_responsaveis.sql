ALTER TYPE "public"."point_status" ADD VALUE 'aguardando_validacao';--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "atendimento_email" text;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_atendimento_email_users_email_fk" FOREIGN KEY ("atendimento_email") REFERENCES "public"."users"("email") ON DELETE no action ON UPDATE no action;