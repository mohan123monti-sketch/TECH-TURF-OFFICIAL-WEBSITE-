/**
 * Shared handler for website enquiry/application forms.
 *
 * Usage: <form data-site-form="service|internship|career" data-success="...">
 *   - Fields named first-name, last-name, email, subject, message map to the
 *     /forms/submit payload directly.
 *   - Every other named field is appended to the message as "Label: value",
 *     using the field's data-label or its <label> text.
 *   - A hidden field named "website" is a honeypot: bots fill it, people don't.
 *
 * Submissions are stored by the backend as tickets (see /forms/submit), so they
 * show up in the admin Form Submissions inbox. Each extra answer is also sent
 * separately as `fields` so the inbox can show it as its own line.
 */
(function () {
    const CORE_FIELDS = new Set(['first-name', 'last-name', 'email', 'subject', 'message', 'website']);

    function whenLayoutReady(cb) {
        if (typeof window.API_BASE_URL !== 'undefined' && typeof window.showMessage === 'function') cb();
        else setTimeout(() => whenLayoutReady(cb), 100);
    }

    function labelFor(form, field) {
        if (field.dataset.label) return field.dataset.label;
        const label = field.id && form.querySelector(`label[for="${field.id}"]`);
        return (label ? label.textContent : field.name).replace(/\s+/g, ' ').replace(/\*/g, '').trim();
    }

    function buildPayload(form) {
        const formType = form.dataset.siteForm;
        const data = new FormData(form);
        const get = (name) => (data.get(name) || '').toString().trim();

        const extras = [];
        const fields = [];
        const seen = new Set();
        form.querySelectorAll('[name]').forEach(field => {
            const name = field.name;
            if (CORE_FIELDS.has(name) || seen.has(name)) return;
            seen.add(name);
            // For <select>, send the readable option text rather than its id-style value.
            const values = field.tagName === 'SELECT'
                ? [...field.selectedOptions].filter(o => o.value).map(o => o.text.trim())
                : data.getAll(name).map(v => v.toString().trim()).filter(Boolean);
            if (!values.length) return;
            extras.push(`${labelFor(form, field)}: ${values.join(', ')}`);
            if (name !== 'phone') fields.push({ label: labelFor(form, field), value: values.join(', ') });
        });

        const message = [get('message'), extras.length ? extras.join('\n') : ''].filter(Boolean).join('\n\n');
        const subject = get('subject') || form.dataset.subject || `${formType} submission`;

        return {
            formType,
            firstName: get('first-name'),
            lastName: get('last-name'),
            email: get('email'),
            phone: get('phone'),
            subject,
            message,
            fields: get('message') ? [...fields, { label: 'Message', value: get('message') }] : fields,
            // Spam checks done again on the server: the hidden trap field, and how long the form took to fill in.
            website: get('website'),
            _elapsed: Date.now() - (Number(form.dataset.ttStarted) || Date.now())
        };
    }

    function initForm(form) {
        form.dataset.ttStarted = String(Date.now());
        const button = form.querySelector('[type="submit"]');
        const buttonHTML = button ? button.innerHTML : '';

        form.addEventListener('submit', async (e) => {
            e.preventDefault();
            if (!form.reportValidity()) return;

            // Honeypot: silently pretend success for bots.
            const trap = form.querySelector('[name="website"]');
            if (trap && trap.value) { form.reset(); return; }

            if (button) {
                button.disabled = true;
                button.innerHTML = '<i data-lucide="loader" class="animate-spin w-5 h-5 mx-auto"></i>';
                if (window.lucide) lucide.createIcons();
            }

            try {
                const response = await fetch(`${window.API_BASE_URL}/forms/submit`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(buildPayload(form))
                });
                const result = await response.json().catch(() => ({}));
                if (!response.ok) throw new Error(result.message || 'Submission failed. Please try again.');

                form.reset();
                // data-success-modal="<id>" shows a page's own confirmation modal instead of a toast.
                const modal = form.dataset.successModal && document.getElementById(form.dataset.successModal);
                if (modal) {
                    modal.dispatchEvent(new CustomEvent('tt:open'));
                } else {
                    window.showMessage('success', form.dataset.success || 'Thank you! We will get back to you soon.');
                }
            } catch (err) {
                const msg = err instanceof TypeError
                    ? 'Could not reach the server. Please try again in a moment.'
                    : err.message;
                window.showMessage('error', msg);
            } finally {
                if (button) {
                    button.disabled = false;
                    button.innerHTML = buttonHTML;
                    if (window.lucide) lucide.createIcons();
                }
            }
        });
    }

    /** Pre-select an option in a form's <select> and scroll to the form. */
    window.ttSelectAndScroll = function (selectId, value) {
        const select = document.getElementById(selectId);
        if (!select) return;
        if (value) select.value = value;
        const form = select.closest('form') || select;
        form.scrollIntoView({ behavior: 'smooth', block: 'start' });
        setTimeout(() => select.focus({ preventScroll: true }), 500);
    };

    window.addEventListener('load', () => {
        whenLayoutReady(() => {
            document.querySelectorAll('form[data-site-form]').forEach(initForm);

            // ?service=web-development (or ?domain=, ?role=, ?type=, ?subject=) pre-fills the matching field.
            const params = new URLSearchParams(window.location.search);
            document.querySelectorAll('[data-query-param]').forEach(field => {
                const v = params.get(field.dataset.queryParam);
                if (!v) return;
                if (field.tagName === 'SELECT') {
                    if ([...field.options].some(o => o.value === v)) field.value = v;
                } else {
                    field.value = v.slice(0, 200);
                }
            });
        });
    });
})();
