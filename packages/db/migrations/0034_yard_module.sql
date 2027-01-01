CREATE TABLE "work_session" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"tenant_id" uuid NOT NULL,
	"job_id" uuid NOT NULL,
	"staff_id" uuid NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ended_at" timestamp with time zone,
	"done_text" text,
	"materials" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"billed_at" timestamp with time zone,
	CONSTRAINT "work_session_closed_has_text" CHECK ("work_session"."ended_at" is null or (length(trim(coalesce("work_session"."done_text", ''))) >= 3 and "work_session"."ended_at" > "work_session"."started_at"))
);
--> statement-breakpoint
ALTER TABLE "work_session" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "yard_area" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"tenant_id" uuid NOT NULL,
	"type" text NOT NULL,
	"name" text NOT NULL,
	"sort_order" smallint DEFAULT 0 NOT NULL,
	CONSTRAINT "yard_area_tenant_id_id_key" UNIQUE("tenant_id","id"),
	CONSTRAINT "yard_area_type" CHECK ("yard_area"."type" in ('dock', 'hall', 'yard'))
);
--> statement-breakpoint
ALTER TABLE "yard_area" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "yard_placement" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"tenant_id" uuid NOT NULL,
	"boat_id" uuid NOT NULL,
	"season" text NOT NULL,
	"row_id" uuid,
	"position" smallint,
	"state" text NOT NULL,
	"placed_by" uuid,
	CONSTRAINT "yard_placement_state" CHECK ("yard_placement"."state" in ('stored', 'moved_out', 'launched')),
	CONSTRAINT "yard_placement_stored_has_spot" CHECK ("yard_placement"."state" <> 'stored' or ("yard_placement"."row_id" is not null and "yard_placement"."position" >= 1))
);
--> statement-breakpoint
ALTER TABLE "yard_placement" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "yard_row" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"tenant_id" uuid NOT NULL,
	"area_id" uuid NOT NULL,
	"season" text,
	"name" text NOT NULL,
	"spots" smallint NOT NULL,
	CONSTRAINT "yard_row_tenant_id_id_key" UNIQUE("tenant_id","id"),
	CONSTRAINT "yard_row_spots" CHECK ("yard_row"."spots" between 1 and 500),
	CONSTRAINT "yard_row_season" CHECK ("yard_row"."season" is null or "yard_row"."season" ~ '^\d{4}/\d{2}$')
);
--> statement-breakpoint
ALTER TABLE "yard_row" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "job_line" ADD COLUMN "is_storage" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "work_session" ADD CONSTRAINT "work_session_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_session" ADD CONSTRAINT "work_session_job_fk" FOREIGN KEY ("tenant_id","job_id") REFERENCES "public"."job"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_session" ADD CONSTRAINT "work_session_staff_fk" FOREIGN KEY ("tenant_id","staff_id") REFERENCES "public"."app_user"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "yard_area" ADD CONSTRAINT "yard_area_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "yard_placement" ADD CONSTRAINT "yard_placement_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "yard_placement" ADD CONSTRAINT "yard_placement_boat_fk" FOREIGN KEY ("tenant_id","boat_id") REFERENCES "public"."boat"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "yard_placement" ADD CONSTRAINT "yard_placement_row_fk" FOREIGN KEY ("tenant_id","row_id") REFERENCES "public"."yard_row"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "yard_placement" ADD CONSTRAINT "yard_placement_placed_by_fk" FOREIGN KEY ("tenant_id","placed_by") REFERENCES "public"."app_user"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "yard_row" ADD CONSTRAINT "yard_row_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "yard_row" ADD CONSTRAINT "yard_row_area_fk" FOREIGN KEY ("tenant_id","area_id") REFERENCES "public"."yard_area"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "work_session_job_idx" ON "work_session" USING btree ("tenant_id","job_id");--> statement-breakpoint
CREATE INDEX "work_session_open_idx" ON "work_session" USING btree ("tenant_id","staff_id","ended_at");--> statement-breakpoint
CREATE INDEX "yard_placement_boat_idx" ON "yard_placement" USING btree ("tenant_id","season","boat_id");--> statement-breakpoint
CREATE INDEX "yard_row_area_idx" ON "yard_row" USING btree ("tenant_id","area_id","season");--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "work_session" AS PERMISSIVE FOR ALL TO "authenticated" USING ("tenant_id" = ((select auth.jwt()) ->> 'tenant_id')::uuid) WITH CHECK ("tenant_id" = ((select auth.jwt()) ->> 'tenant_id')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "yard_area" AS PERMISSIVE FOR ALL TO "authenticated" USING ("tenant_id" = ((select auth.jwt()) ->> 'tenant_id')::uuid) WITH CHECK ("tenant_id" = ((select auth.jwt()) ->> 'tenant_id')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "yard_placement" AS PERMISSIVE FOR ALL TO "authenticated" USING ("tenant_id" = ((select auth.jwt()) ->> 'tenant_id')::uuid) WITH CHECK ("tenant_id" = ((select auth.jwt()) ->> 'tenant_id')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "yard_row" AS PERMISSIVE FOR ALL TO "authenticated" USING ("tenant_id" = ((select auth.jwt()) ->> 'tenant_id')::uuid) WITH CHECK ("tenant_id" = ((select auth.jwt()) ->> 'tenant_id')::uuid);