
import { Kysely, sql } from 'kysely';

export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .createTable('course_requests')
    .addColumn('request_id', 'serial', (col) =>
      col.primaryKey()
    )
    .addColumn('user_id', 'integer', (col) =>
      col.references('users.user_id').onDelete('set null')
    )
    .addColumn('department_id', 'integer', (col) =>
      col.notNull()
        .references('departments.department_id')
        .onDelete('restrict')
    )
    .addColumn('course_code', 'varchar(30)', (col) =>
      col.notNull()
    )
    .addColumn('course_name', 'varchar(200)', (col) =>
      col.notNull()
    )
    .addColumn('status', 'varchar(20)', (col) =>
      col.notNull().defaultTo('pending')
    )
    .addColumn('created_at', 'timestamptz', (col) =>
      col.notNull().defaultTo(sql`now()`)
    )
    .addColumn('reviewed_at', 'timestamptz')
    .addCheckConstraint(
      'course_requests_status_check',
      sql`status IN ('pending', 'approved')`
    )
    .execute();

  await sql`
    CREATE UNIQUE INDEX course_requests_pending_unique
    ON course_requests (
      department_id,
      upper(trim(course_code))
    )
    WHERE status = 'pending'
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await db.schema.dropTable('course_requests').execute();
}