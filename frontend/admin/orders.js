// Orders Page Logic
// Note: API_BASE_URL and window.showToast are provided by admin-layout.js

let orders = [];
let ordersReadOnlyMode = false;
const apiBase = window.API_BASE_URL || window.__TECHTURF_API_BASE__ || 'http://localhost:5001/api';
const escHtml = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

async function loadOrders() {
    const token = localStorage.getItem('tt_token');
    try {
        const response = await fetch(`${apiBase}/orders`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });

        if (response.status === 401) {
            window.location.href = '/pages/login.html';
            return;
        }

        if (response.ok) {
            orders = await response.json();
            ordersReadOnlyMode = false;
            renderOrders();
            return;
        }

        if (response.status === 403) {
            const ownOrdersResponse = await fetch(`${apiBase}/orders/myorders`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });

            if (ownOrdersResponse.status === 401) {
                window.location.href = '/pages/login.html';
                return;
            }

            if (!ownOrdersResponse.ok) {
                throw new Error(`HTTP ${ownOrdersResponse.status}: Failed to fetch orders`);
            }

            orders = await ownOrdersResponse.json();
            ordersReadOnlyMode = true;
            renderOrders();
            window.showToast('Read-only mode: showing your orders only', 'info');
            return;
        }

        throw new Error(`HTTP ${response.status}: Failed to fetch orders`);
    } catch (error) {
        console.error('Error loading orders:', error);
        window.showToast('Failed to load orders', 'error');
    }
}

function renderOrders() {
    const tbody = document.getElementById('orders-tbody');
    if (!tbody) return;

    if (orders.length === 0) {
        tbody.innerHTML = '<tr><td colspan="6" class="p-4 text-center text-gray-500">No orders found.</td></tr>';
        return;
    }

    tbody.innerHTML = orders.map(order => {
        const statusColors = {
            Pending: 'bg-yellow-500/10 text-yellow-500',
            Processing: 'bg-blue-500/10 text-blue-500',
            Shipped: 'bg-indigo-500/10 text-indigo-500',
            Delivered: 'bg-green-500/10 text-green-500',
            Cancelled: 'bg-red-500/10 text-red-500'
        };

        const displayStatus = order.status || (order.isDelivered ? 'Delivered' : 'Pending');
        const totalPrice = Number(order.totalPrice || 0);
        const customerName = order.userName || order.user?.name || 'Guest';
        const customerEmail = order.userEmail || order.user?.email || 'N/A';
        const actionHtml = ordersReadOnlyMode
            ? '<span class="text-gray-500 text-xs">Read-only</span>'
            : '<button onclick="viewOrder(\'' + order.id + '\')" class="text-blue-400 hover:text-blue-300 text-sm font-medium">View Details</button>';
        return `
            <tr class="hover:bg-gray-700/30 transition-colors">
                <td class="p-4 font-mono text-gray-300 whitespace-nowrap">${escHtml(order.orderCode || '#' + String(order.id).padStart(6, '0'))}</td>
                <td class="p-4">
                    <div class="font-medium">${escHtml(customerName)}</div>
                    <div class="text-xs text-gray-500">${escHtml(customerEmail)}</div>
                </td>
                <td class="p-4 text-gray-400">${new Date(order.created_at).toLocaleDateString()}</td>
                <td class="p-4 font-bold">₹${totalPrice.toFixed(2)}</td>
                <td class="p-4">
                    <span class="px-3 py-1 text-xs font-semibold rounded-full ${statusColors[displayStatus] || statusColors['Pending']}">
                        ${escHtml(displayStatus)}
                    </span>
                </td>
                <td class="p-4 text-right space-x-2">
                    ${actionHtml}
                    <!-- Status update dropdown/modal action would go here -->
                </td>
            </tr>
        `;
    }).join('');
}

async function updateOrderStatus(orderId, newStatus) {
    const token = localStorage.getItem('tt_token');
    try {
        const response = await fetch(`${apiBase}/orders/${orderId}/status`, {
            method: 'PUT',
            headers: {
                'Authorization': `Bearer ${token}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ status: newStatus })
        });
        if (response.ok) {
            window.showToast('Order status updated', 'success');
            loadOrders();
        } else {
            // Improved Error Handling: Parse server response for specific message
            try {
                const errorData = await response.json();
                window.showToast(errorData.message || 'Error updating order status', 'error');
            } catch (e) {
                window.showToast('Error updating order status (Unknown response format)', 'error');
            }
        }
    } catch (error) {
        console.error('Network error updating order:', error);
        window.showToast('Network error updating order', 'error');
    }
}

let currentViewingOrderId = null;

function exportOrders() {
    if (!Array.isArray(orders) || orders.length === 0) {
        window.showToast('No orders to export', 'info');
        return;
    }

    const rows = [
        ['Order ID', 'Customer', 'Email', 'Date', 'Total', 'Status', 'Payment Method'],
        ...orders.map(order => [
            String(order.orderCode || order.id || ''),
            String(order.userName || 'Guest'),
            String(order.userEmail || 'N/A'),
            String(order.created_at || ''),
            String(Number(order.totalPrice || 0).toFixed(2)),
            String(order.status || (order.isDelivered ? 'Delivered' : 'Pending')),
            String(order.paymentMethod || 'COD')
        ])
    ];

    const csv = rows.map(row => row.map(value => `"${String(value).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `tech-turf-orders-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    window.showToast('Orders exported successfully', 'success');
}

function viewOrder(orderId) {
    const order = orders.find(o => String(o.id) === String(orderId));
    if (!order) return;

    currentViewingOrderId = orderId;

    // Set Basic Info
    document.getElementById('modal-order-id').textContent = `Order ${order.orderCode || '#' + String(order.id).padStart(6, '0')}`;
    document.getElementById('modal-order-date').textContent = new Date(order.created_at).toLocaleString();
    document.getElementById('modal-customer-name').textContent = order.userName || 'Guest';
    document.getElementById('modal-customer-email').textContent = order.userEmail || 'N/A';
    const displayStatus = order.status || (order.isDelivered ? 'Delivered' : 'Pending');
    document.getElementById('modal-total-price').textContent = `₹${Number(order.totalPrice || 0).toFixed(2)}`;
    document.getElementById('modal-status-select').value = displayStatus;
    renderCancelState(order);

    // Render Items
    const itemsContainer = document.getElementById('modal-order-items');
    if (order.orderItems && order.orderItems.length > 0) {
        itemsContainer.innerHTML = order.orderItems.map(item => `
            <div class="flex items-center justify-between p-3 bg-gray-700/20 rounded-xl border border-white/5">
                <div class="flex items-center gap-4">
                    <div class="w-12 h-12 rounded-lg bg-gray-800 overflow-hidden">
                        <img src="${escHtml(item.image || item.imageUrl || '/public/images/space-bg.webp')}" class="w-full h-full object-cover">
                    </div>
                    <div>
                        <p class="font-bold text-white">${escHtml(item.name)}</p>
                        <p class="text-xs text-gray-400">Qty: ${escHtml(item.qty || item.quantity || 1)}</p>
                    </div>
                </div>
                <p class="font-mono text-orange-400">₹${(Number(item.price || 0) * (item.qty || item.quantity || 1)).toFixed(2)}</p>
            </div>
        `).join('');
    } else {
        itemsContainer.innerHTML = '<p class="text-gray-500 text-sm">No items found in this order.</p>';
    }

    // Show Modal
    const modal = document.getElementById('order-modal');
    modal.classList.remove('hidden');

    if (window.lucide) lucide.createIcons();
}

function closeOrderModal() {
    document.getElementById('order-modal').classList.add('hidden');
    currentViewingOrderId = null;
}

function handleStatusChange(event) {
    if (currentViewingOrderId) {
        updateOrderStatus(currentViewingOrderId, event.target.value);
    }
}

// ---------- Cancel order ----------
function renderCancelState(order) {
    const status = order.status || (order.isDelivered ? 'Delivered' : 'Pending');
    const cancelled = status === 'Cancelled';
    const delivered = status === 'Delivered' || Number(order.isDelivered) === 1;

    document.getElementById('modal-status-select').disabled = cancelled;
    document.getElementById('modal-cancelled-info').classList.toggle('hidden', !cancelled);
    document.getElementById('modal-cancel-actions').classList.toggle('hidden', cancelled);
    document.getElementById('modal-cancel-btn').classList.remove('hidden');
    document.getElementById('modal-cancel-btn').disabled = delivered;
    document.getElementById('modal-cancel-btn').classList.toggle('opacity-40', delivered);
    document.getElementById('modal-cancel-btn').classList.toggle('cursor-not-allowed', delivered);
    document.getElementById('modal-cancel-blocked').classList.toggle('hidden', !delivered);
    document.getElementById('modal-cancel-confirm').classList.add('hidden');
    document.getElementById('modal-cancel-reason-input').value = '';

    if (cancelled) {
        document.getElementById('modal-cancelled-at').textContent = order.cancelledAt
            ? new Date(String(order.cancelledAt).replace(' ', 'T') + 'Z').toLocaleString() : '';
        document.getElementById('modal-cancel-reason').textContent = order.cancelReason
            ? `Reason: ${order.cancelReason}` : 'No reason given.';
    }
}

function openCancelConfirm() {
    document.getElementById('modal-cancel-btn').classList.add('hidden');
    document.getElementById('modal-cancel-confirm').classList.remove('hidden');
    document.getElementById('modal-cancel-reason-input').focus();
}

function closeCancelConfirm() {
    document.getElementById('modal-cancel-confirm').classList.add('hidden');
    document.getElementById('modal-cancel-btn').classList.remove('hidden');
}

async function confirmCancelOrder() {
    if (!currentViewingOrderId) return;
    const submit = document.getElementById('modal-cancel-submit');
    const reason = document.getElementById('modal-cancel-reason-input').value.trim();
    submit.disabled = true;
    submit.textContent = 'Cancelling...';
    try {
        const response = await fetch(`${apiBase}/orders/${currentViewingOrderId}/cancel`, {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${localStorage.getItem('tt_token')}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ reason })
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
            window.showToast(data.message || 'Could not cancel the order', 'error');
            return;
        }
        // Update the open popup and the list in place.
        const i = orders.findIndex(o => String(o.id) === String(currentViewingOrderId));
        if (i !== -1) orders[i] = { ...orders[i], ...data };
        document.getElementById('modal-status-select').value = 'Cancelled';
        renderCancelState(orders[i] || data);
        renderOrders();
        if (window.lucide) lucide.createIcons();
        window.showToast('Order cancelled', 'success');
    } catch (error) {
        console.error('Network error cancelling order:', error);
        window.showToast('Network error cancelling order', 'error');
    } finally {
        submit.disabled = false;
        submit.textContent = 'Yes, cancel order';
    }
}

document.addEventListener('DOMContentLoaded', loadOrders);
