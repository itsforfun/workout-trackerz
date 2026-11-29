// ── Turning 3D body, on Today since v2.4 (v1.93) ──
// models/body.glb (male) and models/body-female.glb are a matched pair built by tools/build-body-pair.py with
// MakeHuman/MPFB (CC0): one mesh per Odyr muscle group ('g_ch' …) and 'rest' for the skin outside them, with smooth
// normals included. ('bone' is still styled if a model has one.) Three.js and the model load
// only when Today shows the card; the flat body map stays underneath as the fallback (no WebGL, offline
// before the first load, or an error). It turns slowly, can be dragged, pauses off screen, and stands still
// under Reduce Motion. Tapping a muscle opens its exercises.

const THREE_URLS = [
    'https://cdn.jsdelivr.net/npm/three@0.147.0/build/three.min.js',
    'https://cdn.jsdelivr.net/npm/three@0.147.0/examples/js/loaders/GLTFLoader.js',
];
// A matched pair since v3.3: same base body, same rules, same style (tools/build-body-pair.py)
const BODY_MODELS = { m: 'models/body.glb', f: 'models/body-female.glb' };
let threeLoading = null;
let bodyModelLoading = {};   // one load per figure
let body3d = null;   // { el, renderer, scene, camera, root, meshes, frame, … } for the card on screen

function loadScriptOnce(src) {
    return new Promise((resolve, reject) => {
        if (document.querySelector(`script[src="${src}"]`)) return resolve();
        const s = document.createElement('script');
        s.src = src;
        s.onload = resolve;
        s.onerror = () => reject(new Error(`Could not load ${src}`));
        document.head.appendChild(s);
    });
}

function loadThree() {
    if (window.THREE && THREE.GLTFLoader) return Promise.resolve();
    if (!threeLoading) {
        threeLoading = loadScriptOnce(THREE_URLS[0]).then(() => loadScriptOnce(THREE_URLS[1]));
        threeLoading.catch(() => { threeLoading = null; });
    }
    return threeLoading;
}

function bodyFigure() {
    return typeof bodySex === 'function' ? bodySex() : 'm';
}

function loadBodyModel(figure = bodyFigure()) {
    if (!bodyModelLoading[figure]) {
        bodyModelLoading[figure] = new Promise((resolve, reject) => new THREE.GLTFLoader().load(BODY_MODELS[figure], resolve, undefined, reject));
        bodyModelLoading[figure].catch(() => { delete bodyModelLoading[figure]; });
    }
    return bodyModelLoading[figure];
}

function webglAvailable() {
    try {
        const c = document.createElement('canvas');
        return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')));
    } catch (e) { return false; }
}

// One colour per step (BODY_COLORS in anatomy.js). Each muscle also glows softly in its own colour, so the side
// turned away from the light still reads as its step; only Full muscles get the extra gold shine.
function body3dColor(step) {
    return new THREE.Color(BODY_COLORS[step] || BODY_COLORS[0]);
}

function paintBody3d(weights) {
    if (!body3d) return;
    body3d.weights = weights;
    Object.entries(body3d.meshes).forEach(([group, mesh]) => {
        const step = weights[group] || 0;
        const color = body3dColor(step);
        mesh.material.color.copy(color);
        // A little glow keeps each step readable on the shaded side; gold gets a soft sheen instead of a flat glow
        mesh.material.emissive.copy(color).multiplyScalar([0, 0.12, 0.04, 0.22][step]);
        mesh.material.metalness = step === 3 ? 0.12 : 0.08;
        mesh.material.roughness = step === 3 ? 0.45 : 0.6;
        mesh.userData.weight = step;
    });
    body3d.dirty = true;
}

let body3dMounting = null;   // the load in progress, so repeated renders never build two canvases

async function mountBody3d(el, weights) {
    if (!el || !webglAvailable()) return;
    if (body3d && body3d.el === el) { paintBody3d(weights); return; }
    if (body3dMounting && body3dMounting.el === el) { body3dMounting.weights = weights; return; }
    unmountBody3d();
    const job = body3dMounting = { el, weights };
    try {
        await loadThree();
        const gltf = await loadBodyModel();
        if (body3dMounting !== job || !el.isConnected) return;
        buildBody3d(el, gltf.scene.clone(true), job.weights);
    } catch (e) {
        console.warn('3D body unavailable, keeping the flat map', e);
    } finally {
        if (body3dMounting === job) body3dMounting = null;
    }
}

function buildBody3d(el, model, weights) {
    const canvas = document.createElement('canvas');
    canvas.className = 'b3-canvas';
    canvas.setAttribute('aria-label', tr('Your muscles in 3D. Drag to turn, tap a muscle for its exercises.'));
    canvas.setAttribute('role', 'img');
    el.querySelector('.b3-stage').appendChild(canvas);

    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 20);
    camera.position.set(0, 0.92, 4.1);
    camera.lookAt(0, 0.86, 0);
    // Studio light (v3.3): warm key upper left, a weak fill from the right, and two ivory rim lights from behind
    // so the figure's outline separates from the dark page even where nothing is trained yet
    scene.add(new THREE.HemisphereLight(0xfff1d6, 0x1a1410, 0.45));
    const key = new THREE.DirectionalLight(0xffe2a8, 0.72);
    key.position.set(-1.5, 2.5, 2.5);
    scene.add(key);
    const fill = new THREE.DirectionalLight(0xf3d9b0, 0.25);
    fill.position.set(2.2, 1.0, 2.0);
    scene.add(fill);
    const rim = new THREE.DirectionalLight(0xf0e0c0, 1.6);
    rim.position.set(1.6, 2.2, -2.4);
    scene.add(rim);
    const rim2 = new THREE.DirectionalLight(0xf0e0c0, 0.9);
    rim2.position.set(-1.8, 1.4, -2.2);
    scene.add(rim2);

    // Gold HUD base: two thin rings under the feet
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xe6b84a, transparent: true, opacity: 0.35, side: THREE.DoubleSide });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.43, 96), ringMat);
    ring.rotation.x = -Math.PI / 2;
    scene.add(ring);
    const ring2 = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.505, 96, 1, 0, Math.PI * 1.6), ringMat.clone());
    ring2.material.opacity = 0.2;
    ring2.rotation.x = -Math.PI / 2;
    scene.add(ring2);

    const root = new THREE.Group();
    root.add(model);
    scene.add(root);
    const meshes = {};
    model.traverse(obj => {
        if (!obj.isMesh) return;
        if (!obj.geometry.attributes.normal) obj.geometry.computeVertexNormals();   // both figures ship smooth normals
        const name = obj.name || (obj.parent && obj.parent.name) || '';
        if (name === 'bone') {
            obj.material = new THREE.MeshStandardMaterial({ color: 0xefe6d6, roughness: 0.9, transparent: true, opacity: 0.16, depthWrite: false });
            obj.renderOrder = 2;
        } else if (name === 'rest') {
            obj.material = new THREE.MeshStandardMaterial({ color: 0x2f2823, roughness: 0.7 });
        } else if (name.startsWith('g_')) {
            obj.material = new THREE.MeshStandardMaterial({ color: 0x2e2621, roughness: 0.62, metalness: 0.12, emissive: 0x000000 });
            obj.userData.group = name.slice(2);
            meshes[name.slice(2)] = obj;
        }
    });

    body3d = { el, renderer, scene, camera, root, meshes, ring2, angle: 0.5, spin: 0, dirty: true, visible: true, last: 0 };
    paintBody3d(weights);
    el.classList.add('live');
    resizeBody3d();

    // Drag to turn; a tap (little movement) picks a muscle
    let down = null;
    canvas.addEventListener('pointerdown', e => {
        down = { x: e.clientX, y: e.clientY, angle: body3d.angle, moved: false };
        canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', e => {
        if (!down) return;
        const dx = e.clientX - down.x;
        if (Math.abs(dx) > 6) down.moved = true;
        body3d.angle = down.angle + dx * 0.012;
        body3d.spin = 0;
        body3d.dirty = true;
    });
    canvas.addEventListener('pointerup', e => {
        if (down && !down.moved) pickBody3d(e);
        down = null;
        body3d.held = Date.now();
    });
    canvas.addEventListener('pointercancel', () => { down = null; });

    if ('IntersectionObserver' in window) {
        body3d.observer = new IntersectionObserver(entries => {
            if (body3d) body3d.visible = entries[0].isIntersecting;
        });
        body3d.observer.observe(el);
    }
    body3d.onResize = () => resizeBody3d();
    if ('ResizeObserver' in window) {   // the card can move or appear after the canvas is built
        body3d.sizer = new ResizeObserver(() => resizeBody3d());
        body3d.sizer.observe(el.querySelector('.b3-stage'));
    }
    window.addEventListener('resize', body3d.onResize);
    body3d.frame = requestAnimationFrame(tickBody3d);
}

function resizeBody3d() {
    if (!body3d) return;
    const stage = body3d.el.querySelector('.b3-stage');
    const w = stage.clientWidth;
    const h = stage.clientHeight;
    if (!w || !h) return;   // hidden for now
    body3d.renderer.setSize(w, h, false);
    body3d.camera.aspect = w / h;
    body3d.camera.updateProjectionMatrix();
    body3d.dirty = true;
}

function tickBody3d(now) {
    if (!body3d) return;
    body3d.frame = requestAnimationFrame(tickBody3d);
    if (!body3d.visible || document.hidden || !body3d.el.isConnected) {
        if (!body3d.el.isConnected) unmountBody3d();
        return;
    }
    const dt = Math.min(0.05, (now - (body3d.last || now)) / 1000);
    body3d.last = now;
    const still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const resting = body3d.held && Date.now() - body3d.held < 2500;   // a moment's pause after a drag
    if (!still && !resting) {
        body3d.angle += dt * 0.45;   // a full turn every ~14 s
        body3d.ring2.rotation.z -= dt * 0.25;
        body3d.dirty = true;
    }
    if (!body3d.dirty) return;
    body3d.root.rotation.y = body3d.angle;
    body3d.renderer.render(body3d.scene, body3d.camera);
    body3d.dirty = false;
}

function pickBody3d(e) {
    const rect = e.target.getBoundingClientRect();
    const pointer = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(pointer, body3d.camera);
    const hit = ray.intersectObjects(Object.values(body3d.meshes), false)[0];
    if (hit && hit.object.userData.group) {
        haptic();
        openExerciseLibrary(hit.object.userData.group);
    }
}

function unmountBody3d() {
    if (!body3d) return;
    cancelAnimationFrame(body3d.frame);
    if (body3d.observer) body3d.observer.disconnect();
    if (body3d.sizer) body3d.sizer.disconnect();
    const canvas = body3d.renderer.domElement;
    if (canvas && canvas.parentNode) canvas.parentNode.removeChild(canvas);
    body3d.el.classList.remove('live');
    window.removeEventListener('resize', body3d.onResize);
    body3d.scene.traverse(obj => { if (obj.isMesh && obj.material && obj.material.dispose) obj.material.dispose(); });
    body3d.renderer.dispose();
    body3d = null;
}
