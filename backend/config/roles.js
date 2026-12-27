/**
 * Roles and permissions for the admin panel.
 *
 *  superadmin       Everything, including making or removing admins and super-admins.
 *  admin            Everything except changing who is an admin / super-admin.
 *  content_manager  Blog posts, website content, announcements, launches, media.
 *  product_manager  Products, orders, promo codes.
 *  support_agent    Form submissions / support tickets.
 *  user             Regular website customer, no admin access.
 *
 * The admin panel reads the same map (frontend/admin/admin-layout.js), so keep them in step.
 */

export const ROLES = ['user', 'support_agent', 'content_manager', 'product_manager', 'admin', 'superadmin'];
export const PRIVILEGED_ROLES = ['admin', 'superadmin'];

export const STAFF_PERMISSIONS = {
    content_manager: ['content'],
    product_manager: ['products'],
    support_agent: ['support'],
    // Requests from the Workspace app (config/workspace-link.js). Left out of ROLES on purpose:
    // it belongs to the server-to-server key and can't be given to a person.
    workspace: ['content', 'products', 'support']
};

/** Account statuses that may not sign in or use the API. */
export const BLOCKED_STATUSES = ['suspended', 'banned', 'inactive', 'disabled'];

export const isPrivileged = (role) => PRIVILEGED_ROLES.includes(role);
export const isStaff = (role) => isPrivileged(role) || Object.prototype.hasOwnProperty.call(STAFF_PERMISSIONS, role);
export const isBlockedStatus = (status) => BLOCKED_STATUSES.includes(String(status || '').toLowerCase());

export function hasPermission(role, permission) {
    if (isPrivileged(role)) return true;
    return (STAFF_PERMISSIONS[role] || []).includes(permission);
}

/**
 * Decide whether `actor` may change `target`'s role and/or account status.
 * Returns null when allowed, or an error message when not.
 *
 *  - Roles must be one of ROLES.
 *  - Nobody can change their own role or status (no self-promotion, no locking yourself out).
 *  - Only a super-admin can give or take away admin / super-admin, or suspend an admin.
 *  - The last active super-admin cannot be demoted, suspended or deleted.
 */
export async function checkUserChange(db, actor, target, { role, status, deleting = false } = {}) {
    if (role !== undefined && role !== null && !ROLES.includes(role)) {
        return `Invalid role. Must be one of: ${ROLES.join(', ')}`;
    }
    if (!target) return null; // creating a new user: only the role rules below apply

    const roleChanging = role !== undefined && role !== null && role !== target.role;
    const statusChanging = status !== undefined && status !== null && status !== target.account_status;
    if (!roleChanging && !statusChanging && !deleting) return null;

    if (Number(target.id) === Number(actor.id)) {
        return deleting ? 'You cannot delete your own account.' : 'You cannot change your own role or account status.';
    }

    const touchesPrivileged = isPrivileged(target.role) || (roleChanging && isPrivileged(role));
    if (touchesPrivileged && actor.role !== 'superadmin') {
        return 'Only a super-admin can add, change, suspend or remove admins.';
    }

    const losingSuperadmin = target.role === 'superadmin' &&
        (deleting || (roleChanging && role !== 'superadmin') || (statusChanging && isBlockedStatus(status)));
    if (losingSuperadmin) {
        const row = await db.get(
            `SELECT COUNT(*) AS n FROM users WHERE role = 'superadmin' AND id != ?
             AND LOWER(COALESCE(account_status, 'active')) NOT IN (${BLOCKED_STATUSES.map(() => '?').join(',')})`,
            [target.id, ...BLOCKED_STATUSES]
        );
        if (!row || row.n === 0) return 'This is the last active super-admin; add another super-admin first.';
    }
    return null;
}

/** Same check for a brand-new user being created with `role`. */
export function checkNewUserRole(actor, role) {
    if (role && !ROLES.includes(role)) return `Invalid role. Must be one of: ${ROLES.join(', ')}`;
    if (isPrivileged(role) && actor.role !== 'superadmin') return 'Only a super-admin can create admin accounts.';
    return null;
}
