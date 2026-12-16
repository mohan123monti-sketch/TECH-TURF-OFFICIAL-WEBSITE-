// Reports & Analytics page: summary numbers, four charts and CSV downloads.
// Data comes from the admin analytics API (backend/controllers/analytics-controller.js).

const REPORT_HISTORY_KEY = 'tt_admin_reports';
const PERIOD_LABELS = { '7d': 'Last 7 days', '30d': 'Last 30 days', '90d': 'Last 90 days', '1y': 'Last year' };
const TYPE_LABELS = { comprehensive: 'Comprehensive', sales: 'Sales', inventory: 'Inventory', users: 'User activity', financial: 'Financial' };
const charts = {};

const inr = (n) => `INR ${Math.round(Number(n) || 0).toLocaleString('en-IN')}`;
const num = (n) => Number(n) || 0;
const currentPeriod = () => document.getElementById('report-period')?.value || '30d';

// Everything one report needs, fetched together.
async function fetchReportData(period) {
    const q = `?period=${encodeURIComponent(period)}`;
    const [sales, inventory, users, financial] = await Promise.all([
        ttAdmin.api(`/admin/analytics/sales${q}`),
        ttAdmin.api('/admin/analytics/inventory'),
        ttAdmin.api(`/admin/analytics/user-activity${q}`),
        ttAdmin.api(`/admin/analytics/financial${q}`)
    ]);
    return { sales, inventory, users, financial };
}

function drawChart(id, config) {
    const canvas = document.getElementById(id);
    if (!canvas || typeof Chart === 'undefined') return;
    charts[id]?.destroy();
    const grid = { color: 'rgba(255,255,255,0.06)' };
    const ticks = { color: 'rgba(255,255,255,0.55)' };
    const scales = config.type === 'doughnut' ? undefined : { x: { grid, ticks }, y: { grid, ticks, beginAtZero: true } };
    charts[id] = new Chart(canvas, {
        ...config,
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { display: config.type === 'doughnut', labels: { color: 'rgba(255,255,255,0.7)' } } },
            scales
        }
    });
}

function showEmpty(id, text) {
    const canvas = document.getElementById(id);
    if (!canvas) return;
    charts[id]?.destroy();
    delete charts[id];
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.font = '13px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(text, canvas.width / 2, canvas.height / 2);
}

function renderStats({ sales, financial }) {
    const m = financial.revenueMetrics || {};
    const orders = num(m.total_orders);
    const delivered = (sales.statusBreakdown || []).filter(s => s.status === 'Delivered').reduce((a, s) => a + num(s.count), 0);
    document.getElementById('stat-revenue').textContent = inr(m.total_revenue);
    document.getElementById('stat-orders').textContent = orders.toLocaleString('en-IN');
    document.getElementById('stat-avg-order').textContent = inr(m.avg_order_value);
    document.getElementById('stat-conversion').textContent = orders ? `${Math.round((delivered / orders) * 100)}%` : '0%';
}

function renderCharts({ sales, inventory, users, financial }) {
    const salesRows = [...(sales.salesData || [])].reverse();
    if (salesRows.length) {
        drawChart('sales-chart', {
            type: 'line',
            data: { labels: salesRows.map(r => r.period), datasets: [{ label: 'Revenue', data: salesRows.map(r => num(r.revenue)), borderColor: '#F26522', backgroundColor: 'rgba(242,101,34,0.15)', fill: true, tension: 0.3 }] }
        });
    } else showEmpty('sales-chart', 'No orders in this period');

    const stock = { 'In Stock': 0, 'Low Stock': 0, 'Out of Stock': 0 };
    (inventory.inventoryData || []).forEach(p => { stock[p.stock_status] = (stock[p.stock_status] || 0) + 1; });
    if ((inventory.inventoryData || []).length) {
        drawChart('inventory-chart', {
            type: 'doughnut',
            data: { labels: Object.keys(stock), datasets: [{ data: Object.values(stock), backgroundColor: ['#22c55e', '#f59e0b', '#ef4444'], borderWidth: 0 }] }
        });
    } else showEmpty('inventory-chart', 'No products yet');

    const newUsers = [...(users.newUsers || [])].reverse();
    if (newUsers.length) {
        drawChart('users-chart', {
            type: 'bar',
            data: { labels: newUsers.map(r => r.date), datasets: [{ label: 'New users', data: newUsers.map(r => num(r.new_users)), backgroundColor: '#3b82f6' }] }
        });
    } else showEmpty('users-chart', 'No new users in this period');

    const monthly = [...(financial.monthlyRevenue || [])].reverse();
    if (monthly.length) {
        drawChart('financial-chart', {
            type: 'bar',
            data: { labels: monthly.map(r => r.month), datasets: [{ label: 'Revenue', data: monthly.map(r => num(r.revenue)), backgroundColor: '#a855f7' }] }
        });
    } else showEmpty('financial-chart', 'No revenue in the last 12 months');
}

async function loadReports() {
    try {
        const data = await fetchReportData(currentPeriod());
        renderStats(data);
        renderCharts(data);
    } catch (error) {
        window.showToast?.(`Could not load reports: ${error.message}`, 'error');
    }
}

// ---------- CSV downloads ----------
const col = (label, key) => ({ label, value: r => r[key] });

function reportTables(type, data) {
    const { sales, inventory, users, financial } = data;
    switch (type) {
        case 'sales':
            return {
                columns: [col('Day', 'period'), col('Orders', 'orders_count'), col('Revenue (INR)', 'revenue'), col('Average order (INR)', 'avg_order_value'), col('Delivered', 'delivered_orders')],
                rows: sales.salesData || []
            };
        case 'inventory':
            return {
                columns: [col('Product', 'name'), col('SKU', 'sku'), col('Category', 'category'), col('Price (INR)', 'price'), col('Stock', 'stock'), col('Low-stock level', 'low_stock_threshold'), col('Status', 'stock_status')],
                rows: inventory.inventoryData || []
            };
        case 'users': {
            const byDate = {};
            (users.newUsers || []).forEach(r => { (byDate[r.date] ||= { date: r.date }).new_users = r.new_users; });
            (users.userActivity || []).forEach(r => { (byDate[r.date] ||= { date: r.date }).active_users = r.active_users; });
            return {
                columns: [col('Date', 'date'), col('New users', 'new_users'), col('Users who logged in', 'active_users')],
                rows: Object.values(byDate).sort((a, b) => String(b.date).localeCompare(String(a.date)))
            };
        }
        case 'financial':
            return {
                columns: [col('Month', 'month'), col('Orders', 'orders'), col('Revenue (INR)', 'revenue')],
                rows: financial.monthlyRevenue || []
            };
        default: { // comprehensive: one row per figure
            const m = financial.revenueMetrics || {};
            const v = inventory.valuation || {};
            const rows = [
                ['Sales', 'Total revenue (INR)', m.total_revenue],
                ['Sales', 'Orders', m.total_orders],
                ['Sales', 'Average order (INR)', m.avg_order_value],
                ['Sales', 'Highest order (INR)', m.highest_order],
                ...(sales.statusBreakdown || []).map(s => ['Orders by status', s.status, s.count]),
                ['Inventory', 'Active products', v.total_products],
                ['Inventory', 'Stock value (INR)', v.total_value],
                ...(inventory.categoryBreakdown || []).map(c => ['Stock by category', c.category || 'Uncategorised', c.total_stock]),
                ...(users.roleDistribution || []).map(r => ['Users by role', r.role, r.count]),
                ...(financial.topCustomers || []).map(c => ['Top customers (INR spent)', c.name || c.email, c.total_spent]),
                ...(financial.profitAnalysis || []).map(c => ['Revenue by category (INR)', c.category || 'Uncategorised', c.revenue])
            ].map(([section, item, value]) => ({ section, item, value: value ?? 0 }));
            return { columns: [col('Section', 'section'), col('Item', 'item'), col('Value', 'value')], rows };
        }
    }
}

function rememberReport(type, period) {
    let list = [];
    try { list = JSON.parse(localStorage.getItem(REPORT_HISTORY_KEY) || '[]') || []; } catch { list = []; }
    list.unshift({ type, period, generated: new Date().toISOString() });
    localStorage.setItem(REPORT_HISTORY_KEY, JSON.stringify(list.slice(0, 20)));
    renderHistory();
}

async function downloadReport(type, period) {
    try {
        const data = await fetchReportData(period);
        const { columns, rows } = reportTables(type, data);
        const stamp = new Date().toISOString().slice(0, 10);
        ttAdmin.downloadCsv(`tech-turf-${type}-report-${period}-${stamp}.csv`, columns, rows);
        rememberReport(type, period);
        window.showToast?.(`${TYPE_LABELS[type] || type} report downloaded`, 'success');
    } catch (error) {
        window.showToast?.(`Could not build the report: ${error.message}`, 'error');
    }
}

function renderHistory() {
    const tbody = document.getElementById('reports-tbody');
    if (!tbody) return;
    let list = [];
    try { list = JSON.parse(localStorage.getItem(REPORT_HISTORY_KEY) || '[]') || []; } catch { list = []; }
    if (!list.length) {
        tbody.innerHTML = '<tr><td colspan="6" class="p-6 text-center text-white/40">No reports yet. Use "Generate Report" or the download buttons above.</td></tr>';
        return;
    }
    const esc = ttAdmin.esc;
    tbody.innerHTML = list.map((r, i) => `
        <tr>
            <td class="p-4 font-bold">${esc(TYPE_LABELS[r.type] || r.type)} report</td>
            <td class="p-4 text-white/60">CSV</td>
            <td class="p-4 text-white/60">${esc(PERIOD_LABELS[r.period] || r.period)}</td>
            <td class="p-4 text-white/60">${esc(ttAdmin.date(r.generated, true))}</td>
            <td class="p-4"><span class="text-emerald-400 text-xs font-bold">Downloaded</span></td>
            <td class="p-4 text-right"><button type="button" data-again="${i}" class="text-blue-400 hover:text-blue-300 text-xs font-bold">Download again</button></td>
        </tr>`).join('');
    tbody.querySelectorAll('[data-again]').forEach(btn => btn.addEventListener('click', () => {
        const r = list[Number(btn.dataset.again)];
        downloadReport(r.type, r.period);
    }));
}

// ---------- Handlers used by the page's onclick attributes ----------
window.loadReports = loadReports;
window.exportReport = (type) => downloadReport(type, currentPeriod());
window.generateReport = () => {
    document.getElementById('report-date-range').value = currentPeriod();
    document.getElementById('report-modal').classList.remove('hidden');
};
window.closeReportModal = () => document.getElementById('report-modal').classList.add('hidden');

document.addEventListener('DOMContentLoaded', () => {
    document.getElementById('report-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const type = document.getElementById('report-type').value;
        const period = document.getElementById('report-date-range').value;
        window.closeReportModal();
        downloadReport(type, period);
    });
    renderHistory();
    loadReports();
});
