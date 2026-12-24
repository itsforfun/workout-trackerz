// ════════════════════════════════════════════
//  SUPABASE INITIALIZATION
// ════════════════════════════════════════════

// Shown at the bottom of Settings so you can tell which version a phone is running.
// Bump it with every deploy.
const APP_VERSION = '4.7 · 24 Dec';

const SUPABASE_URL = 'https://hcwbcxhblfjpdlkwykez.supabase.co';
const SUPABASE_KEY = 'sb_publishable_mEe_5g2UITyp5O-F9YRhRg_wTQWuOtf';

// The CDN library already owns the global name `supabase`. Declaring `let supabase`
// here throws "Identifier 'supabase' has already been declared" and kills the whole
// script (shown as "Script error." in sandboxed previews), so our client is `sb`.
let sb = null;
try {
    sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
} catch (error) {
    console.error('Supabase init error:', error);
}

// Charts draw on a canvas, so the page translator never sees their text: labels, axis titles and whatever
// the tooltip callbacks return are translated here before each draw (the language engine is in js/i18n.js)
const translatedCallbacks = new WeakSet();
let chartI18nDone = false;
function registerChartI18n() {
if (!PACK || !window.Chart || chartI18nDone) return;
chartI18nDone = true;
Chart.register({
    id: 'i18n',
    beforeUpdate(chart) {
        const data = chart.data;
        if (data.labels) data.labels = data.labels.map(l => (typeof l === 'string' ? tr(l) : l));
        data.datasets.forEach(ds => { if (typeof ds.label === 'string') ds.label = tr(ds.label); });
        const options = chart.config.options || {};
        Object.values(options.scales || {}).forEach(scale => {
            if (scale.title && typeof scale.title.text === 'string') scale.title.text = tr(scale.title.text);
        });
        const callbacks = options.plugins && options.plugins.tooltip && options.plugins.tooltip.callbacks;
        if (callbacks && !translatedCallbacks.has(callbacks)) {
            translatedCallbacks.add(callbacks);
            Object.keys(callbacks).forEach(key => {
                const original = callbacks[key];
                if (typeof original !== 'function') return;
                callbacks[key] = function (...args) {
                    const out = original.apply(this, args);
                    return typeof out === 'string' && out ? tr(out) : out;
                };
            });
        }
    },
});
}
registerChartI18n();

// Chart.js (~200 KB) is only needed on Progress and Steps, so it loads the first time a chart is drawn.
// Returns true when it's ready; otherwise starts loading and calls redraw once it's there.
const CHART_SRC = 'https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.1/chart.umd.min.js';
let chartLoading = null;
function whenChartReady(redraw) {
    if (window.Chart) return true;
    if (!chartLoading) {
        chartLoading = new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = CHART_SRC;
            script.onload = resolve;
            script.onerror = () => { chartLoading = null; reject(new Error('Chart.js did not load')); };
            document.head.appendChild(script);
        }).then(registerChartI18n);
    }
    chartLoading.then(redraw, () => { /* offline before the first chart: the numbers still show */ });
    return false;
}

// ── Error reports: anything that breaks on a phone lands in the private error_log table
// (supabase-errors-setup.sql; only readable in the Supabase dashboard). At most 5 per page load, no repeats.
const reportedErrors = new Set();
function reportError(message, source = '', stack = '') {
    if (!sb || reportedErrors.size >= 5 || /[?&]test\b/.test(location.search)) return;
    const key = `${message}|${source}`;
    if (reportedErrors.has(key)) return;
    reportedErrors.add(key);
    sb.from('error_log').insert({
        user_id: typeof currentUser !== 'undefined' && currentUser ? currentUser.id : null,
        version: APP_VERSION,
        message: String(message).slice(0, 500),
        source: String(source).slice(0, 300),
        stack: String(stack || '').slice(0, 2000),
        screen: (document.querySelector('.screen.active') || {}).id || '',
        agent: navigator.userAgent.slice(0, 300),
    }).then(() => {}, () => {});
}
window.addEventListener('error', e => {
    // "Script error." with no details comes from other sites' scripts (browser extensions, CDNs): nothing to fix here
    if (e.message === 'Script error.' && !e.filename) return;
    reportError(e.message, `${e.filename || ''}:${e.lineno || 0}:${e.colno || 0}`, e.error && e.error.stack);
});
window.addEventListener('unhandledrejection', e => {
    const reason = e.reason || {};
    // Lost connections are normal at the gym; the app already keeps changes on the phone and retries
    if (/fetch|network|load failed/i.test(String(reason.message || reason))) return;
    reportError(reason.message || String(reason), 'promise', reason.stack);
});

// ════════════════════════════════════════════
//  STATE
// ════════════════════════════════════════════

let currentUser = null;
let userProfile = null;     // { gender, age, weight (kg), height (cm), units: 'kg' | 'lb' }
let currentProgram = null;  // key of PROGRAMS, or null when no program is chosen
// Everything in user_data.workout_data:
// {
//   [programId]: { [exerciseId]: { [week 0-11]: entry } },
//   _sessions:   { [programId]: [{ date, day, week, type: 'workout'|'mobility', minutes, sets }] },
//   _cycleStart: { [programId]: 'YYYY-MM-DD' },
//   _archive:    { [programId]: [{ start, end, data }] },   // finished 12-week cycles
//   _bodyweight: [{ date, kg }],
// }
// An entry is either a plain string (weight only, older data) or
// { kg: "60", sets: [{ kg: "60", reps: "8" }], date: "YYYY-MM-DD" } from workout mode.
// For pull-ups ('reps/+kg') the tracked value is reps and set.kg is the added weight.
let allData = {};
const WEEKS = 12;
let offlineMode = false;    // running from the phone's cached copy, cloud unreachable

// The page was opened from a "reset password" email link
let recoveryMode = location.hash.includes('type=recovery');

function progData() {
    if (!allData[currentProgram]) allData[currentProgram] = {};
    return allData[currentProgram];
}

function metaFor(key) {
    if (!allData[key]) allData[key] = {};
    return allData[key];
}

function programSessions() {
    const sessions = metaFor('_sessions');
    if (!sessions[currentProgram]) sessions[currentProgram] = [];
    return sessions[currentProgram];
}

const PLAY_ICON = '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4.5v15l13-7.5z"/></svg>';
const CHECK_ICON = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
const CLOSE_ICON = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';

function escapeHtml(value) {
    return String(value)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function appUrl() {
    // Keeps the GitHub Pages sub-path (e.g. /workout-trackerz/)
    return location.origin + location.pathname;
}

function formatNum(n) {
    return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

// ── Dates (local time, stored as YYYY-MM-DD) ──
function todayStr(d = new Date()) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function parseDate(s) {
    const [y, m, d] = s.split('-').map(Number);
    return new Date(y, m - 1, d);
}
function daysBetween(a, b) {
    return Math.round((parseDate(b) - parseDate(a)) / 86400000);
}
function addDays(s, n) {
    const d = parseDate(s);
    d.setDate(d.getDate() + n);
    return todayStr(d);
}
function mondayOf(s) {
    const d = parseDate(s);
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    return todayStr(d);
}
function prettyDate(s) {
    return parseDate(s).toLocaleDateString(LOCALE, { day: 'numeric', month: 'short' });
}

// ── Units: everything is stored in kg; lb is display only ──
const LB_PER_KG = 2.20462;

function usesLb() {
    return !!(userProfile && userProfile.units === 'lb');
}
function unitLabel(unit) {
    return usesLb() ? unit.replace('kg', 'lb') : unit;
}
function kgToDisplay(kg) {
    const n = parseFloat(kg);
    if (isNaN(n)) return '';
    return formatNum(usesLb() ? Math.round(n * LB_PER_KG * 10) / 10 : n);
}
function displayToKg(value) {
    const n = parseFloat(value);
    if (isNaN(n)) return null;
    return usesLb() ? Math.round((n / LB_PER_KG) * 1000) / 1000 : n;
}

// Pull-ups are tracked in reps; their set weight is "+kg" added on top of bodyweight
function isRepsBased(ex) {
    return ex.unit === 'reps/+kg';
}
function trackerUnit(ex) {
    return isRepsBased(ex) ? 'reps' : unitLabel(ex.unit);
}
function trackerToDisplay(ex, value) {
    if (isRepsBased(ex)) {
        const n = parseFloat(value);
        return isNaN(n) ? (value || '') : formatNum(n);
    }
    return kgToDisplay(value);
}
// What a reps-based exercise counts: seconds for holds (plank, wall sit), else reps
function repWord(ex) {
    return ex && ex.repLabel === 's' ? 'sec' : 'reps';
}
function setWeightUnit(ex) {
    return isRepsBased(ex) ? unitLabel('+kg') : unitLabel(ex.unit);
}

// ════════════════════════════════════════════
//  STRENGTH STANDARDS CALCULATOR
// ════════════════════════════════════════════

// Pull-ups (reps / added kg) and hyperextensions (added kg) are measured on top of
// bodyweight, so heavier lifters are already doing more work — don't scale them.
const UNSCALED_UNITS = ['reps/+kg', 'kg+'];

function getBaseWeight(gender) {
    // Reference bodyweights the base thresholds were written for
    return gender === 'male' ? 95 : 65;
}

function getStrengthMultiplier(gender) {
    // Allometric scaling (Wilks-like): diminishing returns at higher bodyweights
    return Math.pow(userProfile.weight / getBaseWeight(gender), 0.67);
}

// The user's sex from the profile ('male' | 'female'), or null when not set
function userGender() {
    const g = userProfile && userProfile.gender;
    return g === 'female' || g === 'male' ? g : null;
}

// The goal from the profile: 'fatloss' | 'muscle' | 'recomp' | 'strength' | 'general' (maintain, the default)
function userGoal() {
    const g = userProfile && userProfile.goal;
    return ['fatloss', 'muscle', 'recomp', 'strength'].includes(g) ? g : 'general';
}

// Weekly cardio target, chosen in Settings; until then it follows the goal (light for muscle and strength,
// the WHO 150 minutes otherwise). Off removes the Cardio ring, its part of the score and cardio quests.
const CARDIO_LEVELS = { off: 0, light: 60, standard: 150, high: 300 };
function userCardio() {
    const c = userProfile && userProfile.cardio;
    if (c in CARDIO_LEVELS) return c;
    return ['muscle', 'strength'].includes(userGoal()) ? 'light' : 'standard';
}
function cardioTarget() {
    return CARDIO_LEVELS[userCardio()];
}

// Daily habits come from your goal, not your program: fat loss or muscle depends on eating, sleep and
// movement, and every program works with every goal. The first habit is always steps (ticked by itself
// once the step goal is synced). Protein is personalised to bodyweight and goal (ISSN 2026 position stand:
// 1.2–1.6 g/kg for general health, 1.6–2.2 with lifting, more in a deficit; 1.8–2.4 is our pick there).
// Kept to six, in a fixed order, because ticks are stored by position (_habits[date] = [indexes]).
const PROTEIN_RANGE = { general: [1.2, 1.6], muscle: [1.6, 2.2], strength: [1.6, 2.2], fatloss: [1.8, 2.4], recomp: [1.8, 2.4] };

function dailyHabits() {
    const kg = userProfile && userProfile.weight;
    const round5 = n => Math.round(n / 5) * 5;
    const [low, high] = PROTEIN_RANGE[userGoal()];
    const protein = kg ? `${round5(kg * low)}–${round5(kg * high)} g protein` : 'Protein at every meal';
    const steps = `Hit your step goal (${stepGoal().toLocaleString(LOCALE)})`;
    const desk = 'Stand or walk 1–2 min every hour at the desk';
    return {
        fatloss: [steps, protein, 'Eat up to ~500 kcal under maintenance (lose ~0.5% of bodyweight a week)', 'Vegetables or fruit at two meals', '7+ hours sleep', 'Water or zero-calorie drinks, not sugary ones'],
        muscle: [steps, protein, 'Eat a little over maintenance (gain ~0.25–0.5% of bodyweight a week)', 'Protein and carbs within a few hours of training', '7+ hours sleep', desk],
        recomp: [steps, protein, 'Eat around maintenance or slightly under (weight steady, waist slowly down)', 'Beat last week on one lift: a rep or a little weight', '7+ hours sleep', 'Vegetables or fruit at two meals'],
        strength: [steps, protein, 'Eat enough to recover (around maintenance)', '7+ hours sleep', desk, '5 minutes of mobility for your tightest spot'],
        general: [steps, protein, 'Eat around maintenance (weight steady within ~1 kg)', 'Vegetables or fruit at two meals', '7+ hours sleep', desk],
    }[userGoal()];
}

// Standards are written for one reference lifter (95 kg man or 65 kg woman). When the user's sex differs
// (a woman on a men's program, or the other way round), they are converted at equal bodyweight: women lift
// about 70% of men's numbers on upper-body lifts, about 80% on lower-body lifts and about 40% of the reps on
// pull-ups. Approximations from strength-standard tables, like the thresholds themselves.
const SEX_FACTOR = { upper: 0.7, lower: 0.8, reps: 0.4 };
const LOWER_BODY = ['gl', 'qd', 'hm', 'ad', 'cf'];

function sexFactor(exercise, standardGender) {
    const user = userGender();
    if (!user || user === standardGender) return 1;
    const kind = isRepsBased(exercise) ? 'reps'
        : exerciseMuscles(exercise.name).main.some(g => LOWER_BODY.includes(g)) ? 'lower' : 'upper';
    return user === 'female' ? SEX_FACTOR[kind] : 1 / SEX_FACTOR[kind];
}

function getThresholds(exercise) {
    if (!exercise.thresholds) return null;
    // The reference lifter the thresholds were written for (custom programs keep the source program's)
    const standardGender = exercise.standardGender || PROGRAMS[currentProgram].gender;
    const factor = sexFactor(exercise, standardGender);
    if (isRepsBased(exercise)) return exercise.thresholds.map(t => Math.max(1, Math.round(t * factor)));
    // Bodyweight scaling, except for lifts measured on top of bodyweight
    const multiplier = !userProfile || !userProfile.weight || UNSCALED_UNITS.includes(exercise.unit)
        ? 1 : getStrengthMultiplier(standardGender);
    return exercise.thresholds.map(t => Math.round(t * multiplier * factor * 10) / 10);
}

// ════════════════════════════════════════════
//  NAVIGATION
// ════════════════════════════════════════════

const SCREENS = {
    loading: 'loadingScreen',
    auth: 'authScreen',
    profile: 'profileScreen',
    selector: 'programSelector',
    app: 'mainApp',
    workout: 'workoutScreen',
    builder: 'builderScreen',
    trophy: 'trophyScreen',
    odyssey: 'odysseyScreen',
    cardio: 'cardioScreen',
    summary: 'summaryScreen',
    prologue: 'prologueScreen',
};

// Marks the page as scrolled, which turns on the fade under the status bar (see body::before)
window.addEventListener('scroll', () => document.body.classList.toggle('scrolled', window.scrollY > 8), { passive: true });

// Kept on the phone so the opening quote, shown before sign-in finishes, can follow it too
function rememberGender() {
    try { localStorage.setItem('odyr_gender', userGender() || ''); } catch (e) { /* private mode */ }
}

// Every program card shows the same key facts in the same place: difficulty (bars + name) and days a week
// in the tag; split, session length and equipment underneath. Filled from the program's own fields.
const PROGRAM_LEVELS = ['', 'Beginner', 'Intermediate', 'Advanced'];

function programTagHtml(p) {
    const bars = [1, 2, 3].map(n => `<i${n <= p.level ? ' class="on"' : ''}></i>`).join('');
    return `<span class="lvl" aria-hidden="true">${bars}</span><span>${PROGRAM_LEVELS[p.level]}</span> · <span>${p.perWeek}</span>`;
}

// One line emblem per program, drawn for the app (32×32, gold line)
const PROGRAM_EMBLEMS = {
    male: '<path d="M16 27c-5 0-8-3.4-8-7.6 0-5.4 5.4-7 6-13.4 4.6 2.6 5.6 6 5 8.6 1.4-.4 2-1.4 2.2-2.6 2 2.2 2.8 4.8 2.8 7.4C24 23.6 21 27 16 27z"/><path d="M16 27c-2 0-3.4-1.6-3.4-3.6 0-2.4 2.4-3.2 3-5.6 2.4 1.6 3.8 3.4 3.8 5.6 0 2-1.4 3.6-3.4 3.6z"/>',
    female: '<path d="M6 26C8 14 14 7 26 5c-.6 8-4.6 15.4-13 16.4"/><path d="M6 26c4-7 8.4-11 14-15"/><path d="M11.6 18.4l5.6.4M14.6 14.8l5.6.2"/>',
    maleTotalBody: '<path d="M5 10h20c.6 4-2.4 6.6-7 7v4.6l4 4.4H9l4-4.4V17c-4.4-.4-7.4-3-8-7zM25 10h3.5"/>',
    femaleTotalBody: '<path d="M10 25v-4a6 6 0 0 1 12 0v4"/><path d="M9 25h14M16 15v10"/><path d="M10 20C5 19 3 13 3.6 6.600c2 3 5 5 8.4 9M10 20c-2.4-1.6-3.6-4-4-7"/><path d="M22 20c5-1 7-7 6.4-13.4-2 3-5 5-8.4 9M22 20c2.4-1.6 3.6-4 4-7"/>',
    skadi: '<path d="M4 26L13 9l5 8.6L21 13l7 13z"/><path d="M10 14.6l3 2.4 2.6-2.6"/>',
    hearth: '<path d="M5 15L16 6l11 9"/><path d="M8 13v13h16V13"/><path d="M16 23.6c-2 0-3.2-1.2-3.2-2.8 0-2.2 2.4-2.8 2.6-5.4 2.2 1.4 3.8 3.2 3.8 5.4 0 1.6-1.2 2.8-3.2 2.8z"/>',
    hearthfire: '<path d="M6 27h20M8 24l16-3M8 21l16 3"/><path d="M16 19c-3 0-5-2-5-4.6 0-3.6 3.6-4.8 4-9.4 3.6 2.4 6 5.4 6 9.4 0 2.6-2 4.6-5 4.6z"/>',
    fullBody3: '<circle cx="16" cy="16" r="11"/><path d="M20.6 11.400l-2.6 6.6-6.6 2.6 2.6-6.600z"/><path d="M16 5v2M16 25v2M5 16h2M25 16h2"/>',
    horizon: '<path d="M4 20h24M8 24h16M12 28h8"/><path d="M9 20a7 7 0 0 1 14 0"/><path d="M16 6v3M7 10l2 2M25 10l-2 2"/>',
    tempest: '<path d="M9 18a5 5 0 0 1 .6-10A7 7 0 0 1 23 9.6 4.4 4.4 0 0 1 23 18"/><path d="M17 14l-4 6h5l-3 7"/>',
    firstStride: '<path d="M10.5 12c2.6 0 3.7 2.2 3.5 4.8-.1 1.6-.9 2.6-1 4H8.200c-.1-1.4-1.1-2.6-1.2-4.400C6.8 14 8 12 10.5 12z"/><path d="M8.3 23.500h4.600c0 2-.8 3.3-2.3 3.300s-2.3-1.3-2.3-3.300z"/><path d="M21.5 4.500c-2.6 0-3.7 2.2-3.5 4.8.1 1.6.9 2.6 1 4h4.800c.1-1.4 1.1-2.6 1.2-4.4.2-2.4-1-4.4-3.5-4.400z"/><path d="M19.1 16h4.600c0 2-.8 3.3-2.3 3.300s-2.3-1.3-2.3-3.300z"/>',
};

// Which program a menu card is for (custom cards are one button that opens the program)
function cardProgramId(card) {
    return card.dataset.program || ((card.getAttribute('onclick') || '').match(/'([^']+)'/) || [])[1];
}

// Built-in cards rest folded (emblem, name, promise, level); the header opens one, "Select program" chooses it
function setProgramCard(card, on) {
    card.classList.toggle('open', on);
    card.querySelector('.program-head').setAttribute('aria-expanded', String(on));
}

function toggleProgramCard(head) {
    haptic();
    const card = head.closest('.program-card');
    const on = !card.classList.contains('open');
    const top = head.getBoundingClientRect().top;
    document.querySelectorAll('.program-card.open').forEach(c => setProgramCard(c, false));
    setProgramCard(card, on);
    window.scrollBy(0, head.getBoundingClientRect().top - top);   // the tapped card stays under the finger
}

function fillProgramCard(card, p, id) {
    if (!p.level) return;
    const head = card.querySelector('.program-head');
    if (PROGRAM_EMBLEMS[id] && !head.querySelector('.program-emblem')) {
        head.insertAdjacentHTML('afterbegin', `<svg class="program-emblem" viewBox="0 0 32 32" aria-hidden="true">${PROGRAM_EMBLEMS[id]}</svg>`);
    }
    setProgramCard(card, false);   // the menu opens calm
    const tag = card.querySelector('.program-tag');
    if (tag) tag.innerHTML = programTagHtml(p);
    const kit = card.querySelector('.program-specs > div:nth-child(3)');
    if (kit) kit.innerHTML = `<span>Equipment</span>${escapeHtml(p.equipment)}`;
}

// Program menu: the programs written for your sex under "For you"; the others folded under "More programs"
// (one tap away, never hidden: every program converts its standards to whoever trains). Without a sex
// in the profile, every program is listed.
function orderProgramCards() {
    const programOf = card => PROGRAMS[cardProgramId(card)];
    const cards = [...document.querySelectorAll('#forYouGrid .program-card, #moreProgramGrid .program-card, #cardioProgramGrid .program-card')].filter(programOf);
    const gender = userGender();
    const forYou = document.getElementById('forYouGrid');
    const more = document.getElementById('moreProgramGrid');
    // Programs written for your sex first, then the ones for everyone (cardio), in the order they're defined
    const order = Object.keys(PROGRAMS);
    const rank = p => !gender ? 0 : p.gender === gender ? 0 : !p.gender ? 1 : 2;
    const cardio = document.getElementById('cardioProgramGrid');
    const counts = { lifting: 0, cardio: 0 };
    cards.map(card => ({ card, i: order.indexOf(cardProgramId(card)), rank: rank(programOf(card)), mine: rank(programOf(card)) < 2 }))
        .sort((a, b) => (a.rank - b.rank) || a.i - b.i)
        .forEach(({ card, mine }) => {
            const p = programOf(card);
            fillProgramCard(card, p, cardProgramId(card));
            // Cardio programs have their own tab; lifting ones split into For you / More programs
            const kind = p.type === 'cardio' ? 'cardio' : 'lifting';
            (kind === 'cardio' ? cardio : mine ? forYou : more).appendChild(card);
            const index = card.querySelector('.program-index');
            if (index) index.textContent = String(++counts[kind]).padStart(2, '0');
        });
    document.getElementById('morePrograms').hidden = !more.children.length;
    document.getElementById('forYouKicker').hidden = !gender;
    if (!programKind) programKind = isCardioProgram() ? 'cardio' : 'lifting';
    showProgramKind();
    renderProgramPick();
}

// ── Our pick for you: on a first visit, one question (days a week) and a program chosen from it, your sex and goal ──
const DAY_CHOICES = [['12', '1–2'], ['3', '3'], ['4', '4+']];

function recommendedProgram(days, gender = userGender(), goal = userGoal()) {
    const body = ['muscle', 'recomp', 'strength'].includes(goal);
    if (gender === 'female') return days === '12' ? 'femaleTotalBody' : days === '3' ? 'female' : 'skadi';
    if (days === '12') return 'maleTotalBody';
    if (days === '3') return body ? 'male' : 'fullBody3';
    return 'male';
}

function renderProgramPick() {
    const el = document.getElementById('programPick');
    if (!el) return;
    // Only before the first program is chosen and nothing has been trained yet
    if (currentProgram || allWorkoutDates().length) {
        el.innerHTML = '';
        return;
    }
    const days = userProfile && userProfile.daysPerWeek;
    const pick = days && recommendedProgram(days);
    const card = pick && document.querySelector(`#programSelector .program-card[data-program="${pick}"]`);
    const promise = card && card.querySelector('.program-promise') ? card.querySelector('.program-promise').textContent : '';
    el.innerHTML = `
        <div class="program-pick">
            <div class="kicker">Our pick for you</div>
            <p class="pp-q">How many days a week can you train?</p>
            <div class="pp-days">${DAY_CHOICES.map(([v, label]) => `<button class="pp-day${days === v ? ' active' : ''}" onclick="setPickDays('${v}')">${label}</button>`).join('')}</div>
            ${pick ? `
                <div class="pp-result">
                    <div class="pp-name">${escapeHtml(PROGRAMS[pick].name)}</div>
                    <div class="program-tag">${programTagHtml(PROGRAMS[pick])}</div>
                    <p class="pp-promise">${escapeHtml(promise)}</p>
                    <button class="btn btn-primary" onclick="selectProgram('${pick}')">Start with ${escapeHtml(PROGRAMS[pick].name)}</button>
                    <p class="pp-browse">Or browse every program below.</p>
                </div>` : ''}
        </div>`;
}

function setPickDays(days) {
    haptic();
    userProfile = { ...userProfile, daysPerWeek: days };
    scheduleSave();
    renderProgramPick();
}

// Program menu: Lifting | Cardio (opens on the kind of program you're on)
let programKind = null;

function setProgramKind(kind) {
    if (kind === programKind) return;
    haptic();
    programKind = kind;
    showProgramKind();
}

function showProgramKind() {
    document.querySelectorAll('#programKinds .ld-seg').forEach(b => b.classList.toggle('active', b.dataset.kind === programKind));
    document.getElementById('liftingPrograms').hidden = programKind !== 'lifting';
    document.getElementById('cardioPrograms').hidden = programKind !== 'cardio';
}

function showScreen(name) {
    if (typeof closeTodaySheet === 'function') closeTodaySheet();
    if (name === 'selector') {
        renderCustomProgramCards();
        orderProgramCards();
    }
    Object.entries(SCREENS).forEach(([key, id]) => {
        document.getElementById(id).classList.toggle('active', key === name);
    });
    window.scrollTo(0, 0);
    if (typeof setTabBarCollapsed === 'function') setTabBarCollapsed(false);
    if (typeof hideCoachTip === 'function') hideCoachTip();
    if (name === 'auth' && typeof refreshGuestStart === 'function') refreshGuestStart();
}

// Decide where a logged-in user lands once their data is loaded
function routeAfterLogin() {
    rememberGender();
    if (!userProfile || !userProfile.age || !userProfile.weight) {
        // A new account hears the story of Odyr once, then sets up their journey
        if (typeof showPrologue === 'function' && !prologueSeen()) showPrologue(() => showScreen('profile'));
        else showScreen('profile');
    } else if (currentProgram) {
        openProgram();
        if (loadActiveWorkout()) resumeWorkout();
    } else {
        showScreen('selector');
    }
}
