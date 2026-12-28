/**
 * Turns the database's own refusals ("SQLITE_CONSTRAINT: NOT NULL constraint failed: branches.name")
 * into an answer a person can act on. Returns { status, message }, or null for any other error.
 */
const WORDS = { client_id: 'client', project_id: 'project', employee_id: 'employee', brand_id: 'brand', product_id: 'product', branch_id: 'branch', user_id: 'user', sku: 'SKU' };
const label = (column) => WORDS[column] || column.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/_/g, ' ').toLowerCase();
const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);

export function explainDbError(text) {
    const message = String(text || '');
    if (!message.includes('SQLITE_CONSTRAINT')) return null;
    const missing = message.match(/NOT NULL constraint failed: \w+\.(\w+)/);
    if (missing) return { status: 400, message: `${capital(label(missing[1]))} is required.` };
    const taken = message.match(/UNIQUE constraint failed: (.+)$/);
    if (taken) {
        const columns = taken[1].split(',').map((c) => label(c.trim().split('.').pop()));
        return { status: 409, message: `This ${columns.join(' and ')} is already in use.` };
    }
    if (/FOREIGN KEY/.test(message)) return { status: 409, message: 'This is linked to something that does not exist, or that still uses it.' };
    return { status: 400, message: 'Some of the information is not valid.' };
}
