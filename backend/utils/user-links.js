/**
 * Clears the links to a user that would stop the account from being deleted (activity log, order history,
 * who changed a setting, branch manager, ...). The rows themselves stay; only "who" becomes empty.
 * The tables are read from the database, so tables added later are covered too. Links that already say
 * what to do on delete are left to the database.
 */
export async function clearUserLinks(db, userId) {
    const tables = await db.all("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'");
    for (const { name } of tables) {
        const links = (await db.all(`PRAGMA foreign_key_list("${name}")`))
            .filter((l) => l.table === 'users' && ['NO ACTION', 'RESTRICT'].includes(l.on_delete));
        for (const { from } of links) await db.run(`UPDATE "${name}" SET "${from}" = NULL WHERE "${from}" = ?`, [userId]);
    }
}
