// System Settings Management JavaScript
let settings = {};

const apiBase = window.API_BASE_URL || window.__TECHTURF_API_BASE__ || 'http://localhost:5001/api';

const el = (id) => document.getElementById(id);

/** Calls the system settings part of the API. Throws an Error with the server's message when it says no. */
async function settingsApi(path = '', { method = 'GET', body } = {}) {
    const response = await fetch(`${apiBase}/admin/system-settings${path}`, {
        method,
        headers: {
            'Authorization': `Bearer ${localStorage.getItem('tt_token')}`,
            ...(body ? { 'Content-Type': 'application/json' } : {})
        },
        body: body ? JSON.stringify(body) : undefined
    });
    if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.message || `The server answered with an error (${response.status}).`);
    }
    return response;
}

// Initialize
document.addEventListener('DOMContentLoaded', () => {
    // An older version of this page kept the whole form here, email password included.
    localStorage.removeItem('system-settings');
    loadSettings();
    loadHealth();
    checkCRMStatus();
});

// Load Settings
async function loadSettings() {
    if (!localStorage.getItem('tt_token')) return;
    
    try {
        settings = await (await settingsApi()).json();
        populateSettingsForm();
        
        // Load CRM settings
        const crmSettings = localStorage.getItem('crm-settings');
        if (crmSettings) {
            const crmConfig = JSON.parse(crmSettings);
            document.getElementById('crm-url').value = crmConfig.url || 'http://localhost:3100';
            document.getElementById('crm-api-key').value = crmConfig.apiKey || '';
        }
        
    } catch (error) {
        console.error('Error loading settings:', error);
        window.showToast('Failed to load settings', 'error');
    }
}

// Populate Settings Form
function populateSettingsForm() {
    const { email, backup, api, security } = settings;
    
    // Set in backend/.env, shown here only
    el('email-server').textContent = `${email.smtpServer}, port ${email.smtpPort}`;
    el('email-account').textContent = email.username || 'Not set';
    el('email-state').textContent = email.configured ? 'Set up' : 'Not set up: no emails are sent';
    el('api-origins').textContent = api.corsOrigins.join(', ') || 'Any (nothing set)';
    el('api-workspace').textContent = api.workspaceLink ? 'On' : 'Off';
    
    // Backup settings
    el('auto-backup').checked = backup.autoBackup;
    el('backup-frequency').value = backup.frequency;
    el('backup-retention').value = backup.retention;
    el('backup-location').textContent = backup.location;
    el('backup-last').textContent = backup.lastBackup ? new Date(backup.lastBackup).toLocaleString() : 'None yet';
    
    // Security settings
    el('require-2fa').checked = security.require2FA;
    el('password-policy').value = security.passwordPolicy;
    el('session-timeout').value = security.sessionHours;
    el('allowed-ips').value = security.allowedIPs.join(', ');
    el('your-ip').textContent = security.yourIp;
}

// System Health
async function loadHealth() {
    const show = (id, text, state) => {
        const color = { Normal: 'green', Warning: 'yellow', Critical: 'red' }[state] || 'gray';
        el(id).textContent = text;
        el(id).className = `px-2 py-1 text-xs font-semibold rounded-full bg-${color}-500/10 text-${color}-500`;
    };
    try {
        const health = await (await settingsApi('/health')).json();
        show('health-server', health.server, 'Normal');
        show('health-database', health.database, health.database === 'Connected' ? 'Normal' : 'Critical');
        show('health-api', health.api, 'Normal');
        for (const part of ['storage', 'memory']) {
            const { usage, status } = health[part];
            show(`health-${part}`, usage === null ? 'Unknown' : `${usage}% Used`, status);
        }
    } catch (error) {
        console.error('Error loading system health:', error);
        for (const part of ['server', 'database', 'api', 'storage', 'memory']) show(`health-${part}`, 'Unknown');
    }
}

// Save Settings
async function saveSettings() {
    const response = await settingsApi('', {
        method: 'PUT',
        body: {
            backup: {
                autoBackup: el('auto-backup').checked,
                frequency: el('backup-frequency').value,
                retention: el('backup-retention').value
            },
            security: {
                require2FA: el('require-2fa').checked,
                passwordPolicy: el('password-policy').value,
                sessionHours: el('session-timeout').value,
                allowedIPs: el('allowed-ips').value
            }
        }
    });
    settings = await response.json();
    populateSettingsForm();
}

// Save All Settings
async function saveAllSettings() {
    // The CRM address and key are kept in this browser only
    localStorage.setItem('crm-settings', JSON.stringify({
        url: el('crm-url').value,
        apiKey: el('crm-api-key').value
    }));
    
    try {
        await saveSettings();
        window.showToast('Settings saved', 'success');
    } catch (error) {
        console.error('Error saving settings:', error);
        window.showToast(error.message || 'The settings were not saved', 'error');
    }
}

/** Runs one of the page's buttons and shows the server's own answer. */
async function runAction(path, failure, method = 'POST') {
    try {
        const result = await (await settingsApi(path, { method })).json();
        window.showToast(result.message, 'success');
        return result;
    } catch (error) {
        console.error(`${failure}:`, error);
        window.showToast(error.message || failure, 'error');
        return null;
    }
}

// Test Email Configuration
async function testEmailConfig() {
    window.showToast('Checking the mail server...', 'info');
    await runAction('/test-email', 'Email test failed');
}

// Create Backup
async function createBackup() {
    if (await runAction('/create-backup', 'Backup creation failed')) {
        el('backup-last').textContent = new Date().toLocaleString();
    }
}

// Clear Cache
async function clearCache() {
    if ('caches' in window) {
        const cacheNames = await caches.keys();
        await Promise.all(cacheNames.map(name => caches.delete(name)));
    }
    await runAction('/clear-cache', 'Failed to clear cache');
}

// Restart System
async function restartSystem() {
    if (!confirm('Are you sure you want to restart the system? This will temporarily interrupt service.')) return;
    
    if (await runAction('/restart-system', 'System restart failed')) {
        setTimeout(() => window.location.reload(), 8000);
    }
}

// Export Logs
async function exportLogs() {
    try {
        const blob = await (await settingsApi('/export-logs')).blob();
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `system-logs-${new Date().toISOString().split('T')[0]}.log`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
        window.showToast('Logs exported successfully', 'success');
    } catch (error) {
        console.error('Error exporting logs:', error);
        window.showToast(error.message || 'Log export failed', 'error');
    }
}

// CRM Functions
async function checkCRMStatus() {
    const crmUrl = document.getElementById('crm-url')?.value || 'http://localhost:3100';
    const statusElement = document.getElementById('crm-status');
    
    if (!statusElement) return;
    
    try {
        // Try to connect to CRM
        const response = await fetch(`${crmUrl}/health`, {
            method: 'GET',
            timeout: 5000
        });
        
        if (response.ok) {
            statusElement.textContent = 'Connected';
            statusElement.className = 'px-2 py-1 text-xs font-semibold rounded-full bg-green-500/10 text-green-500';
        } else {
            statusElement.textContent = 'Error';
            statusElement.className = 'px-2 py-1 text-xs font-semibold rounded-full bg-red-500/10 text-red-500';
        }
    } catch (error) {
        statusElement.textContent = 'Offline';
        statusElement.className = 'px-2 py-1 text-xs font-semibold rounded-full bg-gray-500/10 text-gray-500';
    }
}

async function testCRMConnection() {
    const crmUrl = document.getElementById('crm-url').value;
    const apiKey = document.getElementById('crm-api-key').value;
    
    if (!crmUrl) {
        window.showToast('Please enter CRM URL', 'warning');
        return;
    }
    
    try {
        // Test connection to CRM
        const response = await fetch(`${crmUrl}/api/health`, {
            method: 'GET',
            headers: apiKey ? { 'Authorization': `Bearer ${apiKey}` } : {},
            timeout: 5000
        });
        
        if (response.ok) {
            window.showToast('CRM connection successful', 'success');
            checkCRMStatus();
        } else {
            window.showToast('CRM connection failed. Check URL and API key.', 'error');
        }
    } catch (error) {
        console.error('CRM connection error:', error);
        window.showToast('CRM is not accessible. Check if it\'s running.', 'error');
    }
}

function openCRM() {
    const crmUrl = document.getElementById('crm-url').value || 'http://localhost:3100';
    
    // Open CRM in new tab
    window.open(crmUrl, '_blank');
    
    // Also update the sidebar CRM link
    const crmLink = document.querySelector('a[href="http://localhost:3100"]');
    if (crmLink) {
        crmLink.href = crmUrl;
    }
    
    window.showToast('Opening CRM...', 'info');
}
