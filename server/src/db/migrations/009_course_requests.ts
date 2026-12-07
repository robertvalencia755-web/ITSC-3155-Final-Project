import { Kysely, sql } from 'kysely';

export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .createTable('course_requests')
    .addColumn('request_id', 'serial', (col) => col.primaryKey())
    .addColumn('user_id', 'integer', (col) =>
      col.notNull().references('users.user_id').onDelete('cascade')
    )
    .addColumn('department_id', 'integer', (col) =>
      col.notNull().references('departments.department_id').onDelete('restrict')
    )
    .addColumn('course_name', 'varchar(200)', (col) => col.notNull())
    .addColumn('course_code', 'varchar(30)')
    .addColumn('course_description', 'text', (col) => col.notNull())
    .addColumn('reason', 'text')
    .addColumn('status', 'varchar(20)', (col) => col.notNull().defaultTo('Pending'))
    .addColumn('reviewed_by', 'integer', (col) =>
      col.references('users.user_id').onDelete('set null')
    )
    .addColumn('reviewed_at', 'timestamptz')
    .addColumn('rejection_reason', 'text')
    .addColumn('created_course_id', 'integer', (col) =>
      col.references('courses.course_id').onDelete('set null')
    )
    .addColumn('created_at', 'timestamptz', (col) =>
      col.notNull().defaultTo(sql`now()`)
    )
    .addCheckConstraint(
      'course_requests_status_check',
      sql`status IN ('Pending', 'Approved', 'Rejected')`
    )
    .execute();

  await db.schema
    .createIndex('course_requests_user_created_idx')
    .on('course_requests')
    .columns(['user_id', 'created_at'])
    .execute();

  await db.schema
    .createIndex('course_requests_status_created_idx')
    .on('course_requests')
    .columns(['status', 'created_at'])
    .execute();
  
  await sql`
        CREATE UNIQUE INDEX course_requests_pending_unique
        ON course_requests (
          department_id,
          upper(trim(course_code))
        )
        WHERE status = 'Pending' AND course_code IS NOT NULL
      `.execute(db);

}

export async function down(db: Kysely<unknown>): Promise<void> {
  await db.schema.dropTable('course_requests').execute();
}
