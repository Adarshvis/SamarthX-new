import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "header_nav_items"
    ADD COLUMN IF NOT EXISTS "is_visible" boolean DEFAULT true;

    ALTER TABLE "header_nav_items_children"
    ADD COLUMN IF NOT EXISTS "is_visible" boolean DEFAULT true;

    UPDATE "header_nav_items"
    SET "is_visible" = true
    WHERE "is_visible" IS NULL;

    UPDATE "header_nav_items_children"
    SET "is_visible" = true
    WHERE "is_visible" IS NULL;

    ALTER TABLE "header_nav_items"
    ALTER COLUMN "is_visible" SET NOT NULL;

    ALTER TABLE "header_nav_items_children"
    ALTER COLUMN "is_visible" SET NOT NULL;
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "header_nav_items_children"
    DROP COLUMN IF EXISTS "is_visible";

    ALTER TABLE "header_nav_items"
    DROP COLUMN IF EXISTS "is_visible";
  `)
}
