/**
 * Web preview has no wa-sqlite worker in this export. The same migration text is
 * applied and tested with Node's SQLite. iOS and Android use boot-db.ts.
 */
export async function bootDatabase(): Promise<string> {
  return 'This preview keeps the round on this phone.';
}
