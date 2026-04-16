import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "header_nav_items_children_child_items" (
      "_order" integer NOT NULL,
      "_parent_id" varchar NOT NULL,
      "id" varchar PRIMARY KEY NOT NULL,
      "page_id" integer NOT NULL,
      "label" varchar,
      "is_visible" boolean DEFAULT true NOT NULL
    );

    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'header_nav_items_children_child_items_parent_fk'
      ) THEN
        ALTER TABLE "header_nav_items_children_child_items"
        ADD CONSTRAINT "header_nav_items_children_child_items_parent_fk"
        FOREIGN KEY ("_parent_id") REFERENCES "public"."header_nav_items_children"("id")
        ON DELETE cascade ON UPDATE no action;
      END IF;
    END $$;

    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'header_nav_items_children_child_items_page_fk'
      ) THEN
        ALTER TABLE "header_nav_items_children_child_items"
        ADD CONSTRAINT "header_nav_items_children_child_items_page_fk"
        FOREIGN KEY ("page_id") REFERENCES "public"."pages"("id")
        ON DELETE no action ON UPDATE no action;
      END IF;
    END $$;

    CREATE INDEX IF NOT EXISTS "header_nav_items_children_child_items_order_idx"
      ON "header_nav_items_children_child_items" USING btree ("_order");

    CREATE INDEX IF NOT EXISTS "header_nav_items_children_child_items_parent_idx"
      ON "header_nav_items_children_child_items" USING btree ("_parent_id");

    CREATE INDEX IF NOT EXISTS "header_nav_items_children_child_items_page_idx"
      ON "header_nav_items_children_child_items" USING btree ("page_id");

    INSERT INTO "header_nav_items_children_child_items" ("_order", "_parent_id", "id", "page_id", "label", "is_visible")
    SELECT "_order", "_parent_id", "id", "page_id", "label", "is_visible"
    FROM "header_nav_items_children_children"
    ON CONFLICT ("id") DO NOTHING;
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    DROP TABLE IF EXISTS "header_nav_items_children_child_items";
  `)
}
