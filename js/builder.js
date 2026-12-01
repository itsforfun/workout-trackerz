// ════════════════════════════════════════════
//  PROGRAM BUILDER (your own programs)
// ════════════════════════════════════════════

// Saved in workout_data._customPrograms[id] = { name, days: [names], exercises: [{ id, day, name,
// sets, repMin, repMax, rest, unit, thresholds?, standardGender?, bar?, swapKey?, note? }] }.
// registerCustomPrograms() turns them into normal PROGRAMS entries, so tracking, workout mode,
// progression, charts, swaps and plates all work the same as for the built-in programs.

const UNIT_CHOICES = [
    ['kg', 'Machine or barbell'],
    ['kg/DB', 'Dumbbells (per hand)'],
    ['kg/side', 'Per side / per arm'],
    ['reps/+kg', 'Bodyweight (reps)'],
    ['kg+', 'Added weight on bodyweight'],
];
const REP_CHOICES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 18, 20, 25, 30];
const REST_CHOICES = [0.5, 1, 1.5, 2, 2.5, 3, 4];
const ARROW_ICON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';
const CHEVRON_UP = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 15l6-6 6 6"/></svg>';
const CHEVRON_DOWN = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';

function randomId(length = 6) {
    return Array.from(crypto.getRandomValues(new Uint8Array(length)), b => (b % 36).toString(36)).join('');
}

function registerCustomPrograms(defs = allData._customPrograms) {
    Object.keys(PROGRAMS).forEach(id => { if (PROGRAMS[id].custom) delete PROGRAMS[id]; });
    Object.entries(defs || {}).forEach(([id, def]) => { PROGRAMS[id] = buildCustomProgram(def); });
}

function buildCustomProgram(def) {
    const days = def.days.length;
    return {
        name: def.name,
        subtitle: `Your program · ${days} day${days === 1 ? '' : 's'}`,
        gender: (userProfile && userProfile.gender) || 'male',
        heroTitle: escapeHtml(def.name.toUpperCase()),
        heroSubtitle: 'Built by you',
        days: def.days,
        custom: true,
        exercises: def.exercises.map(e => ({
            id: e.id,
            day: e.day,
            name: e.name,
            meta: `${e.sets}×${e.repMin}${e.repMax > e.repMin ? '-' + e.repMax : ''}${e.per ? '/' + e.per : ''}, ${e.rest}min`,
            unit: e.unit,
            thresholds: e.thresholds || null,
            standardGender: e.standardGender,
            bar: !!e.bar,
            swapKey: e.swapKey,
            note: e.note || '',
            per: e.per,
            repLabel: e.repLabel,
        })),
    };
}

// Every exercise the app knows: built-in program exercises (with strength standards, preferring
// the user's gender) plus the swap alternatives (no standards)
function exerciseLibrary() {
    const gender = (userProfile && userProfile.gender) || 'male';
    const byName = new Map();
    Object.values(PROGRAMS)
        .filter(prog => !prog.custom)
        .sort((a, b) => (a.gender === gender ? 0 : 1) - (b.gender === gender ? 0 : 1))
        .forEach(prog => prog.exercises.forEach(ex => {
            if (byName.has(ex.name)) return;
            const p = getPrescription(ex);
            byName.set(ex.name, {
                name: ex.name, unit: ex.unit, thresholds: ex.thresholds, standardGender: prog.gender,
                bar: !!ex.bar, swapKey: ex.id, note: ex.alternates ? '' : (ex.note || ''), per: ex.per, repLabel: ex.repLabel,
                sets: p.sets, repMin: p.repMin || 8, repMax: p.repMax || 12, rest: Math.max(0.5, Math.round(p.restSec / 30) / 2),
            });
        }));
    Object.values(SWAPS).flat().forEach(([name, unit, bar, assist]) => {
        if (!byName.has(name) && !assist) byName.set(name, { name, unit, bar: !!bar, sets: 3, repMin: 8, repMax: 12, rest: 2 });
    });
    // The full library (js/library.js); exercises that came from a program keep their tiers and notes
    LIBRARY_BY_NAME.forEach(entry => {
        if (entry.unit === 'kg assist') return;
        const known = byName.get(entry.name);
        if (known) Object.assign(known, { equipment: entry.equipment, family: entry.family, focus: entry.focus });
        else byName.set(entry.name, { name: entry.name, unit: entry.unit, equipment: entry.equipment, family: entry.family, focus: entry.focus,
            bar: entry.equipment === 'bb' && !/plate|landmine|meadows|t-bar/i.test(entry.name),
            ...(HOLD_EXERCISE.test(entry.name) ? { sets: 3, repMin: 20, repMax: 45, rest: 1, repLabel: 's' }
                : { sets: 3, repMin: 8, repMax: 12, rest: entry.equipment === 'bb' ? 2.5 : 2 }),
            ...(entry.name.includes('Carry') ? { repLabel: 'm' } : {}) });
    });
    byName.forEach(e => {
        if (!e.equipment) e.equipment = equipmentFor(e.name);
        if (!e.family) e.family = familyForMove(guideMove(e.name));
        e.muscles = exerciseMuscles(e.name);
    });
    return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name));
}

// Program exercises that aren't in the library join the family whose first exercise moves the same way
function familyForMove(move) {
    if (!familyForMove.map) {
        familyForMove.map = {};
        LIBRARY_FAMILIES.forEach(([id, , list]) => list.forEach(([name]) => {
            const m = guideMove(name);
            if (m && !familyForMove.map[m]) familyForMove.map[m] = id;
        }));
    }
    return familyForMove.map[move] || '';
}

// Library order (most common first) inside a family; exercises from programs only come after
function familyRank(name) {
    if (!familyRank.map) familyRank.map = new Map(LIBRARY.map(([n], i) => [n, i]));
    return familyRank.map.has(name) ? familyRank.map.get(name) : 1e6;
}

// ── Search: ignores case, accents, hyphens and plurals; knows the usual short names ──
const SEARCH_ALIASES = {
    db: 'dumbbell', dumbell: 'dumbbell', bb: 'barbell', kb: 'kettlebell', rdl: 'romanian deadlift', sldl: 'stiff leg deadlift',
    ohp: 'overhead press', pullup: 'pull up', chinup: 'chin up', pushup: 'push up', situp: 'sit up', skullcrusher: 'skull crusher',
    bss: 'bulgarian split squat', ghr: 'glute ham raise', dl: 'deadlift',
};
function searchWords(text) {
    return String(text || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean)
        .map(w => w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w)
        .flatMap(w => (SEARCH_ALIASES[w] || w).split(' '));
}
function oneEditApart(a, b) {
    if (Math.abs(a.length - b.length) > 1) return false;
    let i = 0, j = 0, edits = 0;
    while (i < a.length && j < b.length) {
        if (a[i] === b[j]) { i++; j++; continue; }
        if (++edits > 1) return false;
        if (a.length > b.length) i++;
        else if (b.length > a.length) j++;
        else { i++; j++; }
    }
    return edits + (a.length - i) + (b.length - j) <= 1;
}
// One wrong, missing, extra or swapped letter ("bulgarain")
function nearWord(q, w) {
    if ([-1, 0, 1].some(d => oneEditApart(q, w.slice(0, q.length + d)))) return true;
    const p = w.slice(0, q.length);
    const diff = [...q].map((c, i) => c !== p[i] ? i : -1).filter(i => i >= 0);
    return diff.length === 2 && diff[1] === diff[0] + 1 && q[diff[0]] === p[diff[1]] && q[diff[1]] === p[diff[0]];
}
// Every word typed starts a word of the name (English or French); `loose` allows one wrong letter in longer words
function matchesSearch(entry, query, loose) {
    const words = [...searchWords(entry.name), ...searchWords(tr(entry.name)), ...searchWords(FAMILY_NAMES[entry.family] || ''), ...searchWords(tr(FAMILY_NAMES[entry.family] || ''))];
    return query.every(q => words.some(w => w.startsWith(q) || (loose && q.length >= 5 && nearWord(q, w))));
}

// Equipment for exercises that came from programs but aren't in the library list
function equipmentFor(name) {
    const n = name.toLowerCase();
    if (/smith/.test(n)) return 'sm';
    if (/cable|pulldown|pressdown|face pull/.test(n)) return 'cb';
    if (/machine|leg press|hack|extension|leg curl|pec deck/.test(n)) return 'mc';
    if (/\bdb\b|dumbbell|goblet/.test(n)) return 'db';
    if (/pull-up|chin-up|push-up|dip|bridge|dead bug|hyperextension/.test(n)) return 'bw';
    return 'bb';
}

// ── Program menu: your programs + "build your own" ──
function renderCustomProgramCards() {
    const defs = allData._customPrograms || {};
    const cards = Object.entries(defs).map(([id, def]) => `
        <button class="program-card custom-card" onclick="selectProgram('${id}')">
            <div class="program-top"><span class="program-index">Yours</span><span class="program-tag">${def.days.length} day${def.days.length === 1 ? '' : 's'} · ${def.exercises.length} exercises</span></div>
            <div class="program-title">${escapeHtml(def.name)}</div>
            <div class="program-desc">${def.days.map(escapeHtml).join(' · ')}</div>
            <div class="program-cta">Open program ${ARROW_ICON}<span class="program-edit" onclick="event.stopPropagation(); openBuilder('${id}')">Edit</span></div>
        </button>`).join('');
    document.getElementById('customProgramGrid').innerHTML = cards + `
        <button class="program-card build-card coach-gen" onclick="openGenerator()">
            <div class="build-plus">${achievementIcon('score', 22)}</div>
            <div class="program-title">Build it for me</div>
            <div class="program-desc">Answer five quick questions about your goal, days, equipment and joints. The coach designs the program; you review it before saving.</div>
        </button>
        <button class="program-card build-card" onclick="openBuilder()">
            <div class="build-plus">+</div>
            <div class="program-title">Build your own</div>
            <div class="program-desc">Pick days and exercises from the library or add your own. Tracking, rest timer, progression hints and charts all work the same.</div>
        </button>`;
}

// ── Builder screen ──
let builder = null;   // { id, isNew, name, days: [{ name, exercises: [...] }] }
let pickerDay = 0;
let pickerResults = [];

function openBuilder(id) {
    haptic();
    const def = id && allData._customPrograms && allData._customPrograms[id];
    builder = def
        ? { id, isNew: false, name: def.name, days: def.days.map((name, d) => ({ name, exercises: def.exercises.filter(e => e.day === d).map(e => ({ ...e })) })) }
        : { id: `custom-${randomId()}`, isNew: true, name: '', days: [{ name: 'Day A', exercises: [] }] };
    renderBuilder();
    showScreen('builder');
}

function renderBuilder() {
    const b = builder;
    const scroll = window.scrollY;
    document.getElementById('builderTitle').textContent = b.isNew ? 'New program' : 'Edit program';
    document.getElementById('builderBody').innerHTML = `
        <label class="form-label" for="builderName">Program name</label>
        <input class="form-input" id="builderName" maxlength="40" value="${escapeHtml(b.name)}" placeholder="e.g. Summer Shred" oninput="builder.name = this.value">
        ${b.days.map((day, d) => `
            <div class="bd-day">
                <div class="bd-day-head">
                    <input class="form-input bd-day-name" maxlength="24" value="${escapeHtml(day.name)}" aria-label="Day name" oninput="builder.days[${d}].name = this.value">
                    ${b.days.length > 1 ? `<button class="swap-btn" onclick="removeBuilderDay(${d})">Remove day</button>` : ''}
                </div>
                ${day.exercises.length
                    ? day.exercises.map((ex, i) => builderExerciseHtml(d, i, ex)).join('')
                    : '<p class="bd-empty">No exercises yet.</p>'}
                <button class="wo-add" onclick="openExercisePicker(${d})">+ Add exercise</button>
            </div>`).join('')}
        ${b.days.length < 7 ? '<button class="btn bd-add-day" onclick="addBuilderDay()">+ Add day</button>' : ''}
        ${!b.isNew ? '<button class="btn btn-danger bd-delete" onclick="deleteCustomProgram()">Delete program</button>' : ''}
    `;
    window.scrollTo(0, scroll);
}

function builderExerciseHtml(d, i, ex) {
    const count = builder.days[d].exercises.length;
    const options = (values, current, label = v => v) =>
        values.map(v => `<option value="${v}"${String(v) === String(current) ? ' selected' : ''}>${label(v)}</option>`).join('');
    const field = name => `onchange="setBuilderField(${d}, ${i}, '${name}', this.value)"`;
    return `
        <div class="bd-ex">
            <div class="bd-ex-head">
                <div>
                    <div class="bd-ex-name">${escapeHtml(ex.name)}</div>
                    <div class="bd-ex-sub">${ex.thresholds ? 'Strength tiers included' : 'No strength tiers'}</div>
                </div>
                <div class="bd-ex-tools">
                    <button class="icon-btn" ${i === 0 ? 'disabled' : ''} onclick="moveBuilderExercise(${d}, ${i}, -1)" aria-label="Move up">${CHEVRON_UP}</button>
                    <button class="icon-btn" ${i === count - 1 ? 'disabled' : ''} onclick="moveBuilderExercise(${d}, ${i}, 1)" aria-label="Move down">${CHEVRON_DOWN}</button>
                    <button class="icon-btn" onclick="removeBuilderExercise(${d}, ${i})" aria-label="Remove">${CLOSE_ICON}</button>
                </div>
            </div>
            <div class="bd-fields">
                <label>Sets<select ${field('sets')}>${options([1, 2, 3, 4, 5, 6], ex.sets)}</select></label>
                <label>Reps<span class="bd-range"><select ${field('repMin')}>${options(REP_CHOICES, ex.repMin)}</select>–<select ${field('repMax')}>${options(REP_CHOICES, ex.repMax)}</select></span></label>
                <label>Rest<select ${field('rest')}>${options(REST_CHOICES, ex.rest, v => `${v} min`)}</select></label>
                <label>Weight<select ${field('unit')}>${UNIT_CHOICES.map(([v, l]) => `<option value="${v}"${v === ex.unit ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
            </div>
        </div>
    `;
}

function setBuilderField(d, i, name, value) {
    const ex = builder.days[d].exercises[i];
    ex[name] = name === 'unit' ? value : Number(value);
    if (name === 'repMin' && ex.repMax < ex.repMin) ex.repMax = ex.repMin;
    if (name === 'repMax' && ex.repMin > ex.repMax) ex.repMin = ex.repMax;
    // Strength standards only make sense in the unit they were written for
    if (name === 'unit') ex.thresholds = null;
    renderBuilder();
}

function moveBuilderExercise(d, i, delta) {
    haptic();
    const list = builder.days[d].exercises;
    [list[i], list[i + delta]] = [list[i + delta], list[i]];
    renderBuilder();
}

function removeBuilderExercise(d, i) {
    haptic();
    builder.days[d].exercises.splice(i, 1);
    renderBuilder();
}

function addBuilderDay() {
    haptic();
    builder.days.push({ name: `Day ${String.fromCharCode(65 + builder.days.length)}`, exercises: [] });
    renderBuilder();
}

function removeBuilderDay(d) {
    if (builder.days[d].exercises.length && !confirm(`Remove ${builder.days[d].name || 'this day'} and its exercises?`)) return;
    builder.days.splice(d, 1);
    renderBuilder();
}

function cancelBuilder() {
    if (!confirm('Leave without saving?')) return;
    builder = null;
    renderCustomProgramCards();
    showScreen('selector');
}

function saveBuilder() {
    const b = builder;
    const name = b.name.trim();
    if (!name) {
        showToast('Give your program a name');
        document.getElementById('builderName').focus();
        return;
    }
    if (b.days.some(day => !day.exercises.length)) {
        showToast('Every day needs at least one exercise');
        return;
    }
    metaFor('_customPrograms')[b.id] = {
        name,
        days: b.days.map((day, i) => day.name.trim() || `Day ${i + 1}`),
        exercises: b.days.flatMap((day, d) => day.exercises.map(e => ({ ...e, day: d }))),
    };
    registerCustomPrograms();
    builder = null;
    haptic();
    scheduleSave();
    if (b.isNew || currentProgram !== b.id) {
        selectProgram(b.id);
    } else {
        openProgram();
    }
    showToast(b.isNew ? 'Program created' : 'Program saved');
}

function deleteCustomProgram() {
    const b = builder;
    if (!confirm(`Delete "${b.name}" and all the numbers logged in it? This can't be undone.`)) return;
    delete metaFor('_customPrograms')[b.id];
    delete allData[b.id];
    registerCustomPrograms();
    if (currentProgram === b.id) currentProgram = null;
    builder = null;
    scheduleSave();
    renderCustomProgramCards();
    showScreen('selector');
    showToast('Program deleted');
}

// ── Exercise library: picks exercises for the builder, or browses on its own (from Progress) ──
let pickerMode = 'pick';      // 'pick' adds to a builder day, 'browse' opens the guide, 'swap' swaps a workout exercise
let pickerOpenFamilies = new Set();   // families unfolded in the list
let pickerSwapSlot = null;
let pickerFound = [];         // every exercise that fits the filters, in list order
let pickerGroup = '';         // muscle group filter
let pickerEquipment = '';     // equipment filter

function openExercisePicker(d) {
    pickerDay = d;
    openLibrarySheet('pick', '');
}

function openExerciseLibrary(group = '') {
    openLibrarySheet('browse', typeof group === 'string' ? group : '');
}

function openLibrarySheet(mode, group) {
    haptic();
    pickerMode = mode;
    pickerGroup = group;
    pickerEquipment = '';
    pickerOpenFamilies = new Set();
    document.getElementById('pickerTitle').textContent = mode === 'pick' ? 'Add exercise' : mode === 'swap' ? 'Swap exercise' : 'Exercise library';
    document.getElementById('pickerCustomForm').style.display = mode === 'pick' ? '' : 'none';
    document.getElementById('pickerSearch').value = '';
    document.getElementById('pickerCustom').value = '';
    renderPickerList();
    document.getElementById('pickerModal').classList.add('active');
}

function setPickerGroup(group) {
    haptic();
    pickerGroup = pickerGroup === group ? '' : group;
    renderPickerList();
}

function setPickerEquipment(code) {
    haptic();
    pickerEquipment = pickerEquipment === code ? '' : code;
    renderPickerList();
}

function closePicker() {
    document.getElementById('pickerModal').classList.remove('active');
}

function togglePickerFamily(id) {
    haptic();
    if (pickerOpenFamilies.has(id)) pickerOpenFamilies.delete(id);
    else pickerOpenFamilies.add(id);
    renderPickerList();
}

function renderPickerList() {
    const query = searchWords(document.getElementById('pickerSearch').value);
    const all = exerciseLibrary();
    const fits = e => (!pickerGroup || e.muscles.main.includes(pickerGroup) || e.muscles.extra.includes(pickerGroup))
        && (!pickerEquipment || e.equipment === pickerEquipment);
    let found = pickerFound = all.filter(e => fits(e) && (!query.length || matchesSearch(e, query, false)));
    if (query.length && !found.length) found = pickerFound = all.filter(e => fits(e) && matchesSearch(e, query, true));
    // Search order: the exact name, then names that start with what was typed, then the usual order
    const typed = query.join(' ');
    const closeness = e => { const n = searchWords(e.name).join(' '); return n === typed ? 0 : n.startsWith(typed) ? 1 : 2; };
    if (query.length) found.sort((a, b) => closeness(a) - closeness(b) || familyRank(a.name) - familyRank(b.name));
    if (pickerGroup) found.sort((a, b) => (b.muscles.main.includes(pickerGroup) ? 1 : 0) - (a.muscles.main.includes(pickerGroup) ? 1 : 0));
    document.getElementById('pickerMap').innerHTML = bodyMapSvg({ selected: pickerGroup, tap: 'setPickerGroup', compact: true });
    document.getElementById('pickerMuscles').innerHTML = MUSCLE_GROUPS.map(g =>
        `<button class="lib-chip${pickerGroup === g.id ? ' on' : ''}" onclick="setPickerGroup('${g.id}')">${escapeHtml(g.name)}</button>`).join('');
    document.getElementById('pickerEquipment').innerHTML = Object.entries(EQUIPMENT).map(([code, label]) =>
        `<button class="lib-chip${pickerEquipment === code ? ' on' : ''}" onclick="setPickerEquipment('${code}')">${escapeHtml(label)}</button>`).join('');
    document.getElementById('pickerCount').textContent = `${found.length} of ${all.length} exercises`;
    const chosen = document.querySelector('#pickerMuscles .on');
    // Centred by hand, and again once the sheet is laid out: scrollIntoView ran while it was still hidden and cut the chip off
    const centreChip = () => { const row = document.getElementById('pickerMuscles'); row.scrollLeft = chosen.offsetLeft - row.offsetLeft - (row.clientWidth - chosen.offsetWidth) / 2; };
    if (chosen) { centreChip(); requestAnimationFrame(centreChip); }
    pickerResults = [];
    const row = e => {
        const i = pickerResults.push(e) - 1;
        const action = pickerMode === 'pick' ? `addLibraryExercise(${i})` : pickerMode === 'swap' ? `swapFromLibrary(${i})` : `openLibraryGuide(pickerResults[${i}].name)`;
        return `
            <div class="lib-row">
                <button class="lib-main" onclick="${action}">
                    <span>${escapeHtml(e.name)}${e.focus ? ` <em class="lib-focus">${escapeHtml(e.focus)}</em>` : ''}</span>
                    <small>${muscleList(e.muscles.main)}${e.muscles.main.length ? ' · ' : ''}<span>${escapeHtml(EQUIPMENT[e.equipment] || '')}</span>${e.thresholds ? ' · <span>tiers</span>' : ''}</small>
                </button>
                <button class="lib-info" onclick="openLibraryGuide(pickerResults[${i}].name)" aria-label="How to">${pickerMode !== 'browse' ? INFO_ICON : ''}</button>
            </div>`;
    };
    let html;
    if (query.length) html = found.map(row).join('');      // searching: one flat list
    else {
        // Browsing: one row per movement family, unfolded on tap
        const families = new Map();
        found.forEach(e => {
            const key = e.family || e.name;
            if (!families.has(key)) families.set(key, []);
            families.get(key).push(e);
        });
        const order = [...families.entries()].map(([key, list]) => ({ key, list: list.sort((a, b) => familyRank(a.name) - familyRank(b.name) || a.name.localeCompare(b.name)) }));
        const familyIndex = id => { const i = LIBRARY_FAMILIES.findIndex(([f]) => f === id); return i < 0 ? 1e6 : i; };
        order.sort((a, b) => familyIndex(a.key) - familyIndex(b.key));
        if (pickerGroup) order.sort((a, b) => (b.list.some(e => e.muscles.main.includes(pickerGroup)) ? 1 : 0) - (a.list.some(e => e.muscles.main.includes(pickerGroup)) ? 1 : 0));
        html = order.map(({ key, list }) => {
            if (list.length === 1 || !FAMILY_NAMES[key]) return list.map(row).join('');
            const open = pickerOpenFamilies.has(key);
            return `
            <div class="lib-family${open ? ' open' : ''}">
                <button class="lib-fam-head" onclick="togglePickerFamily('${key}')" aria-expanded="${open}">
                    <span>${escapeHtml(FAMILY_NAMES[key])}</span>
                    <small>${list.length} ways</small>
                </button>
                ${open ? `<div class="lib-fam-list">${list.map(row).join('')}</div>` : ''}
            </div>`;
        }).join('');
    }
    document.getElementById('pickerList').innerHTML = html
        || `<p class="bd-empty">${pickerMode === 'pick' ? 'Nothing found. Type it below to add your own.' : 'Nothing found.'}</p>`;
}

const INFO_ICON = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><path d="M12 8h.01"/></svg>';

function addToBuilderDay(entry) {
    const list = builder.days[pickerDay].exercises;
    const taken = new Set(builder.days.flatMap(day => day.exercises.map(e => e.id)));
    let id;
    do { id = `${slugify(entry.name)}-${randomId(4)}`; } while (taken.has(id));
    list.push({
        id, name: entry.name, unit: entry.unit || 'kg', sets: entry.sets || 3, repMin: entry.repMin || 8, repMax: entry.repMax || 12,
        rest: entry.rest || 2, thresholds: entry.thresholds || null, standardGender: entry.standardGender,
        bar: !!entry.bar, swapKey: entry.swapKey, note: entry.note || '', per: entry.per, repLabel: entry.repLabel,
    });
    haptic();
    renderBuilder();
    showToast(`Added ${entry.name}`);
}

function addLibraryExercise(i) {
    addToBuilderDay(pickerResults[i]);
}

function addCustomExercise(event) {
    event.preventDefault();
    const name = document.getElementById('pickerCustom').value.trim();
    if (!name) return;
    addToBuilderDay({ name });
    document.getElementById('pickerCustom').value = '';
}
