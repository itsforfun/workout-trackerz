// ════════════════════════════════════════════
//  ANATOMY MAP: front and back of the body with the trained muscles in gold
// ════════════════════════════════════════════

const BODY_GROUP = Object.fromEntries(MUSCLE_GROUPS.flatMap(g => g.body.map(slug => [slug, g.id])));
const BODY_QUIET = new Set(['head', 'neck', 'hands', 'feet', 'ankles', 'knees']);

// Settings → Experience → Body figure (per phone): 'f' | 'm' | '' (automatic, follows the profile).
// The flat map and the 3D body both follow it.
function bodyChoice() {
    try { return localStorage.getItem('odyr_body') || ''; } catch (e) { return ''; }
}

function bodySex() {
    const choice = bodyChoice();
    if (choice === 'f' || choice === 'm') return choice;
    return userProfile && userProfile.gender === 'female' ? 'f' : 'm';
}

function setBodyFigure(value) {
    haptic();
    try { localStorage.setItem('odyr_body', value || ''); } catch (e) { /* private mode */ }
    if (typeof unmountBody3d === 'function') unmountBody3d();
    const el = document.getElementById('todayMuscles');
    if (el) el.innerHTML = '';
    renderTodayBody();
}

// main / extra: muscle group ids. weights: { group: 0–1 } for a heat map. tap: name of a function called with the group id.
function bodyMapSvg({ main = [], extra = [], weights = null, tap = '', selected = '', compact = false } = {}) {
    const shapes = ANATOMY_SHAPES[bodySex()];
    const fillFor = slug => {
        const group = BODY_GROUP[slug];
        if (!group) return BODY_QUIET.has(slug) ? 'var(--bm-quiet)' : 'var(--bm-rest)';
        if (selected) return group === selected ? 'url(#odyrGold)' : 'var(--bm-rest)';
        if (weights) {
            const step = weights[group] || 0;
            return step >= 3 ? 'url(#odyrGold)' : step > 0 ? BODY_COLORS[step] : 'var(--bm-rest)';
        }
        if (main.includes(group)) return 'url(#odyrGold)';
        if (extra.includes(group)) return 'var(--bm-extra)';
        return 'var(--bm-rest)';
    };
    const side = (view, viewBox, outline) => `
        <svg class="bm-side" viewBox="${viewBox}" aria-hidden="true">
            ${shapes[view].map(([slug, paths]) => paths.map(d =>
                `<path d="${d}" fill="${fillFor(slug)}"${BODY_GROUP[slug] && tap ? ` data-group="${BODY_GROUP[slug]}"` : ''}/>`).join('')).join('')}
            <path class="bm-outline" d="${outline}"/>
        </svg>`;
    return `<div class="body-map${compact ? ' compact' : ''}${tap ? ' tappable' : ''}"${tap ? ` onclick="bodyMapTap(event, '${tap}')"` : ''}>
        ${side('front', '0 0 724 1448', shapes.outline[0])}${side('back', '724 0 724 1448', shapes.outline[1])}
    </div>`;
}

// ── Gold body scan (v1.92): HUD feel in Odyr's colours ──
// A dim body underneath, the lit body revealed by a sweeping gold line, corner brackets, and a readout of
// sets per muscle. The sweep plays once per session per scan key (re-renders show it settled).
const scansPlayed = new Set();

function bodyScanHtml({ main = [], extra = [], sets = {}, key = '', compact = false, kicker = 'Body scan' } = {}) {
    const fresh = key && !scansPlayed.has(key);
    if (key) scansPlayed.add(key);
    const rows = MUSCLE_GROUPS.filter(g => main.includes(g.id))
        .map(g => [g, Math.round((sets[g.id] || 0) * 2) / 2])
        .sort((a, b) => b[1] - a[1]);
    const shown = rows.slice(0, compact ? 4 : 6);
    return `
        <div class="body-scan${compact ? ' compact' : ''}${fresh ? ' play' : ''}">
            <div class="bs-figure">
                <div class="bs-base">${bodyMapSvg({ compact })}</div>
                <div class="bs-lit">${bodyMapSvg({ weights: bodyWeights(sets, 'session'), compact })}</div>
                <span class="bs-line" aria-hidden="true"></span>
                <span class="bs-corner tl"></span><span class="bs-corner tr"></span><span class="bs-corner bl"></span><span class="bs-corner br"></span>
            </div>
            <div class="bs-read">
                <span class="bs-kicker">${escapeHtml(kicker)}</span>
                ${shown.map(([g, n], i) => `
                    <span class="bs-row" style="--i:${i}"><span class="bs-name">${escapeHtml(g.name)}</span><i></i><strong>${n ? formatNum(n) : '·'}</strong></span>`).join('')}
                ${rows.length > shown.length ? `<span class="bs-more">+${rows.length - shown.length} more</span>` : ''}
                <span class="bs-foot">Sets per muscle</span>
            </div>
        </div>`;
}

// Sets per muscle group for a list of [exercise name, sets]; supporting muscles count half
function scanSets(list) {
    const sets = {};
    list.forEach(([name, n]) => {
        const m = exerciseMuscles(name);
        m.main.forEach(g => { sets[g] = (sets[g] || 0) + n; });
        m.extra.forEach(g => { sets[g] = (sets[g] || 0) + n / 2; });
    });
    return sets;
}

function bodyMapTap(event, fn) {
    const part = event.target.closest('[data-group]');
    if (part && typeof window[fn] === 'function') window[fn](part.dataset.group);
}

// Groups trained by a list of exercise names: main counts over supporting
function musclesOf(names) {
    const main = new Set();
    const extra = new Set();
    names.forEach(name => {
        const m = exerciseMuscles(name);
        m.main.forEach(g => main.add(g));
        m.extra.forEach(g => extra.add(g));
    });
    main.forEach(g => extra.delete(g));
    return { main: [...main], extra: [...extra] };
}

// "Chest, Shoulders and Triceps" as HTML; each name is its own word so it translates on its own
function muscleList(groups) {
    const names = MUSCLE_GROUPS.filter(g => groups.includes(g.id)).map(g => `<span>${escapeHtml(g.name)}</span>`);
    if (names.length < 2) return names.join('');
    return `${names.slice(0, -1).join(', ')} <span>and</span> ${names[names.length - 1]}`;
}

// Hard sets per muscle group over the last 7 days, from every program's log (supporting muscles count half)
// The exercise behind a logged id: the program's own, the name saved with a swap (v3.4+), an older swap's name
// found from its slug among the swap options, and failing that the original it replaced (same muscles)
function loggedExerciseName(prog, exId, entry) {
    // A typed swap name the app doesn't know would count for no muscles: then fall back to what it replaced
    if (entry && entry.name && exerciseMuscles(entry.name).main.length) return entry.name;
    const own = prog.exercises.find(ex => ex.id === exId);
    if (own) return own.name;
    const [slot, slug] = String(exId).split('~');
    const original = prog.exercises.find(ex => ex.id === slot);
    if (slug && typeof SWAPS !== 'undefined') {
        const hit = (SWAPS[(original && original.swapKey) || slot] || []).find(([name]) => slugify(name) === slug);
        if (hit) return hit[0];
    }
    return original ? original.name : exId;
}

// Sets per muscle group logged between two dates, from every program or one; a swap counts as the exercise actually
// done. Also by date (all sets, and main-muscle sets only), so a day's real work can stand in for an estimate.
// Supporting muscles count half. Finished cycles (_archive) count too, so a new cycle doesn't wipe the recent past.
function loggedMuscleSets(start, end, onlyProgram = null) {
    const sets = {};
    const byDate = {};
    const mainByDate = {};
    const archive = allData._archive || {};
    Object.entries(PROGRAMS).forEach(([progId, prog]) => {
        if (onlyProgram && progId !== onlyProgram) return;
        const logs = [allData[progId], ...(archive[progId] || []).map(c => c && c.data)].filter(Boolean);
        logs.forEach(data => Object.entries(data).forEach(([exId, weeks]) => {
            if (!weeks || typeof weeks !== 'object') return;
            Object.values(weeks).flatMap(entrySessions).forEach(entry => {
                if (!entry || typeof entry !== 'object' || !entry.date || entry.date < start || entry.date > end) return;
                const count = (entry.sets || []).length || 1;
                const m = exerciseMuscles(loggedExerciseName(prog, exId, entry));
                const day = byDate[entry.date] = byDate[entry.date] || {};
                const main = mainByDate[entry.date] = mainByDate[entry.date] || {};
                m.main.forEach(g => { sets[g] = (sets[g] || 0) + count; day[g] = (day[g] || 0) + count; main[g] = (main[g] || 0) + count; });
                m.extra.forEach(g => { sets[g] = (sets[g] || 0) + count / 2; day[g] = (day[g] || 0) + count / 2; });
            });
        }));
    });
    return { sets, byDate, mainByDate };
}

function weeklyMuscleSets(end = todayStr(), start = addDays(end, -6)) {
    return loggedMuscleSets(start, end).sets;
}

const MAJOR_GROUPS = ['ch', 'sh', 'ub', 'gl', 'qd', 'hm', 'ab'];

// ── One body on Today (v2.4): the turning 3D figure shows today's session or the last 7 days, with the sets
// beside it. Rest days show it under the rest card, on This week. The flat map stays as the fallback. ──
let bodyMode = null;       // 'session' | 'week'; null = follow the day
let bodySession = null;
let bodyRestDay = false;
let bodyMountTimer = null;

// Four clear steps (v3.1): untrained, started, building, full. Each colour is about 20 lighter (CIE L*) than the
// one before (14 → 30 → 62 → 82; Started is a muted bronze so the 3D lighting doesn't lift it into copper), so the steps read apart for colour-blind users and in greyscale. Shared by the
// 3D body, the flat map, the post-workout scan and the legend, so colour and legend can never disagree.
const BODY_STEPS = { session: [3, 6], week: [5, 10] };   // sets that reach Building and Full; any set is Started
const BODY_COLORS = ['#2a231e', '#5a4231', '#c08a5a', '#f2c65c'];
let bodyFocus = 0;   // a legend dot tapped: only that step stays lit (0 = all)

function bodyStep(n, mode) {
    const [building, full] = BODY_STEPS[mode];
    return n >= full ? 3 : n >= building ? 2 : n > 0 ? 1 : 0;
}

// { group: step 1–3 } for the groups trained; with a focus, only the groups at that step
function bodyWeights(sets, mode, focus = 0) {
    return Object.fromEntries(Object.entries(sets).map(([g, n]) => [g, bodyStep(n, mode)])
        .filter(([, step]) => step > 0 && (!focus || step === focus)));
}

function bodyLegendHtml(mode) {
    const [building, full] = BODY_STEPS[mode];
    const labels = [`1–${building - 1}`, `${building}–${full - 1}`, `${full}+`];
    return labels.map((label, i) => `
        <button class="bl-step${bodyFocus === i + 1 ? ' on' : ''}" style="--c:${BODY_COLORS[i + 1]}" aria-pressed="${bodyFocus === i + 1}" onclick="setBodyFocus(${i + 1})"><i></i>${label}</button>`).join('')
        + '<span class="bl-unit">sets</span>';
}

let bodyMuscle = null;     // a muscle row tapped: the figure turns to it and only it stays lit
let bodyRowsAll = false;   // "+N more" tapped
let bodyView = '';         // what the picked muscle belongs to: another program, day or view clears it

function setBodyMuscle(group) {
    haptic();
    bodyMuscle = bodyMuscle === group ? null : group;
    bodyFocus = 0;
    renderTodayBody();
    const row = document.querySelector(`#todayMuscles [data-muscle="${group}"]`);
    if (row) row.focus({ preventScroll: true });   // the rows were redrawn: keep the place for VoiceOver
}

function showAllBodyRows() {
    haptic();
    bodyRowsAll = !bodyRowsAll;
    renderTodayBody();
}

function setBodyFocus(step) {
    haptic();
    bodyMuscle = null;
    bodyFocus = bodyFocus === step ? 0 : step;
    renderTodayBody();
}

function renderTodayBody(session = bodySession, restDay = bodyRestDay) {
    const el = document.getElementById('todayMuscles');
    if (!el) return;
    bodySession = session;
    bodyRestDay = restDay;
    const week = weeklyMuscleSets();
    const hasWeek = Object.values(week).some(n => n > 0);
    // Keep the element (and its live canvas) and move it to whichever card is on screen
    // Calm (v4.7): on the card only the figure and a line of muscle names; the details open in a sheet
    const inSheet = typeof todaySheetOpen !== 'undefined' && todaySheetOpen === 'body';
    const home = inSheet ? document.getElementById('todaySheet') : restDay ? document.getElementById('restBody') : document.getElementById('liftView');
    if (el.parentElement !== home) {
        if (restDay || inSheet) home.appendChild(el);
        else home.insertBefore(el, document.getElementById('todayHint'));
    }
    el.classList.toggle('calm', !inSheet);
    if (!session && !hasWeek) {
        if (typeof unmountBody3d === 'function') unmountBody3d();
        el.innerHTML = '';
        return;
    }
    const mode = !session ? 'week' : bodyMode || (restDay ? 'week' : 'session');
    const sets = mode === 'session' ? session.sets : week;
    if (!el.querySelector('.body-hero')) {
        el.innerHTML = `
            <div class="body-hero">
                <div class="bh-main">
                    <div class="body3d">
                        <div class="b3-stage"><span class="b3-corner tl"></span><span class="b3-corner tr"></span><span class="b3-corner bl"></span><span class="b3-corner br"></span></div>
                        <div class="b3-flat"></div>
                    </div>
                    <div class="bh-read"></div>
                    <button class="bh-open" onclick="openTodaySheet('body')" aria-label="Muscles this session"></button>
                </div>
                <button class="bh-caption" onclick="openTodaySheet('body')"></button>
                <div class="bh-legend"></div>
                <div class="bh-sets"></div>
            </div>`;
    }
    const view = [currentUser && currentUser.id, currentProgram, todayDay, mode, restDay].join('|');
    if (view !== bodyView) {
        bodyView = view;
        bodyMuscle = null;
        bodyRowsAll = false;
    }
    const rows = MUSCLE_GROUPS.filter(g => (mode === 'session' ? session.main.includes(g.id) : sets[g.id] > 0))
        .map(g => [g, Math.round((sets[g.id] || 0) * 2) / 2])
        .sort((a, b) => b[1] - a[1]);
    if (bodyMuscle && !rows.some(([g, n]) => g.id === bodyMuscle && n)) bodyMuscle = null;   // always a row to tap it off
    if (bodyMuscle && rows.findIndex(([g]) => g.id === bodyMuscle) >= 4) bodyRowsAll = true;
    const all = bodyWeights(sets, mode, bodyFocus);
    const weights = bodyMuscle ? { [bodyMuscle]: all[bodyMuscle] } : all;
    const shown = bodyRowsAll ? rows : rows.slice(0, 4);
    const missing = mode === 'week' && hasWeek ? MAJOR_GROUPS.filter(g => !week[g]) : [];
    el.querySelector('.b3-flat').innerHTML = bodyMapSvg({ weights, tap: 'openExerciseLibrary', compact: true });
    el.querySelector('.bh-read').innerHTML = `
        ${session ? `<div class="bh-seg" role="group">
            <button class="${mode === 'session' ? 'on' : ''}" onclick="setBodyMode('session')">Session</button>
            <button class="${mode === 'week' ? 'on' : ''}" onclick="setBodyMode('week')">This week</button>
        </div>` : '<span class="bs-kicker">This week</span>'}
        ${shown.map(([g, n]) => `<button class="bs-row${bodyMuscle === g.id ? ' on' : ''}" data-muscle="${g.id}" ${n ? `onclick="setBodyMuscle('${g.id}')" aria-pressed="${bodyMuscle === g.id}"` : 'disabled'}><span class="bs-name">${escapeHtml(g.name)}</span><i></i><strong>${n ? formatNum(n) : '·'}</strong></button>`).join('')}
        ${rows.length > 4 ? `<button class="bs-more" onclick="showAllBodyRows()" aria-expanded="${bodyRowsAll}">${bodyRowsAll ? 'Fewer' : `+${rows.length - shown.length} more`}</button>` : ''}
        ${!rows.length ? '<span class="bh-empty">Nothing trained yet this week</span>' : ''}
        ${missing.length ? `<p class="bh-missing"><span>Not trained this week:</span> ${muscleList(missing)}</p>` : ''}
        <button class="mw-link" onclick="openExerciseLibrary()">Exercise library ›</button>`;
    const names = rows.filter(([, n]) => n).slice(0, 3).map(([g]) => tr(g.name));
    el.querySelector('.bh-caption').innerHTML = `${escapeHtml(names.length ? names.join(' · ') : tr('Nothing trained yet this week'))} <span aria-hidden="true">›</span>`;
    const legend = el.querySelector('.bh-legend');
    legend.innerHTML = bodyLegendHtml(mode);
    legend.classList.toggle('focused', !!bodyFocus);
    el.querySelector('.bh-sets').innerHTML = hasWeek ? muscleSetsHtml(week) : '';
    const box = el.querySelector('.body3d');
    if (typeof mountBody3d !== 'function' || (navigator.connection && navigator.connection.saveData)) return;
    // The first load waits a moment, so the page and the Start button are there first
    if (typeof aimBody3d === 'function') aimBody3d(bodyMuscle);
    if (window.THREE) mountBody3d(box, weights);
    else {
        clearTimeout(bodyMountTimer);
        // Not while the quote is leaving: the 3D model waits until the app has settled
        const whenSettled = () => {
            const splash = document.getElementById('splash');
            if (splash && !splash.classList.contains('hide')) bodyMountTimer = setTimeout(whenSettled, 300);
            else bodyMountTimer = setTimeout(() => mountBody3d(box, weights), 1400);
        };
        whenSettled();
    }
}

function setBodyMode(mode) {
    haptic();
    bodyMode = mode;
    bodyFocus = 0;
    bodyMuscle = null;
    bodyRowsAll = false;
    renderTodayBody();
}

// Sets per muscle over the last 7 days against about 10–20 hard sets (10+ was the top group for growth in
// Schoenfeld 2017; ~20 as the upper end is a coaching convention for recovery). Supporting work counts half.
let muscleSetsOpen = false;

function muscleSetsHtml(sets) {
    const groups = MUSCLE_GROUPS.filter(g => sets[g.id] || MAJOR_GROUPS.includes(g.id))
        .map(g => ({ ...g, n: Math.round((sets[g.id] || 0) * 2) / 2 }))
        .sort((a, b) => b.n - a.n);
    if (!groups.some(g => g.n)) return '';
    const status = n => n >= 20 ? ['high', 'A lot'] : n >= 10 ? ['in', 'In range'] : n > 0 ? ['low', 'Room to add'] : ['none', 'None yet'];
    return `
        <details class="mw-sets" ${muscleSetsOpen ? 'open' : ''} ontoggle="muscleSetsOpen = this.open">
            <summary><span>Sets per muscle</span><small>10–20 a week</small></summary>
            ${groups.map(g => {
                const [cls, label] = status(g.n);
                return `
                <div class="ms-row ${cls}">
                    <span class="ms-name">${escapeHtml(g.name)}</span>
                    <span class="ms-bar"><i style="width:${Math.min(100, g.n / 20 * 100)}%"></i><b></b></span>
                    <span class="ms-n">${formatNum(g.n)}</span>
                    <span class="ms-status">${label}</span>
                </div>`;
            }).join('')}
            <p class="ms-note">Hard sets in the last 7 days; supporting muscles count half. More sets bring more growth, with 10 or more a week in the top group.</p>
        </details>`;
}
