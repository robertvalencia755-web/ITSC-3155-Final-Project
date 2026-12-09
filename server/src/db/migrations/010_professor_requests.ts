import { Kysely, sql } from 'kysely';

export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .createTable('professor_requests')
    .addColumn('request_id', 'serial', (col) => col.primaryKey())
    .addColumn('user_id', 'integer', (col) =>
      col.notNull().references('users.user_id').onDelete('cascade')
    )
    .addColumn('department_id', 'integer', (col) =>
      col.notNull().references('departments.department_id').onDelete('restrict')
    )
    .addColumn('course_id', 'integer', (col) =>
      col.references('courses.course_id').onDelete('set null')
    )
    .addColumn('professor_name', 'varchar(150)', (col) => col.notNull())
    .addColumn('reason', 'text')
    .addColumn('status', 'varchar(20)', (col) => col.notNull().defaultTo('Pending'))
    .addColumn('reviewed_by', 'integer', (col) =>
      col.references('users.user_id').onDelete('set null')
    )
    .addColumn('reviewed_at', 'timestamptz')
    .addColumn('rejection_reason', 'text')
    .addColumn('created_professor_id', 'integer', (col) =>
      col.references('professors.professor_id').onDelete('set null')
    )
    .addColumn('created_at', 'timestamptz', (col) =>
      col.notNull().defaultTo(sql`now()`)
    )
    .addCheckConstraint(
      'professor_requests_status_check',
      sql`status IN ('Pending', 'Approved', 'Rejected')`
    )
    .execute();

  await db.schema
    .createIndex('professor_requests_user_created_idx')
    .on('professor_requests')
    .columns(['user_id', 'created_at'])
    .execute();

  await db.schema
    .createIndex('professor_requests_status_created_idx')
    .on('professor_requests')
    .columns(['status', 'created_at'])
    .execute();
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await db.schema.dropTable('professor_requests').execute();
}
