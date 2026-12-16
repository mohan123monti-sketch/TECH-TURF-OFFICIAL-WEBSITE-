const defaultApiBase = ((() => { const l = window.location, h = l.hostname; const dev = l.protocol === 'file:' || h === 'localhost' || h === '127.0.0.1' || h.endsWith('.local') || /^(10|192\.168|172\.(1[6-9]|2\d|3[01]))\./.test(h); return !dev || l.port === '5001' ? `${l.origin}/api` : `http://${h || 'localhost'}:5001/api`; })());

const API_BASE = (typeof window !== 'undefined' && window.API_BASE_URL)
    ? window.API_BASE_URL
    : defaultApiBase;

const apiRequest = async (endpoint, method = 'GET', body = null, token = null) => {
    const headers = {
        'Content-Type': 'application/json',
    };

    if (token) {
        headers['Authorization'] = `Bearer ${token}`;
    }

    const config = {
        method,
        headers,
    };

    if (body) {
        config.body = JSON.stringify(body);
    }

    try {
        const response = await fetch(`${API_BASE}${endpoint}`, config);
        let data = null;

        try {
            data = await response.json();
        } catch (parseError) {
            const text = await response.text();
            data = text ? { message: text } : null;
        }

        if (!response.ok) {
            throw new Error((data && data.message) || 'Something went wrong');
        }
        return data;
    } catch (error) {
        console.error('API Request Error:', error);
        throw error;
    }
};

export default apiRequest;
