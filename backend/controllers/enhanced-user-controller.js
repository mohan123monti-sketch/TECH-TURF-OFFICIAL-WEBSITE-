import { checkUserChange, checkNewUserRole } from '../config/roles.js';
import { clean, isValidEmail, passwordProblem } from '../utils/validate.js';

const emailTaken = async (db, email, ownId = 0) => !!(await db.get('SELECT id FROM users WHERE lower(email) = lower(?) AND id != ?', [email, ownId]));

// Never send password hashes, 2-step backup codes or sign-in ids to the browser.
const withoutSecrets = ({ password, backup_codes, google_id, ...user }) => user;
// Enhanced User Management Controller
export const getAllUsers = async (req, res) => {
    try {
        const { role, department, account_status, search } = req.query;
        let query = `
            SELECT u.*, 
                   GROUP_CONCAT(DISTINCT ug.name) as groups
            FROM users u
            LEFT JOIN user_group_memberships ugm ON u.id = ugm.user_id
            LEFT JOIN user_groups ug ON ugm.group_id = ug.id
        `;
        const params = [];
        const conditions = [];
        
        if (role) {
            conditions.push('u.role = ?');
            params.push(role);
        }
        
        if (department) {
            conditions.push('u.department = ?');
            params.push(department);
        }
        
        if (account_status) {
            conditions.push('u.account_status = ?');
            params.push(account_status);
        }
        
        if (search) {
            conditions.push('(u.name LIKE ? OR u.email LIKE ? OR u.username LIKE ?)');
            params.push(`%${search}%`, `%${search}%`, `%${search}%`);
        }
        
        if (conditions.length > 0) {
            query += ' WHERE ' + conditions.join(' AND ');
        }
        
        query += ' GROUP BY u.id ORDER BY u.name';
        
        const users = await req.db.all(query, params);
        
        const enhancedUsers = users.map(user => ({
            ...withoutSecrets(user),
            groups: user.groups ? user.groups.split(',') : [],
            lastLoginFormatted: user.last_login ? new Date(user.last_login).toLocaleString() : null
        }));
        
        res.json(enhancedUsers);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

export const createEnhancedUser = async (req, res) => {
    const { password, role, department, position, account_status, phone, bio, groups } = req.body;
    const name = clean(req.body.name, 100), email = clean(req.body.email, 254);
    const db = req.db;
    
    const deniedRole = checkNewUserRole(req.user, role);
    if (deniedRole) return res.status(403).json({ message: deniedRole });
    if (!name) return res.status(400).json({ message: 'A name is required' });
    if (!isValidEmail(email)) return res.status(400).json({ message: 'A valid email is required' });
    const weak = passwordProblem(password);
    if (weak) return res.status(400).json({ message: weak });
    if (groups != null && !Array.isArray(groups)) return res.status(400).json({ message: 'Send the groups as a list.' });

    try {
        // Check if user exists
        if (await emailTaken(db, email)) return res.status(400).json({ message: 'User already exists' });
        
        const hashedPassword = await (await import('bcryptjs')).default.hash(password, 10);
        
        const result = await db.run(`
            INSERT INTO users (name, email, password, role, department, position, account_status, phone, bio)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `, [name, email, hashedPassword, role || 'user', department, position, account_status || 'active', phone, bio]);
        
        const userId = result.lastID;
        
        // Add to groups if specified
        if (groups && groups.length > 0) {
            for (const groupId of groups) {
                await db.run('INSERT INTO user_group_memberships (user_id, group_id, assigned_by) VALUES (?, ?, ?)', 
                    [userId, groupId, req.user.id]);
            }
        }
        
        // Log access
        await db.run('INSERT INTO access_logs (user_id, action, resource, success) VALUES (?, ?, ?, ?)', 
            [req.user.id, 'create_user', `user:${userId}`, 1]);
        
        const newUser = await db.get('SELECT id, name, email, role, department, position, account_status, phone, bio FROM users WHERE id = ?', [userId]);
        res.status(201).json(newUser);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

export const updateEnhancedUser = async (req, res) => {
    const { role, department, position, account_status, phone, bio, groups } = req.body;
    const name = clean(req.body.name, 100), email = clean(req.body.email, 254);
    const userId = req.params.id;
    
    try {
        const target = await req.db.get('SELECT id, role, account_status FROM users WHERE id = ?', [userId]);
        if (!target) return res.status(404).json({ message: 'User not found' });
        const denied = await checkUserChange(req.db, req.user, target, { role, status: account_status });
        if (denied) return res.status(403).json({ message: denied });
        if (!name) return res.status(400).json({ message: 'A name is required' });
        if (!isValidEmail(email)) return res.status(400).json({ message: 'A valid email is required' });
        if (await emailTaken(req.db, email, target.id)) return res.status(409).json({ message: 'Another account already uses this email' });
        if (groups !== undefined && !Array.isArray(groups)) return res.status(400).json({ message: 'Send the groups as a list.' });

        await req.db.run(`
            UPDATE users SET 
                name=?, email=?, role=?, department=?, position=?, account_status=?, phone=?, bio=?,
                updated_at=CURRENT_TIMESTAMP
            WHERE id=?
        `, [name, email, role ?? target.role, department, position, account_status ?? target.account_status, phone, bio, userId]);
        
        // Update group memberships
        if (groups !== undefined) {
            // Remove existing memberships
            await req.db.run('DELETE FROM user_group_memberships WHERE user_id = ?', [userId]);
            
            // Add new memberships
            for (const groupId of groups) {
                await req.db.run('INSERT INTO user_group_memberships (user_id, group_id, assigned_by) VALUES (?, ?, ?)', 
                    [userId, groupId, req.user.id]);
            }
        }
        
        // Log access
        await req.db.run('INSERT INTO access_logs (user_id, action, resource, success) VALUES (?, ?, ?, ?)', 
            [req.user.id, 'update_user', `user:${userId}`, 1]);
        
        const updatedUser = await req.db.get(`
            SELECT u.*, GROUP_CONCAT(DISTINCT ug.name) as groups
            FROM users u
            LEFT JOIN user_group_memberships ugm ON u.id = ugm.user_id
            LEFT JOIN user_groups ug ON ugm.group_id = ug.id
            WHERE u.id = ?
            GROUP BY u.id
        `, [userId]);
        
        res.json({
            ...withoutSecrets(updatedUser),
            groups: updatedUser.groups ? updatedUser.groups.split(',') : []
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

export const updateUserRole = async (req, res) => {
    const { role } = req.body;
    const userId = req.params.id;
    
    try {
        if (!role) return res.status(400).json({ message: 'A role is required' });
        const target = await req.db.get('SELECT id, role, account_status FROM users WHERE id = ?', [userId]);
        if (!target) return res.status(404).json({ message: 'User not found' });
        const denied = await checkUserChange(req.db, req.user, target, { role });
        if (denied) return res.status(403).json({ message: denied });

        await req.db.run('UPDATE users SET role=?, updated_at=CURRENT_TIMESTAMP WHERE id=?', [role, userId]);
        
        // Log access
        await req.db.run('INSERT INTO access_logs (user_id, action, resource, success) VALUES (?, ?, ?, ?)', 
            [req.user.id, 'update_role', `user:${userId}`, 1]);
        
        const updatedUser = await req.db.get('SELECT id, name, email, role FROM users WHERE id = ?', [userId]);
        res.json(updatedUser);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

export const updateUserStatus = async (req, res) => {
    const { account_status } = req.body;
    const userId = req.params.id;
    
    try {
        if (!account_status) return res.status(400).json({ message: 'An account status is required' });
        const target = await req.db.get('SELECT id, role, account_status FROM users WHERE id = ?', [userId]);
        if (!target) return res.status(404).json({ message: 'User not found' });
        const denied = await checkUserChange(req.db, req.user, target, { status: account_status });
        if (denied) return res.status(403).json({ message: denied });

        await req.db.run('UPDATE users SET account_status=?, updated_at=CURRENT_TIMESTAMP WHERE id=?', [account_status, userId]);
        
        // Log access
        await req.db.run('INSERT INTO access_logs (user_id, action, resource, success) VALUES (?, ?, ?, ?)', 
            [req.user.id, 'update_status', `user:${userId}`, 1]);
        
        const updatedUser = await req.db.get('SELECT id, name, email, account_status FROM users WHERE id = ?', [userId]);
        res.json(updatedUser);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// User Groups Management
export const getAllUserGroups = async (req, res) => {
    try {
        const groups = await req.db.all(`
            SELECT ug.*, COUNT(ugm.user_id) as member_count
            FROM user_groups ug
            LEFT JOIN user_group_memberships ugm ON ug.id = ugm.group_id
            GROUP BY ug.id
            ORDER BY ug.name
        `);
        res.json(groups);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

export const createUserGroup = async (req, res) => {
    const { description, permissions } = req.body;
    const name = clean(req.body.name, 100);
    if (!name) return res.status(400).json({ message: 'A group name is required' });
    
    try {
        const result = await req.db.run(`
            INSERT INTO user_groups (name, description, permissions)
            VALUES (?, ?, ?)
        `, [name, description, JSON.stringify(permissions || [])]);
        
        const newGroup = await req.db.get('SELECT * FROM user_groups WHERE id = ?', [result.lastID]);
        res.status(201).json(newGroup);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

export const updateUserGroup = async (req, res) => {
    const { description, permissions } = req.body;
    const name = clean(req.body.name, 100);
    if (!name) return res.status(400).json({ message: 'A group name is required' });
    
    try {
        const result = await req.db.run(`
            UPDATE user_groups SET name=?, description=?, permissions=?, updated_at=CURRENT_TIMESTAMP
            WHERE id=?
        `, [name, description, JSON.stringify(permissions || []), req.params.id]);
        if (!result.changes) return res.status(404).json({ message: 'Group not found' });
        
        const updatedGroup = await req.db.get('SELECT * FROM user_groups WHERE id = ?', [req.params.id]);
        res.json(updatedGroup);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

export const deleteUserGroup = async (req, res) => {
    try {
        await req.db.run('DELETE FROM user_group_memberships WHERE group_id = ?', [req.params.id]);
        const result = await req.db.run('DELETE FROM user_groups WHERE id = ?', [req.params.id]);
        if (!result.changes) return res.status(404).json({ message: 'Group not found' });
        res.json({ message: 'Group deleted successfully' });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// Bulk operations
export const bulkUpdateUsers = async (req, res) => {
    const { updates } = req.body; // updates: array of {id, field, value}
    if (!Array.isArray(updates) || !updates.length) return res.status(400).json({ message: 'Send the changes as a list.' });
    
    try {
        const results = [];
        
        for (const update of updates) {
            const { id, field, value } = update || {};
            
            const allowedFields = ['role', 'department', 'position', 'account_status'];
            if (!allowedFields.includes(field)) {
                results.push({ id, success: false, error: 'Invalid field' });
                continue;
            }
            if (field === 'role' || field === 'account_status') {
                const target = await req.db.get('SELECT id, role, account_status FROM users WHERE id = ?', [id]);
                if (!target) { results.push({ id, success: false, error: 'User not found' }); continue; }
                const denied = await checkUserChange(req.db, req.user, target,
                    field === 'role' ? { role: value } : { status: value });
                if (denied) { results.push({ id, success: false, error: denied }); continue; }
            }
            
            const saved = await req.db.run(`UPDATE users SET ${field}=?, updated_at=CURRENT_TIMESTAMP WHERE id=?`, [value, id]);
            results.push(saved.changes ? { id, success: true } : { id, success: false, error: 'User not found' });
        }
        
        res.json({ message: 'Bulk update completed', results });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// Access Logs
export const getAccessLogs = async (req, res) => {
    try {
        const { user_id, action, date_from, date_to, limit = 100 } = req.query;
        
        let query = `
            SELECT al.*, u.name as user_name, u.email as user_email
            FROM access_logs al
            LEFT JOIN users u ON al.user_id = u.id
        `;
        const params = [];
        const conditions = [];
        
        if (user_id) {
            conditions.push('al.user_id = ?');
            params.push(user_id);
        }
        
        if (action) {
            conditions.push('al.action LIKE ?');
            params.push(`%${action}%`);
        }
        
        if (date_from) {
            conditions.push('DATE(al.created_at) >= ?');
            params.push(date_from);
        }
        
        if (date_to) {
            conditions.push('DATE(al.created_at) <= ?');
            params.push(date_to);
        }
        
        if (conditions.length > 0) {
            query += ' WHERE ' + conditions.join(' AND ');
        }
        
        query += ' ORDER BY al.created_at DESC LIMIT ?';
        params.push(parseInt(limit));
        
        const logs = await req.db.all(query, params);
        res.json(logs);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// User Analytics
export const getUserAnalytics = async (req, res) => {
    try {
        const analytics = await req.db.all(`
            SELECT 
                COUNT(*) as total_users,
                COUNT(CASE WHEN role = 'admin' THEN 1 END) as admin_users,
                COUNT(CASE WHEN role = 'user' THEN 1 END) as regular_users,
                COUNT(CASE WHEN account_status = 'active' THEN 1 END) as active_users,
                COUNT(CASE WHEN account_status = 'suspended' THEN 1 END) as suspended_users,
                COUNT(CASE WHEN last_login >= date('now', '-7 days') THEN 1 END) as recently_active,
                COUNT(DISTINCT department) as total_departments
            FROM users
        `);
        
        const departmentBreakdown = await req.db.all(`
            SELECT department, COUNT(*) as count
            FROM users
            WHERE department IS NOT NULL AND department != ''
            GROUP BY department
            ORDER BY count DESC
        `);
        
        const roleBreakdown = await req.db.all(`
            SELECT role, COUNT(*) as count
            FROM users
            GROUP BY role
            ORDER BY count DESC
        `);
        
        const recentLogins = await req.db.all(`
            SELECT u.name, u.email, u.last_login
            FROM users u
            WHERE u.last_login IS NOT NULL
            ORDER BY u.last_login DESC
            LIMIT 10
        `);
        
        res.json({
            summary: analytics[0],
            departmentBreakdown,
            roleBreakdown,
            recentLogins
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};
