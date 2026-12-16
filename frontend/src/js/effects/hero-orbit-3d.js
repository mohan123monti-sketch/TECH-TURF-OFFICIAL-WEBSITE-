/*
 * Home page hero: the Tech Turf logo and its orbit rings as a real 3D model (WebGL, three.js).
 *
 * - Spins on its own; hold and drag (mouse or touch) to turn it freely in any direction.
 *   A quick drag "throws" the spin, which then eases back to the idle speed.
 * - The logo is a solid piece: front and back faces use the logo picture, and the side
 *   walls are traced from the picture's outline (so they follow the T-T shape and the
 *   orange swoosh) and coloured from the logo's own colours.
 * - The rings are solid bands, thinner than the logo, in the same silver colours as before,
 *   each spinning with its planet as in the original design.
 * - If three.js or WebGL is not available, the CSS version (hero-orbit.js) is used instead.
 * - Pauses when the hero is off screen or the tab is hidden; with reduced motion nothing
 *   moves on its own, but dragging still works.
 *
 * Markup (index.html): <div class="home-hero-visual" data-tt-orbit> ... <img class="mark"> ...
 */
(function () {
    'use strict';

    const host = document.querySelector('[data-tt-orbit]');
    if (!host) return;

    const THREE_URL = 'https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js';
    const FALLBACK_URL = '/src/js/effects/hero-orbit.js';

    // ---- look & feel ----
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const IDLE_SPIN = reducedMotion ? 0 : 20;  // degrees per second around the vertical axis
    const REST_TILT = 14;                       // degrees it leans back when left alone
    const MAX_TILT = 70;                        // furthest it can tip up/down
    const LOGO_WIDTH = 0.74;                    // share of the emblem's width (as before)
    const LOGO_DEPTH = 0.07;                    // logo thickness, share of the emblem's width
    const RING_DEPTH = LOGO_DEPTH * 0.4;        // rings are thinner than the logo
    const RING_WIDTH = 0.006;                   // flat width of each ring band
    const OUTLINE_RES = 560;                    // detail of the traced logo outline (columns)
    const SMOOTH_PASSES = 2;                    // outline smoothing (removes the pixel staircase)
    const SHARP_CORNER = 40;                    // degrees: corners sharper than this stay crisp
    const VIEW = 1.3;                           // canvas is 130% of the emblem so nothing clips when tilted
    const RINGS = [
        // radius, colour, seconds per turn (negative = other way), planet angle, colour, size
        { r: 0.48, color: '#a9adba', period: 60, planet: 225, planetColor: '#0995F4', size: 0.019 },
        { r: 0.36, color: '#d3d6de', period: -28, planet: 90, planetColor: '#FB5303', size: 0.0165 },
        { r: 0.24, color: '#bfc2cc', period: 18, planet: 0, planetColor: '#ffffff', size: 0.0125 }
    ];

    function loadScript(src) {
        return new Promise((resolve, reject) => {
            const s = document.createElement('script');
            s.src = src;
            s.async = true;
            s.onload = resolve;
            s.onerror = reject;
            document.head.appendChild(s);
        });
    }
    function webglAvailable() {
        try {
            const c = document.createElement('canvas');
            return !!(window.WebGLRenderingContext && (c.getContext('webgl') || c.getContext('experimental-webgl')));
        } catch (e) { return false; }
    }
    function fallback(err) {
        if (err) console.warn('3D emblem unavailable, using the CSS version:', err);
        host.classList.remove('is-webgl');
        loadScript(FALLBACK_URL).catch(() => {});
    }

    const logoImg = host.querySelector('.mark');
    if (!logoImg || !webglAvailable()) return fallback();

    const imageReady = new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = reject;
        img.src = logoImg.currentSrc || logoImg.src;
    });
    const threeReady = window.THREE ? Promise.resolve() : loadScript(THREE_URL);

    Promise.all([imageReady, threeReady])
        .then(([img]) => start(window.THREE, img))
        .catch(fallback);

    // ------------------------------------------------------------------
    function start(THREE, img) {
        if (!THREE || !THREE.WebGLRenderer) throw new Error('three.js did not load');

        const canvas = document.createElement('canvas');
        canvas.className = 'orbit-canvas';
        canvas.setAttribute('aria-hidden', 'true');
        const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
        renderer.setClearColor(0x000000, 0);
        renderer.outputEncoding = THREE.sRGBEncoding;

        const scene = new THREE.Scene();
        const fov = 30;
        const camera = new THREE.PerspectiveCamera(fov, 1, 0.1, 20);
        camera.position.set(0, 0, (VIEW / 2) / Math.tan((fov / 2) * Math.PI / 180));

        scene.add(new THREE.AmbientLight(0xffffff, 0.55));
        const key = new THREE.DirectionalLight(0xffffff, 0.85);
        key.position.set(0.6, 0.9, 1.2);
        scene.add(key);
        const rim = new THREE.DirectionalLight(0x6fa8ff, 0.35);
        rim.position.set(-1, -0.4, -0.8);
        scene.add(rim);

        const linear = (hex) => new THREE.Color(hex).convertSRGBToLinear();
        const stage = new THREE.Group();
        scene.add(stage);

        // ---- logo ----
        const logoW = LOGO_WIDTH;
        const logoH = LOGO_WIDTH * img.naturalHeight / img.naturalWidth;
        const logo = new THREE.Group();
        stage.add(logo);

        const texture = new THREE.Texture(img);
        texture.encoding = THREE.sRGBEncoding;
        texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
        texture.minFilter = THREE.LinearMipmapLinearFilter;
        texture.generateMipmaps = true;
        texture.needsUpdate = true;
        // alphaToCoverage turns the hard cut-out edge into an anti-aliased one
        const faceMat = (side, color) => new THREE.MeshBasicMaterial({
            map: texture, side, color, alphaTest: 0.5, alphaToCoverage: true
        });

        const faceGeo = new THREE.PlaneGeometry(logoW, logoH);
        const front = new THREE.Mesh(faceGeo, faceMat(THREE.FrontSide, 0xffffff));
        front.position.z = LOGO_DEPTH / 2;
        logo.add(front);
        const back = new THREE.Mesh(faceGeo, faceMat(THREE.BackSide, 0xbbbbbb));
        back.position.z = -LOGO_DEPTH / 2;
        logo.add(back);
        logo.add(buildWalls(THREE, img, logoW, logoH));

        // ---- rings + planets ----
        const glowTexture = makeGlowTexture(THREE);
        const ringSpinners = RINGS.map(def => {
            const spinner = new THREE.Group();
            stage.add(spinner);

            const shape = new THREE.Shape();
            shape.absarc(0, 0, def.r + RING_WIDTH / 2, 0, Math.PI * 2, false);
            const hole = new THREE.Path();
            hole.absarc(0, 0, def.r - RING_WIDTH / 2, 0, Math.PI * 2, true);
            shape.holes.push(hole);
            const geo = new THREE.ExtrudeGeometry(shape, { depth: RING_DEPTH, bevelEnabled: false, curveSegments: 160 });
            geo.translate(0, 0, -RING_DEPTH / 2);
            const band = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: linear(def.color), metalness: 0.35, roughness: 0.35 }));
            spinner.add(band);

            const a = def.planet * Math.PI / 180;
            const px = Math.cos(a) * def.r, py = Math.sin(a) * def.r;
            const planet = new THREE.Mesh(
                new THREE.SphereGeometry(def.size, 32, 24),
                new THREE.MeshBasicMaterial({ color: linear(def.planetColor) })
            );
            planet.position.set(px, py, 0);
            spinner.add(planet);
            const glow = new THREE.Sprite(new THREE.SpriteMaterial({
                map: glowTexture, color: new THREE.Color(def.planetColor), transparent: true,
                blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.8
            }));
            glow.scale.setScalar(def.size * 7.5);
            glow.position.copy(planet.position);
            spinner.add(glow);
            return { spinner, period: def.period };
        });

        // ---- put it on the page ----
        host.appendChild(canvas);
        host.classList.add('is-webgl');

        function resize() {
            const w = host.clientWidth * VIEW;
            renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
            renderer.setSize(w, w, false);
            render();
        }
        if ('ResizeObserver' in window) new ResizeObserver(resize).observe(host);
        else window.addEventListener('resize', resize);

        // ---- motion (free spin, as dragged) ----
        let ry = 0, rx = REST_TILT;
        let spinY = IDLE_SPIN, spinX = 0;
        let time = 0;
        let dragging = false, lastX = 0, lastY = 0, lastMoveT = 0;
        const clampTilt = (v) => Math.max(-MAX_TILT, Math.min(MAX_TILT, v));

        function render() {
            stage.rotation.set(-rx * Math.PI / 180, ry * Math.PI / 180, 0, 'XYZ'); // positive rx leans the top away
            logo.position.y = reducedMotion ? 0 : Math.sin((time / 7) * Math.PI * 2) * 0.0135;
            ringSpinners.forEach(r => { r.spinner.rotation.z = -(time / r.period) * Math.PI * 2; });
            renderer.render(scene, camera);
        }

        let raf = 0, last = 0, visible = true;
        function frame(t) {
            raf = 0;
            const dt = last ? Math.min((t - last) / 1000, 0.05) : 0;
            last = t;
            if (!reducedMotion) time += dt;
            if (!dragging) {
                ry += spinY * dt;
                rx = clampTilt(rx + spinX * dt);
                const ease = 1 - Math.pow(0.2, dt);
                spinY += (IDLE_SPIN - spinY) * ease;
                spinX += (0 - spinX) * ease;
                rx += (REST_TILT - rx) * (1 - Math.pow(0.5, dt));
            }
            render();
            if (shouldAnimate()) raf = requestAnimationFrame(frame);
            else last = 0;
        }
        function shouldAnimate() {
            if (!visible || document.hidden) return false;
            if (dragging || !reducedMotion) return true;
            return Math.abs(spinY) > 0.5 || Math.abs(spinX) > 0.5 || Math.abs(rx - REST_TILT) > 0.5;
        }
        function startLoop() { if (!raf && shouldAnimate()) raf = requestAnimationFrame(frame); }

        host.addEventListener('pointerdown', (e) => {
            if (e.pointerType === 'mouse' && e.button !== 0) return;
            dragging = true;
            lastX = e.clientX; lastY = e.clientY; lastMoveT = performance.now();
            spinY = 0; spinX = 0;
            try { host.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
            host.classList.add('is-dragging');
            startLoop();
        });
        host.addEventListener('pointermove', (e) => {
            if (!dragging) return;
            const now = performance.now();
            const k = 360 / Math.max(host.clientWidth, 200) * 0.6; // degrees per pixel
            const dx = (e.clientX - lastX) * k, dy = (e.clientY - lastY) * k;
            ry += dx;
            rx = clampTilt(rx - dy);
            const dt = Math.max((now - lastMoveT) / 1000, 0.008);
            spinY = dx / dt;
            spinX = -dy / dt;
            lastX = e.clientX; lastY = e.clientY; lastMoveT = now;
        });
        function endDrag(e) {
            if (!dragging) return;
            dragging = false;
            host.classList.remove('is-dragging');
            if (e && host.hasPointerCapture && host.hasPointerCapture(e.pointerId)) host.releasePointerCapture(e.pointerId);
            if (performance.now() - lastMoveT > 80) { spinY = IDLE_SPIN; spinX = 0; } // held still: no throw
            spinY = Math.max(-720, Math.min(720, spinY));
            spinX = Math.max(-240, Math.min(240, spinX));
            startLoop();
        }
        host.addEventListener('pointerup', endDrag);
        host.addEventListener('pointercancel', endDrag);
        host.addEventListener('lostpointercapture', () => endDrag());

        host.addEventListener('keydown', (e) => {
            const step = 15;
            if (e.key === 'ArrowLeft') ry -= step;
            else if (e.key === 'ArrowRight') ry += step;
            else if (e.key === 'ArrowUp') rx = clampTilt(rx + step);
            else if (e.key === 'ArrowDown') rx = clampTilt(rx - step);
            else return;
            e.preventDefault();
            render();
            startLoop();
        });

        if ('IntersectionObserver' in window) {
            new IntersectionObserver(entries => {
                visible = entries[0].isIntersecting;
                if (visible) startLoop();
            }).observe(host);
        }
        document.addEventListener('visibilitychange', startLoop);
        canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); canvas.remove(); fallback('WebGL context lost'); });

        resize();
        startLoop();
    }

    // ------------------------------------------------------------------
    // Side walls of the logo. The picture's outline is traced (marching squares on its
    // transparency), joined into closed loops, smoothed so no pixel steps remain, and a
    // wall of LOGO_DEPTH is stood on it with smooth shading and colours taken from the logo.
    function buildWalls(THREE, img, logoW, logoH) {
        const W = OUTLINE_RES;
        const H = Math.round(W * img.naturalHeight / img.naturalWidth);
        const c = document.createElement('canvas');
        c.width = W; c.height = H;
        const ctx = c.getContext('2d', { willReadFrequently: true });
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, W, H);
        const px = ctx.getImageData(0, 0, W, H).data;

        // alpha grid with a 1-cell empty border so every outline closes
        const GW = W + 2, GH = H + 2;
        const alpha = new Float32Array(GW * GH);
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) alpha[(y + 1) * GW + (x + 1)] = px[(y * W + x) * 4 + 3] / 255;
        const A = (x, y) => (x < 0 || y < 0 || x >= GW || y >= GH) ? 0 : alpha[y * GW + x];
        const sampleA = (x, y) => {
            const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
            return A(x0, y0) * (1 - fx) * (1 - fy) + A(x0 + 1, y0) * fx * (1 - fy) + A(x0, y0 + 1) * (1 - fx) * fy + A(x0 + 1, y0 + 1) * fx * fy;
        };
        const colorAt = (gx, gy) => {
            const x = Math.min(W - 1, Math.max(0, Math.round(gx - 1))), y = Math.min(H - 1, Math.max(0, Math.round(gy - 1)));
            const i = (y * W + x) * 4;
            return px[i + 3] > 200 ? [px[i], px[i + 1], px[i + 2]] : null;
        };

        // 1) marching squares: each segment joins two cell edges (identified by a key)
        const T = 0.5;
        const lerp = (a, b) => (T - a) / ((b - a) || 1e-6);
        const point = new Map();   // edge key -> [x, y]
        const links = new Map();   // edge key -> [neighbour keys]
        const link = (k1, p1, k2, p2) => {
            point.set(k1, p1); point.set(k2, p2);
            (links.get(k1) || links.set(k1, []).get(k1)).push(k2);
            (links.get(k2) || links.set(k2, []).get(k2)).push(k1);
        };
        for (let y = 0; y < GH - 1; y++) {
            for (let x = 0; x < GW - 1; x++) {
                const tl = A(x, y), tr = A(x + 1, y), br = A(x + 1, y + 1), bl = A(x, y + 1);
                const idx = (tl > T ? 8 : 0) | (tr > T ? 4 : 0) | (br > T ? 2 : 0) | (bl > T ? 1 : 0);
                if (idx === 0 || idx === 15) continue;
                const top = ['h' + x + ',' + y, [x + lerp(tl, tr), y]];
                const bottom = ['h' + x + ',' + (y + 1), [x + lerp(bl, br), y + 1]];
                const left = ['v' + x + ',' + y, [x, y + lerp(tl, bl)]];
                const right = ['v' + (x + 1) + ',' + y, [x + 1, y + lerp(tr, br)]];
                const seg = (a, b) => link(a[0], a[1], b[0], b[1]);
                switch (idx) {
                    case 1: case 14: seg(left, bottom); break;
                    case 2: case 13: seg(bottom, right); break;
                    case 3: case 12: seg(left, right); break;
                    case 4: case 11: seg(top, right); break;
                    case 6: case 9: seg(top, bottom); break;
                    case 7: case 8: seg(left, top); break;
                    case 5: seg(left, top); seg(bottom, right); break;
                    case 10: seg(top, right); seg(left, bottom); break;
                }
            }
        }

        // 2) walk the links into closed loops
        const loops = [];
        const seen = new Set();
        for (const startKey of links.keys()) {
            if (seen.has(startKey)) continue;
            const loop = [];
            let prev = null, cur = startKey;
            while (cur && !seen.has(cur)) {
                seen.add(cur);
                loop.push(point.get(cur).slice());
                const next = (links.get(cur) || []).find(k => k !== prev && !seen.has(k));
                prev = cur; cur = next;
            }
            if (loop.length >= 8) loops.push(loop);
        }

        // 3) smooth each loop (keeps sharp corners crisp)
        const turnAngle = (a, b, c) => {
            const ux = b[0] - a[0], uy = b[1] - a[1], vx = c[0] - b[0], vy = c[1] - b[1];
            const d = (ux * vx + uy * vy) / ((Math.hypot(ux, uy) * Math.hypot(vx, vy)) || 1);
            return Math.acos(Math.max(-1, Math.min(1, d))) * 180 / Math.PI;
        };
        loops.forEach(loop => {
            const n = loop.length;
            for (let pass = 0; pass < SMOOTH_PASSES; pass++) {
                const copy = loop.map(p => p.slice());
                for (let i = 0; i < n; i++) {
                    const a = copy[(i - 2 + n) % n], b = copy[(i - 1 + n) % n], p = copy[i], d = copy[(i + 1) % n], e = copy[(i + 2) % n];
                    if (turnAngle(a, p, e) > SHARP_CORNER * 2) continue; // a real corner of the logo
                    loop[i][0] = (a[0] + 2 * b[0] + 3 * p[0] + 2 * d[0] + e[0]) / 9;
                    loop[i][1] = (a[1] + 2 * b[1] + 3 * p[1] + 2 * d[1] + e[1]) / 9;
                }
            }
        });

        // 4) build the walls: smooth normals along curves, crisp at corners
        const positions = [], normals = [], colors = [];
        const toWorld = (gx, gy) => [((gx - 0.5) / W - 0.5) * logoW, -(((gy - 0.5) / H) - 0.5) * logoH];
        const zf = LOGO_DEPTH / 2, zb = -LOGO_DEPTH / 2;
        const tmp = new THREE.Color();

        loops.forEach(loop => {
            const n = loop.length;
            // outward normal of each segment i -> i+1 (picture coordinates)
            const segN = [];
            for (let i = 0; i < n; i++) {
                const p = loop[i], q = loop[(i + 1) % n];
                let nx = q[1] - p[1], ny = -(q[0] - p[0]);
                const len = Math.hypot(nx, ny) || 1;
                nx /= len; ny /= len;
                const mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2;
                if (sampleA(mx + nx * 0.7, my + ny * 0.7) > sampleA(mx - nx * 0.7, my - ny * 0.7)) { nx = -nx; ny = -ny; }
                segN.push([nx, ny]);
            }
            // colour at each point, taken just inside the edge and averaged along the loop
            const raw = loop.map((p, i) => {
                const m = segN[i];
                let rgb = null;
                for (let d = 1.5; d < 8 && !rgb; d += 1) rgb = colorAt(p[0] - m[0] * d, p[1] - m[1] * d);
                return rgb;
            });
            const pointColor = loop.map((_, i) => {
                let r = 0, g = 0, b = 0, k = 0;
                for (let j = -4; j <= 4; j++) {
                    const c = raw[(i + j + n) % n];
                    if (c) { r += c[0]; g += c[1]; b += c[2]; k++; }
                }
                return k ? [r / k, g / k, b / k] : [40, 80, 200];
            });
            // normal at point i, for the segment on its left (-1) or right (0) side
            const pointN = (i, side) => {
                const a = segN[(i - 1 + n) % n], b = segN[i];
                const dot = a[0] * b[0] + a[1] * b[1];
                if (dot < Math.cos(SHARP_CORNER * Math.PI / 180)) return side === 0 ? b : a; // sharp: keep crisp
                const x = a[0] + b[0], y = a[1] + b[1], l = Math.hypot(x, y) || 1;
                return [x / l, y / l];
            };
            for (let i = 0; i < n; i++) {
                const j = (i + 1) % n;
                const [ax, ay] = toWorld(loop[i][0], loop[i][1]);
                const [bx, by] = toWorld(loop[j][0], loop[j][1]);
                const na = pointN(i, 0), nb = pointN(j, -1);
                const ca = pointColor[i], cb = pointColor[j];
                const push = (x, y, z, nrm, rgb) => {
                    positions.push(x, y, z);
                    normals.push(nrm[0], -nrm[1], 0); // picture y runs down, world y runs up
                    tmp.setRGB(rgb[0] / 255 * 0.85, rgb[1] / 255 * 0.85, rgb[2] / 255 * 0.85).convertSRGBToLinear();
                    colors.push(tmp.r, tmp.g, tmp.b);
                };
                push(ax, ay, zf, na, ca); push(bx, by, zf, nb, cb); push(bx, by, zb, nb, cb);
                push(ax, ay, zf, na, ca); push(bx, by, zb, nb, cb); push(ax, ay, zb, na, ca);
            }
        });

        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
        geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
        geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
        return new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
            vertexColors: true, metalness: 0.2, roughness: 0.45, side: THREE.DoubleSide
        }));
    }

    function makeGlowTexture(THREE) {
        const c = document.createElement('canvas');
        c.width = c.height = 64;
        const g = c.getContext('2d');
        const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
        grad.addColorStop(0, 'rgba(255,255,255,0.9)');
        grad.addColorStop(0.35, 'rgba(255,255,255,0.35)');
        grad.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = grad;
        g.fillRect(0, 0, 64, 64);
        return new THREE.CanvasTexture(c);
    }
})();
