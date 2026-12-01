// ── Turning 3D body, on Today since v2.4 (v1.93) ──
// models/body.glb (male) and models/body-female.glb are a matched pair built by tools/build-body-pair.py with
// MakeHuman/MPFB (CC0): one mesh per Odyr muscle group ('g_ch' …) and 'rest' for the skin outside them, with smooth
// normals and a shade per point included (v4.3). Three.js and the model load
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
        s.onerror = () => { s.remove(); reject(new Error(`Could not load ${src}`)); };   // removed so the next try really retries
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

// Asked once: every probe opens a graphics context, and browsers drop the oldest one (the figure's) past a limit
let webglAnswer = null;
function webglAvailable() {
    if (webglAnswer !== null) return webglAnswer;
    try {
        const gl = window.WebGLRenderingContext && (c => c.getContext('webgl2') || c.getContext('webgl'))(document.createElement('canvas'));
        webglAnswer = !!gl;
        const ext = gl && gl.getExtension('WEBGL_lose_context');
        if (ext) ext.loseContext();
    } catch (e) { webglAnswer = false; }
    return webglAnswer;
}

// Cast metal (v4.3): untrained near-black bronze → brown → copper → gold, matching the legend's order and easy to tell
// apart in greyscale (copper is kept darker and less shiny than gold). [colour, metalness, roughness, reflections]
const BODY_METALS = [
    [0x1c1510, 0.5, 0.52, 1.05],
    [0x563421, 0.5, 0.58, 0.8],
    [0xa65c2a, 0.62, 0.48, 0.98],
    [0xffa31c, 0.74, 0.38, 1.15],
];
const BODY_SKIN = [0x0e0b08, 0.45, 0.58, 0.9];

function castMetal(material, [color, metalness, roughness, reflections]) {
    material.color.setHex(color);
    material.metalness = metalness;
    material.roughness = roughness;
    material.envMapIntensity = reflections;
}

// The angle that shows each muscle best (0 = front, π = back)
const BODY_ANGLES = { ch: 0, sh: 0.5, bi: 0.35, tr: 2.5, fa: 0.4, ab: 0, ob: 0.6, tp: Math.PI, ub: Math.PI, lb: Math.PI,
    gl: 2.8, qd: 0.15, hm: 2.9, ad: 0.1, cf: 2.8 };

// Turn to a muscle and hold there (null: back to turning slowly)
function aimBody3d(group) {
    if (!body3d || body3d.focused === group) return;
    body3d.focused = group;
    body3d.aim = group ? BODY_ANGLES[group] : null;
    body3d.dirty = true;
}

function paintBody3d(weights) {
    if (!body3d) return;
    body3d.weights = weights;
    Object.entries(body3d.meshes).forEach(([group, mesh]) => {
        const step = weights[group] || 0;
        castMetal(mesh.material, BODY_METALS[step]);
        mesh.userData.weight = step;
    });
    body3d.dirty = true;
}

// A small studio for the metal to reflect: a dark room, one big warm softbox, thin ivory strips, a bronze floor
function studioReflections(renderer) {
    const room = new THREE.Scene();
    room.background = new THREE.Color(0x060504);
    const panel = (w, h, x, y, z, color, power) => {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h),
            new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide }));
        m.position.set(x, y, z);
        m.lookAt(0, 0, 0);
        room.add(m);
    };
    panel(4, 5, -5, 4, 4, 0xffdfae, 7);
    panel(0.7, 7, 5, 1, 2, 0xfff3df, 9);
    panel(1.2, 7, -4.5, 1, -5, 0xffe8c4, 10);
    panel(1.2, 7, 5, 2, -4.5, 0xffe8c4, 10);
    panel(8, 8, 0, -5, 0, 0x6b4a2a, 0.7);
    const maker = new THREE.PMREMGenerator(renderer);
    const target = maker.fromScene(room, 0.05);
    maker.dispose();
    room.traverse(o => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
    return target;
}

let body3dDrops = 0;         // quick drops in a row (within a minute, on screen): after two, the flat map stays
let body3dMounting = null;   // the load in progress, so repeated renders never build two canvases

async function mountBody3d(el, weights) {
    if (!el) return;
    if (body3d && body3d.el === el) { paintBody3d(weights); return; }
    if (body3dMounting && body3dMounting.el === el) { body3dMounting.weights = weights; return; }
    if (body3dDrops >= 2 || !webglAvailable()) return;
    unmountBody3d();
    const job = body3dMounting = { el, weights };
    let building = false;   // a failed download is not a 3D problem: it may work next time
    try {
        await loadThree();
        const gltf = await loadBodyModel();
        if (body3dMounting !== job || !el.isConnected) return;
        building = true;
        buildBody3d(el, gltf.scene.clone(true), job.weights);
    } catch (e) {
        console.warn('3D body unavailable, keeping the flat map', e);
        // Nothing half-built stays behind
        if (body3d) unmountBody3d();
        el.querySelectorAll('.b3-canvas').forEach(c => c.remove());
        el.classList.remove('live');
        if (building) body3dDrops++;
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
    const camera = new THREE.PerspectiveCamera(26.6, 1, 0.1, 20);
    camera.position.set(0, 0.92, 4.1);
    camera.lookAt(0, 0.84, 0);
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.98;
    const studio = studioReflections(renderer);
    scene.environment = studio.texture;
    const key = new THREE.DirectionalLight(0xffe2b0, 0.7);
    key.position.set(-2, 3, 3);
    scene.add(key);

    // Gold HUD base: two thin rings under the feet
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xe6b84a, transparent: true, opacity: 0.35, side: THREE.DoubleSide, toneMapped: false });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.37, 0.38, 96), ringMat);
    ring.rotation.x = -Math.PI / 2;
    scene.add(ring);
    const ring2 = new THREE.Mesh(new THREE.RingGeometry(0.43, 0.435, 96, 1, 0, Math.PI * 1.6), ringMat.clone());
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
        // The model carries a shade per point (dark lines between muscles and their heads)
        obj.material = new THREE.MeshStandardMaterial({ vertexColors: !!obj.geometry.attributes.color });
        castMetal(obj.material, name.startsWith('g_') ? BODY_METALS[0] : BODY_SKIN);
        if (name.startsWith('g_')) {
            obj.userData.group = name.slice(2);
            meshes[name.slice(2)] = obj;
        }
    });

    body3d = { el, born: Date.now(), renderer, scene, camera, root, meshes, ring2, studio, angle: 0.5, aim: null, focused: null, dirty: true, visible: true, last: 0 };
    paintBody3d(weights);
    aimBody3d(typeof bodyMuscle === 'undefined' ? null : bodyMuscle);
    // The phone dropped its 3D graphics (memory, long time in the background): the flat map instead of an empty box
    body3d.onLost = e => {
        e.preventDefault();
        // In the background, or after a good minute, a drop is normal phone housekeeping: just come back later
        const quick = !document.hidden && Date.now() - body3d.born < 60000;
        body3dDrops = quick ? body3dDrops + 1 : 0;
        unmountBody3d();
        if (!document.hidden) setTimeout(bringBackBody3d, 2500);
    };
    canvas.addEventListener('webglcontextlost', body3d.onLost);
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
        if (!down.moved) return;   // a wobbly tap is not a drag
        body3d.angle = down.angle + dx * 0.012;
        body3d.aim = null;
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

// After a drop, or on coming back to the app: the figure returns if Today is showing
function bringBackBody3d() {
    if (document.hidden || body3d || !window.THREE) return;
    const card = document.querySelector('#todayMuscles .body3d');
    if (card && card.offsetParent !== null) renderTodayBody();
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(bringBackBody3d, 300); });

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
    if (body3d.aim !== null && Number.isFinite(body3d.aim)) {
        // the short way round to the muscle, easing in
        const turn = Math.PI * 2;
        const diff = ((body3d.aim - body3d.angle + Math.PI) % turn + turn) % turn - Math.PI;
        if (Math.abs(diff) > 0.004) {
            body3d.angle += still ? diff : diff * Math.min(1, dt * 5);
            body3d.dirty = true;
        }
    } else if (!still && !resting && !body3d.focused) {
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
    body3d.scene.traverse(obj => { if (obj.isMesh && obj.geometry) obj.geometry.dispose(); });   // uploaded again next time
    if (body3d.studio) body3d.studio.dispose();
    canvas.removeEventListener('webglcontextlost', body3d.onLost);
    body3d.renderer.dispose();
    body3d.renderer.forceContextLoss();   // free the phone's 3D memory now, not whenever
    body3d = null;
}
