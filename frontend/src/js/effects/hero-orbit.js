/*
 * Home page hero: turns the orbit rings around the Tech Turf logo in 3D.
 *
 * - The logo and rings sway gently on their own; hold and drag (mouse or touch)
 *   to turn them yourself. On release they spring back with a little wobble.
 * - Turning is limited to MAX_YAW / MAX_TILT. The logo and rings get their depth from
 *   stacked layers, which look solid only while you see them from the front: turned
 *   close to edge-on they break up into stripes, so the turn never goes that far.
 * - The rotation is written to the CSS variables --rx / --ry on the element;
 *   homepage-styles.css applies them to .orbit-stage.
 * - Pauses when the hero is off screen or the tab is hidden. With reduced motion
 *   there is no idle spin, but dragging still works.
 *
 * Markup (index.html): <div class="home-hero-visual" data-tt-orbit> ... <div class="orbit-stage"> ...
 */
(function () {
    'use strict';

    const host = document.querySelector('[data-tt-orbit]');
    if (!host) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const SWING = reducedMotion ? 0 : 32;   // degrees the emblem sways left/right when left alone
    const SWING_SECONDS = 7;                // one full sway (left, right and back)
    const REST_TILT = 14;                   // degrees it leans back when left alone
    const MAX_YAW = 52;                     // furthest it can turn left/right
    const MAX_TILT = 40;                    // furthest it can tip up/down
    const STIFFNESS = 26, DAMPING = 7;      // spring that pulls it back after a drag

    // ---- give the logo thickness: copies stacked one behind another ----
    const DEPTH_RATIO = 0.07; // logo thickness as a share of the emblem's width
    const LAYER_GAP = 1.2;    // px between copies (small enough that no gaps show edge-on)
    const front = host.querySelector('.mark');
    const wrap = host.querySelector('.mark-wrap');
    function buildDepth() {
        if (!front || !wrap) return;
        wrap.querySelectorAll('.mark-layer').forEach(el => el.remove());
        const depth = Math.round(Math.max(host.clientWidth, 200) * DEPTH_RATIO);
        const count = Math.max(6, Math.round(depth / LAYER_GAP));
        host.style.setProperty('--mark-depth', depth + 'px');
        const frag = document.createDocumentFragment();
        for (let i = 1; i <= count; i++) {
            const layer = front.cloneNode(false);
            layer.className = 'mark-layer';
            layer.removeAttribute('loading');
            const z = depth / 2 - (i / count) * depth;
            layer.style.setProperty('--z', z.toFixed(2) + 'px');
            // sides are darker; the back face is lighter again so it reads as a solid cap
            layer.style.setProperty('--shade', i === count ? '0.85' : (0.55 - 0.2 * (i / count)).toFixed(2));
            frag.appendChild(layer);
        }
        wrap.insertBefore(frag, front);
        buildRingDepth(depth);
    }

    // ---- give the orbit rings thickness too, thinner than the logo ----
    const RING_DEPTH_SHARE = 0.4; // ring thickness as a share of the logo's thickness
    const RING_LAYER_GAP = 0.6;   // px between ring copies: tight, so the band looks solid, not striped
    // Same colour as the ring, darkened by `k` (0..1), always fully opaque.
    function shade(color, k) {
        const m = color.match(/\d+(\.\d+)?/g) || [255, 255, 255];
        return `rgb(${Math.round(m[0] * k)}, ${Math.round(m[1] * k)}, ${Math.round(m[2] * k)})`;
    }
    function buildRingDepth(logoDepth) {
        host.querySelectorAll('.ring-layer').forEach(el => el.remove());
        const depth = Math.max(4, Math.round(logoDepth * RING_DEPTH_SHARE));
        const count = Math.max(4, Math.round(depth / RING_LAYER_GAP));
        const size = host.clientWidth || 1;
        const pct = (px) => (parseFloat(px) / size * 100).toFixed(3) + '%'; // stays right when the hero resizes
        host.querySelectorAll('.orbit-stage > .ring').forEach(ring => {
            const cs = getComputedStyle(ring);
            const frag = document.createDocumentFragment();
            for (let i = 0; i <= count; i++) {
                const z = depth / 2 - (i / count) * depth;
                if (Math.abs(z) < 0.3) continue; // the real ring (with its planet) sits at z = 0
                const layer = document.createElement('div');
                layer.className = 'ring-layer';
                layer.style.inset = `${pct(cs.top)} ${pct(cs.right)} ${pct(cs.bottom)} ${pct(cs.left)}`;
                layer.style.setProperty('--z', z.toFixed(2) + 'px');
                // the two outer edges keep the ring's colour; the inside of the band is a
                // slightly darker shade of it, so the band reads as a solid 3D surface
                layer.style.borderColor = (i === 0 || i === count) ? cs.borderTopColor : shade(cs.borderTopColor, 0.72);
                frag.appendChild(layer);
            }
            ring.after(frag);
        });
    }
    buildDepth();
    if ('ResizeObserver' in window) {
        let lastW = host.clientWidth;
        new ResizeObserver(() => { if (Math.abs(host.clientWidth - lastW) > 20) { lastW = host.clientWidth; buildDepth(); } }).observe(host);
    }

    let ry = 0, rx = REST_TILT;   // current angles (degrees)
    let vy = 0, vx = 0;           // angular speed (degrees per second)
    let clock = 0;                // drives the idle sway
    let dragging = false, lastX = 0, lastY = 0, lastMoveT = 0;

    // Past the limit the drag still moves a little (rubber band) but never reaches edge-on.
    function soft(v, max) {
        const a = Math.abs(v);
        if (a <= max) return v;
        return Math.sign(v) * (max + (1 - Math.exp(-(a - max) / 12)) * 6);
    }
    function apply() {
        host.style.setProperty('--ry', soft(ry, MAX_YAW).toFixed(2) + 'deg');
        host.style.setProperty('--rx', soft(rx, MAX_TILT).toFixed(2) + 'deg');
    }
    const clamp = (v, max) => Math.max(-max, Math.min(max, v));

    // ---- animation loop ----
    let raf = 0, last = 0, visible = true;
    function frame(t) {
        raf = 0;
        const dt = last ? Math.min((t - last) / 1000, 0.05) : 0;
        last = t;
        if (!dragging) {
            clock += dt;
            const targetY = SWING * Math.sin((clock / SWING_SECONDS) * Math.PI * 2);
            // spring toward the idle pose (gives a soft wobble after a throw)
            vy += (STIFFNESS * (targetY - ry) - DAMPING * vy) * dt;
            vx += (STIFFNESS * (REST_TILT - rx) - DAMPING * vx) * dt;
            ry = clamp(ry + vy * dt, MAX_YAW);
            rx = clamp(rx + vx * dt, MAX_TILT);
            if (Math.abs(ry) >= MAX_YAW) vy *= -0.4; // bounce off the limit
            if (Math.abs(rx) >= MAX_TILT) vx *= -0.4;
        }
        apply();
        if (shouldAnimate()) raf = requestAnimationFrame(frame);
        else last = 0;
    }
    function shouldAnimate() {
        if (!visible || document.hidden) return false;
        if (dragging || !reducedMotion) return true;
        return Math.abs(vy) > 0.5 || Math.abs(vx) > 0.5 || Math.abs(ry) > 0.5 || Math.abs(rx - REST_TILT) > 0.5;
    }
    function start() { if (!raf && shouldAnimate()) raf = requestAnimationFrame(frame); }

    // ---- drag to turn ----
    host.addEventListener('pointerdown', (e) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        dragging = true;
        lastX = e.clientX; lastY = e.clientY; lastMoveT = performance.now();
        vy = 0; vx = 0;
        host.setPointerCapture(e.pointerId);
        host.classList.add('is-dragging');
        start();
    });
    host.addEventListener('pointermove', (e) => {
        if (!dragging) return;
        const now = performance.now();
        const k = 360 / Math.max(host.clientWidth, 200) * 0.35; // degrees per pixel
        const dx = (e.clientX - lastX) * k, dy = (e.clientY - lastY) * k;
        ry = clamp(ry + dx, MAX_YAW + 30);
        rx = clamp(rx - dy, MAX_TILT + 30);
        const dt = Math.max((now - lastMoveT) / 1000, 0.008);
        vy = dx / dt;
        vx = -dy / dt;
        lastX = e.clientX; lastY = e.clientY; lastMoveT = now;
    });
    function endDrag(e) {
        if (!dragging) return;
        dragging = false;
        host.classList.remove('is-dragging');
        if (e && host.hasPointerCapture(e.pointerId)) host.releasePointerCapture(e.pointerId);
        if (performance.now() - lastMoveT > 80) { vy = 0; vx = 0; } // held still: no throw
        ry = soft(ry, MAX_YAW); rx = soft(rx, MAX_TILT);
        ry = clamp(ry, MAX_YAW); rx = clamp(rx, MAX_TILT);
        vy = clamp(vy, 300); vx = clamp(vx, 300);
        start();
    }
    host.addEventListener('pointerup', endDrag);
    host.addEventListener('pointercancel', endDrag);
    host.addEventListener('lostpointercapture', () => endDrag());

    // Arrow keys turn it too (the element is focusable).
    host.addEventListener('keydown', (e) => {
        const step = 15;
        if (e.key === 'ArrowLeft') vy -= step * 8;
        else if (e.key === 'ArrowRight') vy += step * 8;
        else if (e.key === 'ArrowUp') vx += step * 8;
        else if (e.key === 'ArrowDown') vx -= step * 8;
        else return;
        e.preventDefault();
        apply();
        start();
    });

    // ---- lifecycle ----
    if ('IntersectionObserver' in window) {
        new IntersectionObserver(entries => {
            visible = entries[0].isIntersecting;
            if (visible) start();
        }).observe(host);
    }
    document.addEventListener('visibilitychange', start);

    apply();
    start();
})();
