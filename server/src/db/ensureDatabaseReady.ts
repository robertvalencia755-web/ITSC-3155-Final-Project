import { promises as fs } from 'node:fs';
import path from 'node:path';
import { FileMigrationProvider, Migrator } from 'kysely/migration';
import { sql } from 'kysely';
import { db } from './database.js';

/**
 * Runs any pending Kysely migrations and repairs legacy course_requests schemas
 * so course and professor request endpoints work even if an older 009 migration ran.
 */
export async function ensureDatabaseReady(): Promise<void> {
  const migrator = new Migrator({
    db,
    provider: new FileMigrationProvider({
      fs,
      path,
      migrationFolder: path.join(import.meta.dirname, 'migrations'),
    }),
  });

  const { error } = await migrator.migrateToLatest();
  if (error) {
    throw error;
  }

  // Repair legacy course_requests table if an earlier 009_course_requests migration ran.
  await sql`
    ALTER TABLE course_requests
      ADD COLUMN IF NOT EXISTS course_description text,
      ADD COLUMN IF NOT EXISTS reason text,
      ADD COLUMN IF NOT EXISTS reviewed_by integer REFERENCES users(user_id) ON DELETE SET NULL,
      ADD COLUMN IF NOT EXISTS rejection_reason text,
      ADD COLUMN IF NOT EXISTS created_course_id integer REFERENCES courses(course_id) ON DELETE SET NULL
  `.execute(db);

  await sql`
    ALTER TABLE course_requests
      ALTER COLUMN course_code DROP NOT NULL
  `.execute(db);

  await sql`
    UPDATE course_requests
    SET course_description = ''
    WHERE course_description IS NULL
  `.execute(db);

  await sql`
    UPDATE course_requests
    SET status = initcap(status)
    WHERE status IN ('pending', 'approved', 'rejected')
  `.execute(db);

  await sql`
    ALTER TABLE course_requests
      DROP CONSTRAINT IF EXISTS course_requests_status_check
  `.execute(db);

  await sql`
    ALTER TABLE course_requests
      ADD CONSTRAINT course_requests_status_check
      CHECK (status IN ('Pending', 'Approved', 'Rejected'))
  `.execute(db);

  await sql`
    CREATE UNIQUE INDEX IF NOT EXISTS course_requests_pending_unique
    ON course_requests (department_id, upper(trim(course_code)))
    WHERE status = 'Pending' AND course_code IS NOT NULL
  `.execute(db);
}
