CREATE TABLE "boat_size_sample" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"tenant_id" uuid NOT NULL,
	"make" text NOT NULL,
	"model" text NOT NULL,
	"model_key" text NOT NULL,
	"length_m" numeric(5, 2) NOT NULL,
	"width_m" numeric(4, 2) NOT NULL
);
--> statement-breakpoint
ALTER TABLE "boat_size_sample" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "boat" ADD COLUMN "width_m" numeric(4, 2);--> statement-breakpoint
ALTER TABLE "service_type" ADD COLUMN "price_unit" text DEFAULT 'fixed' NOT NULL;--> statement-breakpoint
ALTER TABLE "service_type" ADD COLUMN "min_price_ore" integer;--> statement-breakpoint
ALTER TABLE "boat_size_sample" ADD CONSTRAINT "boat_size_sample_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "boat_size_sample_model_idx" ON "boat_size_sample" USING btree ("tenant_id","model_key");--> statement-breakpoint
ALTER TABLE "service_type" ADD CONSTRAINT "service_type_price_unit" CHECK ("service_type"."price_unit" in ('fixed', 'per_m2'));--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "boat_size_sample" AS PERMISSIVE FOR ALL TO "authenticated" USING ("tenant_id" = ((select auth.jwt()) ->> 'tenant_id')::uuid) WITH CHECK ("tenant_id" = ((select auth.jwt()) ->> 'tenant_id')::uuid);