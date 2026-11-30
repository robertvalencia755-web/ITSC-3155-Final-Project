import { Kysely, sql } from 'kysely';

// UNCC student verification. A user proves they are a Charlotte student by entering a code
// sent to a @charlotte.edu (or legacy @uncc.edu) address. The address they verified and when
// are stored on the user; uncc_verified_at being set is what "verified" means everywhere.
export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .alterTable('users')
    .addColumn('uncc_email', 'varchar(255)', (col) => col.unique())
    .addColumn('uncc_verified_at', 'timestamptz')
    .execute();

  // At most one code in flight per user. Only the SHA-256 hash of the code is stored,
  // the same way sessions store only the hash of their token.
  await db.schema
    .createTable('uncc_verifications')
    .addColumn('user_id', 'integer', (col) =>
      col.primaryKey().references('users.user_id').onDelete('cascade')
    )
    .addColumn('uncc_email', 'varchar(255)', (col) => col.notNull())
    .addColumn('code_hash', 'char(64)', (col) => col.notNull())
    .addColumn('attempts', 'integer', (col) => col.notNull().defaultTo(0))
    .addColumn('created_at', 'timestamptz', (col) => col.notNull().defaultTo(sql`now()`))
    .addColumn('expires_at', 'timestamptz', (col) => col.notNull())
    .execute();
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await db.schema.dropTable('uncc_verifications').execute();
  await db.schema
    .alterTable('users')
    .dropColumn('uncc_verified_at')
    .dropColumn('uncc_email')
    .execute();
}
