// ════════════════════════════════════════════
//  ADAPTIVE COACH: effort, deloads, readiness, program generator
// ════════════════════════════════════════════

// Effort after each set, as reps left in the tank (RIR)
const EFFORTS = [
    { rir: 4, label: 'Easy' },
    { rir: 2, label: 'Good' },
    { rir: 1, label: 'Hard' },
    { rir: 0, label: 'Max' },
];

function effortLabel(rir) {
    const effort = EFFORTS.find(e => e.rir === Number(rir));
    return effort ? effort.label : '';
}

// Average reps in reserve over sets that were rated; null when none were
function averageRir(sets) {
    const rated = (sets || []).filter(s => s.rir !== undefined && s.rir !== null && s.rir !== '').map(s => Number(s.rir));
    return rated.length ? rated.reduce((a, b) => a + b, 0) / rated.length : null;
}

function rateSet(exId, i, rir) {
    haptic();
    const rows = activeWorkout.rows[exId];
    const row = rows[i];
    row.rir = rir;
    // Adjust the next set straight away: easy at the top of the range → heavier, a missed max effort → lighter
    const ex = workoutExercise(exId);
    const next = rows[i + 1];
    const p = getPrescription(ex);
    const reps = parseInt(row.reps) || 0;
    const kg = parseFloat(row.kg);
    if (next && !next.done && !isRepsBased(ex) && !ex.assist && !isNaN(kg) && next.kg === row.kg) {
        const step = usesLb() ? LB_INCREMENT[ex.unit] : KG_INCREMENT[ex.unit];
        if (rir >= 4 && (!p.repMax || reps >= p.repMax)) {
            next.kg = formatNum(kg + step);
            showToast(`Felt easy: next set ${next.kg} ${setWeightUnit(ex)}`);
        } else if (rir === 0 && p.repMin && reps < p.repMin && kg > step) {
            next.kg = formatNum(kg - step);
            showToast(`Next set ${next.kg} ${setWeightUnit(ex)}, so you hit ${p.repMin}`);
        }
    }
    // Lifts marked noFailure (the main glute drivers in Skadi): flag an all-out set
    if (rir === 0 && ex.noFailure) showToast(`Keep 1–2 reps in reserve on ${ex.name}: failure here costs more recovery than it gives`);
    persistActiveWorkout();
    renderWorkoutCard(exId);
}

function clearSetEffort(exId, i) {
    delete activeWorkout.rows[exId][i].rir;
    persistActiveWorkout();
    renderWorkoutCard(exId);
}

// ── Deloads: a lighter week when lifts stall, sessions get grinding, or after ~7 hard weeks ──
const DELOAD_DAYS = 7;

function deloadPlan() {
    return metaFor('_deload')[currentProgram] || null;
}

// The deload in effect today (or starting tomorrow), unless it was skipped
function deloadInfo() {
    const d = deloadPlan();
    if (!d || d.skipped || todayStr() > d.until) return null;
    return { ...d, active: todayStr() >= d.start };
}

function checkDeload() {
    if (deloadInfo()) return;
    const prog = PROGRAMS[currentProgram];
    const stalled = prog.exercises.filter(ex => !ex.assist && ex.repLabel !== 's' && isStalled(ex.id)).length;
    const recent = workoutSessions().slice(-2);
    const efforts = recent.length === 2 ? recent.flatMap(s => s.efforts || []) : [];
    const grinding = efforts.length >= 6 && efforts.reduce((a, b) => a + b, 0) / efforts.length <= 0.75;
    const last = deloadPlan();
    const since = last ? last.start : metaFor('_cycleStart')[currentProgram];
    const weeks = since ? Math.floor(daysBetween(since, todayStr()) / 7) : 0;
    const due = weeks >= 7 && getStreakStats().streak >= 6;
    const reason = stalled >= 2 ? `${stalled} lifts have stalled`
        : grinding ? 'your last two workouts were all-out efforts'
        : due ? `${weeks} weeks of hard training`
        : null;
    if (!reason) return;
    const start = addDays(todayStr(), 1);
    metaFor('_deload')[currentProgram] = { start, until: addDays(start, DELOAD_DAYS - 1), reason };
    scheduleSave();
}

function skipDeload() {
    haptic();
    const d = deloadPlan();
    if (d) d.skipped = true;
    scheduleSave();
    renderToday();
    showToast('Deload skipped');
}

function renderDeloadCard() {
    const el = document.getElementById('deloadCard');
    if (!el) return;
    const d = deloadInfo();
    if (!d) {
        el.innerHTML = '';
        return;
    }
    el.innerHTML = `
        <div class="coach-card">
            <div class="coach-kicker">${d.active ? 'Deload week' : 'Deload starts tomorrow'}</div>
            <h3>Lighter on purpose</h3>
            <p>Because ${escapeHtml(d.reason)}, the coach is planning a lighter week until ${escapeHtml(prettyDate(d.until))}: about 10% less weight and fewer sets. You come back stronger.</p>
            <button class="science-link" onclick="openScience()">Why deloads ›</button>
            <button class="back-link" onclick="skipDeload()">Skip the deload</button>
        </div>`;
}

// ── Readiness: three taps before a workout set today's dose ──
const READINESS_QUESTIONS = [
    { key: 'sleep', label: 'Sleep', options: ['Poor', 'OK', 'Great'] },
    { key: 'soreness', label: 'Soreness', options: ['Very', 'A bit', 'None'] },
    { key: 'energy', label: 'Energy', options: ['Low', 'OK', 'High'] },
];
// Optional for women (Settings → Period check-in): one more line. Strong symptoms make the session lighter,
// mild ones keep it from being a push day. The answer only shapes today's session and is never saved.
const PERIOD_QUESTION = { key: 'period', label: 'Period symptoms', options: ['Strong', 'Mild', 'Not today'] };
let readinessDraft = null;

function periodCheckOn() {
    return userGender() === 'female' && !!(userProfile && userProfile.cycleCheck);
}

function readinessQuestions() {
    return periodCheckOn() ? [...READINESS_QUESTIONS, PERIOD_QUESTION] : READINESS_QUESTIONS;
}

// Each answer scores 0–2 (higher = readier), so the total runs 0–6
function readinessLevel(answers) {
    const score = READINESS_QUESTIONS.reduce((sum, q) => sum + (answers[q.key] ?? 1), 0);
    const level = score <= 2 ? 'low' : score >= 5 ? 'high' : 'normal';
    if (answers.period === 0) return 'low';
    if (answers.period === 1 && level === 'high') return 'normal';
    return level;
}

function startWorkout() {
    unlockAudio();
    if (activeWorkout) {
        resumeWorkout();
        return;
    }
    readinessDraft = { sleep: 1, soreness: 1, energy: 1, ...(periodCheckOn() ? { period: 2 } : {}) };
    renderReadiness();
    document.getElementById('readinessModal').classList.add('active');
}

function renderReadiness() {
    const level = readinessLevel(readinessDraft);
    const deload = deloadInfo();
    document.getElementById('readinessBody').innerHTML = `
        ${readinessQuestions().map(q => `
            <div class="ready-q">
                <span>${q.label}</span>
                <div class="seg">${q.options.map((opt, v) => `<button class="${readinessDraft[q.key] === v ? 'on' : ''}" onclick="setReadiness('${q.key}', ${v})">${opt}</button>`).join('')}</div>
            </div>`).join('')}
        <p class="ready-note">${deload && deload.active ? 'Deload week: lighter weights and fewer sets today.'
            : readinessDraft.period === 0 ? 'Period symptoms: about 10% lighter and one set fewer today. Go by how you feel.'
            : level === 'low' ? 'Taking it easier today: about 10% lighter and one set fewer per exercise. Smart, not soft.'
            : level === 'high' ? 'You\'re ready. Chase an extra rep on your last sets.'
            : 'Normal session. Weights are set from last time.'}</p>
        <button class="science-link" onclick="closeReadiness(); openScience()">Why this works ›</button>
    `;
}

function setReadiness(key, value) {
    haptic();
    readinessDraft[key] = value;
    renderReadiness();
}

function closeReadiness() {
    document.getElementById('readinessModal').classList.remove('active');
}

function confirmReadiness(skip) {
    closeReadiness();
    // The period answer only sets today's level; it isn't kept with the workout
    const { period, ...answers } = readinessDraft;
    beginWorkout(skip ? null : { ...answers, level: readinessLevel(readinessDraft) });
}

// Lighter version of a prefilled weight (display units), rounded to the plate step
// About `factor` of the weight in whole steps. When rounding lands back on the same weight, go one step down only if
// a step is a small part of it (≤ 20%): 4 kg dumbbells don't become 2 kg for a "10% lighter" day.
function lighterStep(now, factor, step) {
    const rounded = Math.round((now * factor) / step) * step;
    const cut = rounded >= now && step <= now * 0.2 ? now - step : rounded;
    return Math.max(step, Math.min(now, cut));
}

function lighterKg(ex, kg, factor) {
    if (kg === '' || isRepsBased(ex) || ex.assist) return kg;
    const step = usesLb() ? LB_INCREMENT[ex.unit] : KG_INCREMENT[ex.unit];
    const now = parseFloat(kg);
    if (!(now > 0)) return kg;
    return formatNum(lighterStep(now, factor, step));
}

// ── Top-up (v3.4): no muscle left behind ──
// When a missed or trimmed session leaves a major muscle short of what this week would have given it had the
// rotation been followed (capped at 10 sets), today's session offers one extra set on an exercise that trains it.
// Monday to Sunday; done sessions count by the share of their sets actually done; the sessions still to come are
// simulated with the real rotation, so a catch-up week is forecast correctly. Offered, never forced; once per muscle
// per week and program; +1 set per exercise, +2 per muscle at most; used once; quiet in deload weeks, on a low
// check-in, before a full first round, and never on top of the stall ladder's extra set.
// Weekly sets matter more than which day a muscle is trained (Schoenfeld 2019).
const TOPUP_CAP = 10;

// Lifting sessions a week: the program's week plan (its own or the suggested one), else one per day of the rotation
function sessionsPerWeek(prog) {
    const plan = weekPlanOf(prog);
    const n = plan ? Object.values(plan).filter(v => typeof v === 'number').length : 0;
    return n || prog.days.length;
}

function sessionMuscleSets(prog, day, share = 1) {
    return scanSets(prog.exercises.filter(ex => ex.day === day).map(ex => [ex.name, getPrescription(ex).sets * share]));
}

function addSets(total, sets) {
    Object.entries(sets).forEach(([g, n]) => { total[g] = (total[g] || 0) + n; });
    return total;
}

// Sets per muscle from the next `count` sessions the rotation would give after `history`
function simulateSessions(prog, history, count, date) {
    const list = history.slice();
    const total = {};
    for (let k = 0; k < count; k++) {
        const day = rotationState(list).next;
        addSets(total, sessionMuscleSets(prog, day));
        list.push({ type: 'workout', day, date });
    }
    return total;
}

// Sets per muscle done in these sessions: what was actually logged each day (swaps count as what was done); a
// session with nothing logged per exercise (older saves) counts its planned sets times the share it finished
function setsDoneIn(prog, sessions, from, to) {
    const done = {};
    const logged = loggedMuscleSets(from, to, currentProgram).byDate;
    const counted = new Set();
    sessions.forEach(s => {
        // A deload or a low check-in trims sets on purpose: count that session as its full plan
        if (s.deload || s.readiness === 'low') {
            addSets(done, sessionMuscleSets(prog, s.day));
            return;
        }
        if (logged[s.date]) {
            if (!counted.has(s.date)) addSets(done, logged[s.date]);
            counted.add(s.date);
            return;
        }
        const planned = prog.exercises.filter(ex => ex.day === s.day).reduce((sum, ex) => sum + getPrescription(ex).sets, 0);
        const share = planned && Number.isFinite(s.sets) ? Math.min(1, s.sets / planned) : 1;
        addSets(done, sessionMuscleSets(prog, s.day, share));
    });
    return done;
}

// The muscles short this week, biggest gap first. Pure, so the rule can be checked on its own.
function topUpCandidates({ done, upcoming, plan, todayMain, skip = {} }) {
    return MAJOR_GROUPS
        .filter(g => todayMain.includes(g) && !skip[g])
        .map(g => ({ group: g, target: Math.min(TOPUP_CAP, plan[g] || 0), projected: (done[g] || 0) + (upcoming[g] || 0) }))
        .filter(c => c.target >= 2 && c.target - c.projected >= 1)
        .map(c => ({ ...c, gap: c.target - c.projected }))
        .sort((a, b) => b.gap - a.gap);
}

// This week's top-up choices for the program on screen: { group: { added, used, dismissed, day, exIds, date } }
function topUpStore(today = todayStr(), create = true) {
    const monday = mondayOf(today);
    const all = allData._topUp || (create ? (allData._topUp = {}) : {});
    const byProgram = all[currentProgram] || (create ? (all[currentProgram] = {}) : {});
    if (create) Object.keys(byProgram).forEach(k => { if (k < addDays(monday, -21)) delete byProgram[k]; });
    return byProgram[monday] || (create ? (byProgram[monday] = {}) : {});
}

function topUpOffer(today = todayStr()) {
    const prog = PROGRAMS[currentProgram];
    if (!prog || isCardioProgram(prog) || prog.days.length < 2) return null;
    const deload = deloadInfo();
    if (deload && deload.active) return null;
    const sessions = workoutSessions();
    if (sessions.length < prog.days.length || sessions.some(s => s.date === today)) return null;
    const store = topUpStore(today, false);
    const pending = Object.entries(store).find(([, v]) => v && v.added && !v.used && v.date === today && v.day === todayDay);
    if (pending) return { group: pending[0], exIds: pending[1].exIds, added: true };
    const monday = mondayOf(today);
    const before = sessions.filter(s => s.date < monday);
    const thisWeek = sessions.filter(s => s.date >= monday && s.date <= today);
    const perWeek = sessionsPerWeek(prog);
    const daysLeft = Math.round((parseDate(addDays(monday, 6)) - parseDate(today)) / 864e5) + 1;
    const remaining = Math.max(0, Math.min(perWeek - thisWeek.length, daysLeft));
    if (!remaining) return null;
    // What a week on rotation would have given, from where the week started
    const natural = simulateSessions(prog, before, perWeek, monday);
    const done = setsDoneIn(prog, thisWeek, monday, today);
    const upcoming = simulateSessions(prog, sessions, remaining, today);
    const todays = prog.exercises.filter(ex => ex.day === todayDay);
    const todayMain = [...new Set(todays.flatMap(ex => exerciseMuscles(ex.name).main))];
    const skip = Object.fromEntries(Object.entries(store).filter(([, v]) => v && (v.dismissed || v.used)));
    const [best] = topUpCandidates({ done, upcoming, plan: natural, todayMain, skip });
    if (!best) return null;
    const exIds = todays
        .filter(ex => exerciseMuscles(ex.name).main.includes(best.group) && !(getProgression(ex) || {}).extraSet)
        .slice(0, best.gap >= 2 ? 2 : 1)
        .map(ex => ex.id);
    return exIds.length ? { group: best.group, exIds, added: false, gap: Math.max(1, Math.round(best.gap)) } : null;
}

function topUpText(offer) {
    const prog = PROGRAMS[currentProgram];
    const names = offer.exIds.map(id => (prog.exercises.find(ex => ex.id === id) || {}).name).filter(Boolean);
    const group = MUSCLE_GROUPS.find(g => g.id === offer.group);
    return { names: names.map(n => tr(n)).join(tr(' and ')), muscle: group ? tr(group.name) : offer.group };
}

function renderTopUp() {
    const el = document.getElementById('todayTopUp');
    if (!el) return;
    const offer = topUpOffer();
    if (!offer) { el.hidden = true; el.innerHTML = ''; return; }
    const { names, muscle } = topUpText(offer);
    el.hidden = false;
    if (!offer.added) todayTip('topup');
    el.innerHTML = offer.added
        ? `<span class="tu-note"><span>Added</span> · ${escapeHtml(tr(`+1 set on ${names}`))}</span>`
        : `<span class="tu-note">${escapeHtml(tr(offer.gap === 1 ? `${muscle}: 1 set behind this week` : `${muscle}: ${offer.gap} sets behind this week`))} · ${escapeHtml(tr(`+1 set on ${names}`))}</span>
           <button class="tu-add" onclick="acceptTopUp()">Add it</button>
           <button class="tu-skip" onclick="dismissTopUp()" aria-label="Not this week">×</button>`;
}

function acceptTopUp() {
    const offer = topUpOffer();
    if (!offer || offer.added) return;
    haptic();
    topUpStore()[offer.group] = { added: true, day: todayDay, exIds: offer.exIds, date: todayStr() };
    scheduleSave();
    renderTopUp();
}

function dismissTopUp() {
    const offer = topUpOffer();
    if (!offer) return;
    haptic();
    topUpStore()[offer.group] = { dismissed: true, date: todayStr() };
    scheduleSave();
    renderTopUp();
}

// Extra sets for an exercise in the workout starting now (beginWorkout). Only a top-up accepted today for this
// session, used once; never on a low check-in (it stays unused, so it can be offered again).
function topUpSets(ex, readiness, today = todayStr()) {
    if (readiness && readiness.level === 'low') return 0;
    const store = topUpStore(today, false);
    const entry = Object.values(store).find(v => v && v.added && !v.used && v.date === today &&
        v.day === ex.day && (v.exIds || []).includes(ex.id));
    if (!entry) return 0;
    entry.used = today;
    scheduleSave();
    return 1;
}

// ── Balance check (v3.4): no muscle left behind over time ──
// Two quiet signals on Today's coach card (and the weekly recap): a major muscle the program trains that hasn't been
// trained for 10+ days while you keep training, and one that came up short in at least two of the last three weeks
// you trained (under 80% of what the rotation would have given it for that week's number of sessions, capped at 10).
const BEHIND_DAYS = 10;

// Sets per muscle the program plans in a full week on rotation (any starting point)
function plannedWeekSets(prog) {
    return simulateSessions(prog, [], sessionsPerWeek(prog), todayStr());
}

// The program day that trains a muscle most (for "Legs trains it")
function dayFor(prog, group) {
    let best = null;
    let most = 0;
    prog.days.forEach((_, d) => {
        const n = sessionMuscleSets(prog, d)[group] || 0;
        if (n > most) { most = n; best = d; }
    });
    return best;
}

function muscleLeftBehind(today = todayStr()) {
    const prog = PROGRAMS[currentProgram];
    if (!prog || isCardioProgram(prog)) return null;
    const sessions = workoutSessions();
    if (sessions.length < prog.days.length || sessions[sessions.length - 1].date < addDays(today, -4)) return null;
    const windowStart = addDays(today, -90);
    const last = {};
    Object.entries(loggedMuscleSets(windowStart, today).mainByDate).forEach(([date, groups]) => {
        Object.entries(groups).forEach(([g, n]) => { if (n >= 1 && (!last[g] || date > last[g])) last[g] = date; });
    });
    const plan = plannedWeekSets(prog);
    const since = sessions[0].date > windowStart ? sessions[0].date : windowStart;
    // The threshold follows your real pace: twice a week on a three-day program, Legs comes round every ~10 days
    // anyway, so the line waits longer (about two weeks); at the planned pace it's 10 days
    const pace = Math.max(1, sessions.filter(x => x.date > addDays(today, -28)).length / 4);
    const threshold = Math.max(BEHIND_DAYS, Math.ceil(prog.days.length * 7 / pace) + 3);
    const behind = MAJOR_GROUPS
        .filter(g => (plan[g] || 0) >= 2)
        .map(g => ({ group: g, days: daysBetween(last[g] || since, today) }))
        .filter(x => x.days >= threshold)
        .sort((a, b) => b.days - a.days)[0];
    const day = behind ? dayFor(prog, behind.group) : null;
    return behind && day !== null ? { ...behind, day } : null;
}

function chronicShortfall(today = todayStr()) {
    const prog = PROGRAMS[currentProgram];
    if (!prog || isCardioProgram(prog)) return null;
    const sessions = workoutSessions();
    const short = {};
    let weeks = 0;
    for (let k = 1; k <= 3; k++) {
        const monday = addDays(mondayOf(today), -7 * k);
        const sunday = addDays(monday, 6);
        const inWeek = sessions.filter(s => s.date >= monday && s.date <= sunday);
        const before = sessions.filter(s => s.date < monday);
        // A week off isn't an imbalance, and neither is a deload week
        if (!inWeek.length || before.length < prog.days.length || inWeek.some(s => s.deload)) continue;
        weeks++;
        // Compare with what the rotation would have given for the sessions actually done that week: training less
        // often isn't an imbalance, dodging the same session or cutting the same muscles is
        const natural = simulateSessions(prog, before, inWeek.length, monday);
        const done = setsDoneIn(prog, inWeek, monday, sunday);
        MAJOR_GROUPS.forEach(g => {
            const target = Math.min(TOPUP_CAP, natural[g] || 0);
            if (target >= 2 && (done[g] || 0) < target * 0.8) short[g] = (short[g] || 0) + 1;
        });
    }
    if (weeks < 2) return null;
    const worst = Object.entries(short).filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1])[0];
    const day = worst ? dayFor(prog, worst[0]) : null;
    return worst && day !== null ? { group: worst[0], short: worst[1], weeks, day } : null;
}

function muscleName(group) {
    const g = MUSCLE_GROUPS.find(m => m.id === group);
    return g ? tr(g.name) : group;
}

// Neutral wording, no blame and no pronoun (muscle names are plural in French); the day is a button on the card
function balanceText(kind, info) {
    return kind === 'behind'
        ? tr(`${muscleName(info.group)}: last trained ${info.days} days ago`)
        : tr(`${muscleName(info.group)}: under plan ${info.short} of the last ${info.weeks} weeks`);
}

// The coach card's button: open that program day on Today
function balanceAction(info) {
    const prog = PROGRAMS[currentProgram];
    return { label: `${tr(prog.days[info.day])} ›`, onclick: `selectTodayDay(${info.day})` };
}

// ── Catch-up: on a cardio or rest day, offer the lifting day missed earlier this week ──
function missedLiftDay() {
    const prog = PROGRAMS[currentProgram];
    const weekPlan = weekPlanOf(prog);
    if (!weekPlan) return null;
    const monday = mondayOf(todayStr());
    const done = allWorkoutDates().filter(d => d >= monday).length;
    const planned = [];
    for (let date = monday; date < todayStr(); date = addDays(date, 1)) {
        const plan = weekPlan[parseDate(date).getDay()];
        if (typeof plan === 'number') planned.push(plan);
    }
    return planned.length > done ? prog.days[getNextDay()] : null;
}

// ── Program generator: goal, days, equipment, session length and joints → a full program ──
// Each pattern lists exercises in order of preference: [name, equipment, stress on knees/shoulders/back (0–2)]
const GEN_PATTERNS = {
    squat: [['Barbell Back Squat', 'free', { knees: 2, back: 2 }], ['Hack Squat', 'gym', { knees: 2 }], ['Leg Press', 'gym', { knees: 1 }], ['Goblet Box Squat', 'db', {}], ['Dumbbell Goblet Squat', 'db', { knees: 1 }]],
    hinge: [['Barbell RDL', 'free', { back: 2 }], ['DB Romanian Deadlift', 'db', { back: 1 }], ['Barbell Rack Pull', 'free', { back: 1 }], ['Cable Pull-Through', 'gym', {}], ['Hyperextensions', 'gym', {}]],
    hpush: [['Barbell Bench Press', 'free', { shoulders: 2 }], ['DB Bench Press', 'db', { shoulders: 1 }], ['Machine Chest Press', 'gym', {}], ['Incline DB Press', 'db', { shoulders: 1 }], ['Push-Ups', 'none', { shoulders: 1 }]],
    vpush: [['Barbell Overhead Press', 'free', { shoulders: 2, back: 1 }], ['Seated DB Shoulder Press', 'db', { shoulders: 1 }], ['Machine Shoulder Press', 'gym', { shoulders: 1 }], ['Landmine Press', 'free', {}]],
    vpull: [['Pull-Ups', 'free', { shoulders: 1 }], ['Lat Pulldown', 'gym', {}], ['Single-Arm Cable Pulldown', 'gym', {}], ['DB Pullover', 'db', { shoulders: 1 }]],
    hpull: [['Barbell Row', 'free', { back: 2 }], ['Chest-Supported Row', 'db', {}], ['Seated Cable Row', 'gym', {}], ['Single-Arm DB Row', 'db', {}]],
    lunge: [['Bulgarian Split Squat', 'db', { knees: 2 }], ['Static Split Squat', 'db', { knees: 1 }], ['Reverse Lunge', 'db', { knees: 1 }], ['Step-Up, 3-Second Lowering', 'db', {}]],
    glutes: [['Barbell Hip Thrust', 'free', {}], ['Machine Hip Thrust', 'gym', {}], ['Barbell Glute Bridge', 'free', {}], ['Single-Leg Calf Raise', 'db', {}]],
    hams: [['Lying Leg Curl', 'gym', {}], ['Seated Leg Curl', 'gym', {}], ['Stability Ball Leg Curl', 'none', {}]],
    quads: [['Leg Extension', 'gym', { knees: 1 }], ['Step-Up, 3-Second Lowering', 'db', {}]],
    calves: [['Standing Calf Raises', 'gym', {}], ['Single-Leg Calf Raise', 'db', {}]],
    delts: [['Cable Lateral Raise', 'gym', {}], ['DB Lateral Raise', 'db', {}], ['Face Pull', 'gym', {}]],
    biceps: [['Cable Curl', 'gym', {}], ['DB Curl', 'db', {}], ['EZ-Bar Curl', 'free', {}]],
    triceps: [['Rope Pressdown', 'gym', {}], ['DB Overhead Extension', 'db', { shoulders: 1 }], ['EZ-Bar Skull Crusher', 'free', {}]],
    core: [['Pallof Press', 'gym', {}], ['Dead Bug', 'none', {}], ['Suitcase Carry', 'db', {}], ['Cable Crunch', 'gym', { back: 1 }]],
};
const GEN_COMPOUNDS = ['squat', 'hinge', 'hpush', 'vpush', 'vpull', 'hpull', 'lunge', 'glutes'];
const GEN_EQUIPMENT = { gym: ['gym', 'free', 'db', 'none'], free: ['free', 'db', 'none'], db: ['db', 'none'] };

// Day templates by days per week; patterns in order of priority (shorter sessions drop from the end)
const GEN_SPLITS = {
    2: [['Full Body A', ['squat', 'hpush', 'vpull', 'hams', 'delts', 'core']],
        ['Full Body B', ['hinge', 'vpush', 'hpull', 'lunge', 'biceps', 'triceps']]],
    3: [['Full Body A', ['squat', 'hpush', 'hpull', 'hams', 'delts', 'core']],
        ['Full Body B', ['hinge', 'vpush', 'vpull', 'lunge', 'triceps', 'calves']],
        ['Full Body C', ['squat', 'hpush', 'vpull', 'glutes', 'biceps', 'core']]],
    4: [['Upper A', ['hpush', 'hpull', 'vpush', 'vpull', 'triceps', 'biceps']],
        ['Lower A', ['squat', 'hinge', 'lunge', 'hams', 'calves', 'core']],
        ['Upper B', ['vpush', 'vpull', 'hpush', 'hpull', 'delts', 'biceps']],
        ['Lower B', ['hinge', 'squat', 'glutes', 'quads', 'calves', 'core']]],
    5: [['Upper', ['hpush', 'hpull', 'vpush', 'vpull', 'triceps', 'biceps']],
        ['Lower', ['squat', 'hinge', 'lunge', 'hams', 'calves', 'core']],
        ['Push', ['vpush', 'hpush', 'delts', 'triceps', 'core']],
        ['Pull', ['vpull', 'hpull', 'delts', 'biceps', 'core']],
        ['Legs', ['hinge', 'squat', 'glutes', 'quads', 'calves']]],
};

const GEN_GOALS = {
    // [sets, rep min, rep max, rest minutes] for the day's first two lifts, other compound lifts, and accessories
    muscle: { name: 'Build Muscle', main: [3, 6, 10, 2.5], compound: [3, 8, 12, 2], accessory: [3, 10, 15, 1.5] },
    strength: { name: 'Get Stronger', main: [4, 4, 6, 3], compound: [3, 6, 10, 2], accessory: [3, 8, 12, 1.5] },
    fatloss: { name: 'Lean & Strong', main: [3, 8, 12, 2], compound: [3, 10, 12, 1.5], accessory: [3, 12, 15, 1] },
    recomp: { name: 'Recomposition', main: [3, 6, 10, 2.5], compound: [3, 8, 12, 2], accessory: [3, 10, 15, 1.5] },
    general: { name: 'All-Round Fit', main: [3, 8, 12, 2], compound: [3, 8, 12, 2], accessory: [2, 10, 15, 1.5] },
};

let genDraft = null;
const GEN_QUESTIONS = [
    { key: 'goal', label: 'Goal', options: [['muscle', 'Build muscle'], ['strength', 'Get stronger'], ['fatloss', 'Lose fat'], ['recomp', 'Recomposition'], ['general', 'Maintain']] },
    { key: 'days', label: 'Days a week', options: [[2, '2'], [3, '3'], [4, '4'], [5, '5']] },
    { key: 'equipment', label: 'Equipment', options: [['gym', 'Full gym'], ['free', 'Barbell + dumbbells'], ['db', 'Dumbbells only']] },
    { key: 'minutes', label: 'Session length', options: [[45, '45 min'], [60, '60 min'], [75, '75 min']] },
];
const GEN_JOINTS = [['knees', 'Knees'], ['shoulders', 'Shoulders'], ['back', 'Lower back']];

function openGenerator() {
    haptic();
    genDraft = { goal: 'muscle', days: 3, equipment: 'gym', minutes: 60, protect: [] };
    renderGenerator();
    document.getElementById('genModal').classList.add('active');
}

function closeGenerator() {
    document.getElementById('genModal').classList.remove('active');
}

function renderGenerator() {
    document.getElementById('genBody').innerHTML = `
        ${GEN_QUESTIONS.map(q => `
            <div class="ready-q">
                <span>${q.label}</span>
                <div class="seg">${q.options.map(([value, label]) => `<button class="${genDraft[q.key] === value ? 'on' : ''}" onclick="setGen('${q.key}', ${JSON.stringify(value).replace(/"/g, '&quot;')})">${label}</button>`).join('')}</div>
            </div>`).join('')}
        <div class="ready-q">
            <span>Go easy on</span>
            <div class="seg">${GEN_JOINTS.map(([key, label]) => `<button class="${genDraft.protect.includes(key) ? 'on' : ''}" onclick="toggleGenJoint('${key}')">${label}</button>`).join('')}</div>
        </div>
        <p class="ready-note">The coach picks exercises for your equipment, avoids hard-on-the-joint moves you flag, and sets reps and rest for your goal. You can change anything before saving.</p>
        <button class="science-link" onclick="closeGenerator(); openScience()">How programs are built ›</button>
    `;
}

function setGen(key, value) {
    haptic();
    genDraft[key] = value;
    renderGenerator();
}

function toggleGenJoint(key) {
    haptic();
    genDraft.protect = genDraft.protect.includes(key) ? genDraft.protect.filter(k => k !== key) : [...genDraft.protect, key];
    renderGenerator();
}

// Best exercise for a pattern: available with the equipment, no heavy stress on protected joints,
// least joint stress first, and a different pick each time the pattern repeats in the week
function pickExercise(pattern, draft, used) {
    const allowed = GEN_EQUIPMENT[draft.equipment];
    const stress = item => draft.protect.reduce((sum, joint) => sum + (item[2][joint] || 0), 0);
    let options = GEN_PATTERNS[pattern].filter(item => allowed.includes(item[1]));
    const gentle = options.filter(item => draft.protect.every(joint => (item[2][joint] || 0) < 2));
    if (gentle.length) options = gentle;
    options = options.map((item, order) => ({ item, order })).sort((a, b) => stress(a.item) - stress(b.item) || a.order - b.order).map(o => o.item);
    const fresh = options.find(item => !used.has(item[0]));
    return fresh || options[0] || null;
}

function generateProgram(draft) {
    const goal = GEN_GOALS[draft.goal];
    const perDay = draft.minutes <= 45 ? 4 : draft.minutes <= 60 ? 5 : 6;
    const library = new Map(exerciseLibrary().map(e => [e.name, e]));
    const used = new Set();
    const days = GEN_SPLITS[draft.days].map(([name, patterns]) => {
        const exercises = [];
        patterns.slice(0, perDay).forEach(pattern => {
            const pick = pickExercise(pattern, draft, used);
            if (!pick || exercises.some(e => e.name === pick[0])) return;
            used.add(pick[0]);
            const scheme = !GEN_COMPOUNDS.includes(pattern) ? goal.accessory : exercises.length < 2 ? goal.main : goal.compound;
            const [sets, repMin, repMax, rest] = scheme;
            const lib = library.get(pick[0]) || {};
            exercises.push({
                id: `${slugify(pick[0])}-${randomId(4)}`,
                name: pick[0], unit: lib.unit || 'kg', sets, repMin, repMax, rest,
                thresholds: lib.thresholds || null, standardGender: lib.standardGender, bar: !!lib.bar,
                swapKey: lib.swapKey, note: lib.note || '', per: lib.per, repLabel: lib.repLabel,
            });
        });
        return { name, exercises };
    });
    return { id: `custom-${randomId()}`, isNew: true, name: `${goal.name} · ${draft.days} days`, days };
}

function createGeneratedProgram() {
    closeGenerator();
    builder = generateProgram(genDraft);
    renderBuilder();
    showScreen('builder');
    showToast('Your program is ready. Review it, then Save');
}

// ════════════════════════════════════════════
//  THE SCIENCE: what each coach rule is based on
// ════════════════════════════════════════════

// Each section: the rule in one line, why, the evidence, and an honest note on what is a judgement call.
// References link to the paper's DOI when known, otherwise to a PubMed search for the exact title.
const COACH_SCIENCE = [
    {
        title: 'Weights go up step by step',
        rule: 'Hit the top of the rep range on every set, then add the smallest step (2–2.5 kg).',
        why: 'Muscles and strength keep adapting only while the challenge keeps rising. Working in a rep range and adding load once the top is reached is the progression model recommended for healthy adults.',
        note: 'The step sizes match standard plates and dumbbells; they are practical choices, not values from a study.',
        refs: [
            ['American College of Sports Medicine. Med Sci Sports Exerc. 2009;41(3):687–708.', 'American College of Sports Medicine position stand. Progression models in resistance training for healthy adults'],
            ['Schoenfeld BJ, Grgic J, Ogborn D, Krieger JW. J Strength Cond Res. 2017;31(12):3508–3523.', 'Strength and Hypertrophy Adaptations Between Low- vs. High-Load Resistance Training: A Systematic Review and Meta-analysis'],
        ],
    },
    {
        title: 'Warm-up',
        rule: 'Every lifting day opens with a few minutes of easy cardio, a handful of moving drills for the parts of the body that day loads (legs, hips, pushing, pulling), then two or three lighter sets of the first big lift, building toward your working weight.',
        why: 'Moving drills and lighter sets of the main lift prepare you for heavy work: in reviews, warm-ups with dynamic movement and specific, heavier sets improved strength and power. Long static stretches held for a minute or more before lifting cost a few percent of performance; short holds followed by moving work make little difference.',
        note: 'The ramp-up percentages (about 50%, 70% and 85% of your working weight) are a coaching convention, not a tested protocol. Warm-up drills are never logged and never count toward sets or progress.',
        refs: [
            ['Behm DG, Blazevich AJ, Kay AD, McHugh M. Appl Physiol Nutr Metab. 2016;41(1):1–11.', 'Acute effects of muscle stretching on physical performance, range of motion, and injury incidence in healthy active individuals: a systematic review', '10.1139/apnm-2015-0235'],
            ['McCrary JM, Ackermann BJ, Halaki M. Br J Sports Med. 2015;49(14):935–942.', 'A systematic review of the effects of upper body warm-up on performance and injury', '10.1136/bjsports-2014-094228'],
        ],
    },
    {
        title: 'Missed sessions',
        rule: 'If you do a later session first, the one you skipped comes next (B instead of A → A, then C). If a missed or shortened session leaves a muscle short of what your program plans for it this week (up to 10 sets), its next session offers one extra set, which you can add or skip.',
        why: 'When the total weekly sets are the same, training a muscle once or several times a week builds about the same amount of muscle, so what matters after a missed day is getting the week’s sets back, not the exact day.',
        note: 'Doing the skipped session next is a coaching convention, not a tested rule. The extra set is capped (one per exercise, two per muscle) and never offered in a deload week or on a low check-in, so catching up doesn’t pile on fatigue.',
        refs: [
            ['Schoenfeld BJ, Grgic J, Krieger J. J Sports Sci. 2019;37(11):1286–1295.', 'How many times per week should a muscle be trained to maximize muscle hypertrophy? A systematic review and meta-analysis of studies examining the effects of resistance training frequency', '10.1080/02640414.2018.1555906'],
        ],
    },
    {
        title: 'Balance over time',
        rule: 'If a muscle your program trains goes 10 days or more without any work while you keep training, or falls under 80% of its usual weekly sets in two of the last three weeks you trained, the coach card says so once, with the session that trains it.',
        why: 'Muscle growth follows the weekly number of hard sets a muscle gets. A muscle that keeps missing out (skipped leg days, a session always cut short, an exercise swapped for something easier) slowly falls behind the rest of the program.',
        note: 'The 10 days and the 80% are coaching conventions, chosen to catch a pattern rather than one off week. Swapped exercises count for the muscles they actually train.',
        refs: [
            ['Schoenfeld BJ, Ogborn D, Krieger JW. J Sports Sci. 2017;35(11):1073–1082.', 'Dose-response relationship between weekly resistance training volume and increases in muscle mass: A systematic review and meta-analysis', '10.1080/02640414.2016.1210197'],
        ],
    },
    {
        title: 'Sets per muscle',
        rule: 'Progress counts hard sets per muscle over the last 7 days and shows them against about 10–20 a week. A supporting muscle counts half a set.',
        why: 'A 2025 meta-regression of 67 studies (over 2,000 people) found muscle growth keeps rising as weekly sets go up, with smaller gains for each extra set; counting a set for a supporting muscle as half a set fitted the data best. An earlier meta-analysis put 10 or more sets per muscle in the top group.',
        note: 'About 20 as the upper end is a coaching convention for recovery, not a tested limit. If your goal isn’t muscle, fewer sets are fine.',
        refs: [
            ['Pelland JC, Remmert JF, Robinson ZP, et al. Sports Med. 2026;56(2):481–505.', 'The Resistance Training Dose Response: Meta-Regressions Exploring the Effects of Weekly Volume and Frequency on Muscle Hypertrophy and Strength Gains', '10.1007/s40279-025-02344-w'],
            ['Schoenfeld BJ, Ogborn D, Krieger JW. J Sports Sci. 2017;35(11):1073–1082. doi:10.1080/02640414.2016.1210197', 'Dose-response relationship between weekly resistance training volume and increases in muscle mass: A systematic review and meta-analysis'],
        ],
    },
    {
        title: 'Training at home',
        rule: 'Hearth and Hearthfire use bodyweight, bands and a backpack. Every work set ends 0–3 reps short of failure; when you reach the top of the range on every set, make it harder: load the backpack, then a 3 s lowering, then a pause, then a harder version.',
        why: 'Across 28 studies, light, moderate and heavy loads taken close to failure built the same amount of muscle; heavy loads built more maximal strength. Push-ups matched to 40% of a bench press grew the chest and triceps like the bench press, and band training gave the same strength gains as machines and dumbbells.',
        note: 'Without heavy loads, your one-rep max will rise more slowly than in a gym, and sets take more effort to reach the same closeness to failure. Glute shape is partly genetic, and fat can’t be lost from one spot.',
        refs: [
            ['Lopez P, Radaelli R, Taaffe DR, et al. Med Sci Sports Exerc. 2021;53(6):1206–1216.', 'Resistance Training Load Effects on Muscle Hypertrophy and Strength Gain: Systematic Review and Network Meta-analysis', '10.1249/MSS.0000000000002585'],
            ['Kikuchi N, Nakazato K. J Exerc Sci Fit. 2017;15(1):37–42.', 'Low-load bench press and push-up induce similar muscle hypertrophy and strength gain', '10.1016/j.jesf.2017.06.003'],
            ['Lopes JSS, Machado AF, Micheletti JK, et al. SAGE Open Med. 2019;7:2050312119831116.', 'Effects of training with elastic resistance versus conventional resistance on muscular strength: A systematic review and meta-analysis', '10.1177/2050312119831116'],
            ['Plotkin DL, Rodas MA, Vigotsky AD, et al. Front Physiol. 2023;14:1279170.', 'Hip thrust and back squat training elicit similar gluteus muscle hypertrophy and transfer similarly to the deadlift', '10.3389/fphys.2023.1279170'],
        ],
    },
    {
        title: 'Alignment work',
        rule: 'The home programs open with short-foot holds, wall angels, chin tucks, a dead bug, a glute bridge and band pull-aparts, and train the upper glute and single-leg control. Cues all session: arch lifted, knee over the second toe, ribs over the pelvis, chin gently tucked.',
        why: 'Short-foot exercise done for 5 weeks or more improved the foot arch in most trials. Corrective exercise clearly improved forward head, rounded shoulders and upper-back rounding in recent meta-analyses. Hip strengthening helped knee pain and function.',
        note: 'Honest limits: better posture angles did not consistently mean less pain or better function; hip strengthening helped knees without changing measured knee alignment; and long-term effects on the arch are unclear. None of this changes bone shape.',
        refs: [
            ['Hara S, Kitano M, Kudo S. J Back Musculoskelet Rehabil. 2023;36(1):21–33.', 'The effects of short foot exercises to treat flat foot deformity: A systematic review', '10.3233/BMR-210374'],
            ['Khorramroo F, Rostami M, Bafrouei MJ. BMC Sports Sci Med Rehabil. 2026;18(1).', 'Corrective exercises strongly improve posture but fail to produce consistent clinical or functional benefits in patients with upper crossed syndrome', '10.1186/s13102-026-01707-8'],
            ['Sepehri S, Sheikhhoseini R, Piri H, Sayyadi P. BMC Musculoskelet Disord. 2024;25(1):105.', 'The effect of various therapeutic exercises on forward head posture, rounded shoulder, and hyperkyphosis among people with upper crossed syndrome', '10.1186/s12891-024-07224-4'],
            ['Raghava Neelapala YV, Bhagat M, Shah P. J Geriatr Phys Ther. 2020;43(2):89–98.', 'Hip Muscle Strengthening for Knee Osteoarthritis: A Systematic Review of Literature', '10.1519/JPT.0000000000000214'],
        ],
    },
    {
        title: 'When a lift stalls',
        rule: 'A stall is the same weight and the same best set two sessions running. Each time it repeats, the coach climbs one step: +1 rep, then +1 set, then a slower tempo, then (isolation and machine lifts only) a drop set on the last set, and only then a reset about 10% lighter.',
        why: 'Progression can come from load, reps, sets or time under tension. Trying the cheapest change first keeps recovery intact; drop sets go last and only on small lifts, because taken to failure the big lifts cost more recovery than they return.',
        note: 'The order is a coaching convention (it follows the partner program spec), not something a single study ranks. A session without a weight jump is not a stall: at an intermediate stage, load goes up about weekly.',
        refs: [
            ['American College of Sports Medicine. Med Sci Sports Exerc. 2009;41(3):687–708.', 'American College of Sports Medicine position stand. Progression models in resistance training for healthy adults'],
        ],
    },
    {
        title: 'Rating each set: Easy, Good, Hard, Max',
        rule: 'Each rating is "reps left in the tank": Easy ≈ 4+, Good ≈ 2–3, Hard ≈ 1, Max = 0.',
        why: 'The reps-in-reserve scale is a practical, studied way to rate effort in strength training. Going all the way to failure is not needed: a meta-analysis found no clear advantage for training to failure over stopping a little short, so the coach aims for sets that are hard but not all-out, and adjusts when they are clearly too easy or too hard.',
        note: 'Ratings are subjective and get more accurate with practice, especially near failure.',
        refs: [
            ['Zourdos MC, Klemp A, Dolan C, et al. J Strength Cond Res. 2016;30(1):267–275.', 'Novel Resistance Training-Specific Rating of Perceived Exertion Scale Measuring Repetitions in Reserve', '10.1519/JSC.0000000000001049'],
            ['Refalo MC, Helms ER, Trexler ET, Hamilton DL, Fyfe JJ. Sports Med. 2023;53(3):649–665.', 'Influence of Resistance Training Proximity-to-Failure on Skeletal Muscle Hypertrophy: A Systematic Review with Meta-analysis', '10.1007/s40279-022-01784-y'],
        ],
    },
    {
        title: 'Adjusting to the day',
        rule: 'Easy sets → heavier next time; missed reps at max effort → one step lighter. A rough night or low energy → a lighter, shorter session.',
        why: 'Adjusting load to how you perform on the day (autoregulation) gives results at least as good as fixed percentages. Poor sleep measurably lowers performance, so trimming the session protects quality.',
        note: 'The 10% reduction and "one set fewer" are sensible coaching defaults rather than exact study values.',
        refs: [
            ['Helms ER, Byrnes RK, Cooke DM, et al. Front Physiol. 2018;9:247.', 'RPE vs. Percentage 1RM Loading in Periodized Programs Matched for Sets and Repetitions', '10.3389/fphys.2018.00247'],
            ['Greig L, Stephens Hemingway BH, Aspe RR, et al. Sports Med. 2020;50(11):1873–1887.', 'Autoregulation in Resistance Training: Addressing the Inconsistencies', '10.1007/s40279-020-01330-8'],
            ['Fullagar HH, Skorski S, Duffield R, et al. Sports Med. 2015;45(2):161–186.', 'Sleep and athletic performance: the effects of sleep loss on exercise performance, and physiological and cognitive responses to exercise'],
        ],
    },
    {
        women: true,
        title: 'Period symptoms',
        rule: 'With Period check-in on, strong symptoms make the session about 10% lighter with one set fewer, and mild ones keep it from being a push day. The coach never plans training by cycle phase.',
        why: 'In a review of 78 studies, performance was at most trivially lower in the first days of the period, and strength barely changed across the cycle; the authors advise going by each woman’s own response rather than general rules. Symptoms such as cramps and fatigue vary a lot between women and months, so the check-in asks about them directly. Regular exercise eased pain, fatigue and low mood in women with premenstrual symptoms.',
        note: 'Research on the cycle is still thin and often low quality. Your answer only shapes that day’s session and is not saved.',
        refs: [
            ['McNulty KL, Elliott-Sale KJ, Dolan E, et al. Sports Med. 2020;50(10):1813–1827.', 'The Effects of Menstrual Cycle Phase on Exercise Performance in Eumenorrheic Women: A Systematic Review and Meta-Analysis', '10.1007/s40279-020-01319-3'],
            ['Blagrove RC, Bruinvels G, Pedlar CR. J Sci Med Sport. 2020;23(12):1220–1227.', 'Variations in strength-related measures during the menstrual cycle in eumenorrheic women: A systematic review and meta-analysis', '10.1016/j.jsams.2020.04.022'],
            ['Li X, Ding F, Ma X, et al. BMC Womens Health. 2026;26(1):75.', 'A systematic review of exercise interventions on negative affect, pain, and fatigue in women with premenstrual syndrome', '10.1186/s12905-025-04242-9'],
        ],
    },
    {
        title: 'Deload weeks',
        rule: 'When 2+ lifts stall, after two all-out sessions in a row, or after about 7 hard weeks: one week ~10% lighter with fewer sets.',
        why: 'Experienced strength and physique coaches use deloads to manage fatigue, usually 5–7 days every 4–6 weeks, mostly by cutting sets and effort. In a randomised trial, a week of no training mid-block left muscle growth unchanged but gave smaller strength gains, so the coach deloads by training lighter rather than stopping, and only when fatigue shows.',
        note: 'Research on deloads is still young. The triggers here are coaching rules, and you can always skip one.',
        refs: [
            ['Bell L, Nolan D, Immonen V, et al. Front Sports Act Living. 2022;4:1073223.', 'You can\'t shoot another bullet until you\'ve reloaded the gun: Coaches\' perceptions, practices and experiences of deloading in strength and physique sports', '10.3389/fspor.2022.1073223'],
            ['Coleman M, Burke R, Augustin F, et al. PeerJ. 2024;12:e16777.', 'Gaining more from doing less? The effects of a one-week deload period during supervised resistance training on muscular adaptations', '10.7717/peerj.16777'],
        ],
    },
    {
        title: 'Coming back after time off',
        rule: 'After a break (a week longer than your usual gap between sessions: 9 days on a 3-day program, 11 on a once- or twice-a-week one), the first session is 10% lighter and the coach builds you back up from there.',
        why: 'Strength drops when training stops, and the drop grows with the length of the break; it is larger in people over 65. Starting a little lighter and building back up matches what you can actually lift and keeps soreness down. Lighter days never stack: a break, a deload and a tough check-in together mean one cut of about 15%, not three.',
        note: 'The trigger (a week beyond your usual gap) and the 10% reduction are coaching choices; after a short break most people rebuild quickly.',
        refs: [
            ['Bosquet L, Berryman N, Dupuy O, et al. Scand J Med Sci Sports. 2013;23(3):e140–e149.', 'Effect of training cessation on muscular performance: a meta-analysis', '10.1111/sms.12047'],
        ],
    },
    {
        title: 'How generated programs are built',
        rule: 'Each muscle trained about twice a week, roughly 10+ hard sets per muscle weekly, heavier sets for the main lifts and lighter, higher-rep accessories.',
        why: 'With the same weekly sets, training a muscle more often adds strength but changes muscle size little, so twice a week mainly keeps each session manageable. More weekly sets give more growth, with smaller gains for each extra set, and a wide range of loads builds muscle when sets are hard enough.',
        note: 'Exercise picks and joint-friendly swaps are coaching choices. If something hurts, swap it out.',
        refs: [
            ['Pelland JC, Remmert JF, Robinson ZP, et al. Sports Med. 2026;56(2):481–505.', 'The Resistance Training Dose Response: Meta-Regressions Exploring the Effects of Weekly Volume and Frequency on Muscle Hypertrophy and Strength Gains', '10.1007/s40279-025-02344-w'],
            ['Schoenfeld BJ, Grgic J, Ogborn D, Krieger JW. J Strength Cond Res. 2017;31(12):3508–3523.', 'Strength and Hypertrophy Adaptations Between Low- vs. High-Load Resistance Training: A Systematic Review and Meta-analysis', '10.1519/JSC.0000000000002200'],
        ],
    },
    {
        title: 'Cardio zones',
        rule: 'Max heart rate ≈ 208 − 0.7 × age (women: 206 − 0.88 × age); most cardio in Zone 2; 150 minutes of moderate activity a week.',
        why: 'The Tanaka formula fits adults better than 220 − age; for women the Gulati formula fits better, as the male-based formulas overestimate their max. The talk test tracks the top of Zone 2. WHO recommends 150–300 moderate minutes a week. Intervals raise fitness fast; for fat loss they give a modest edge over steady cardio in short studies, so steady cardio remains a fine choice.',
        note: 'Formulas can be 10+ beats off for an individual; the talk test is a good check.',
        refs: [
            ['Tanaka H, Monahan KD, Seals DR. J Am Coll Cardiol. 2001;37(1):153–156.', 'Age-predicted maximal heart rate revisited'],
            ['Gulati M, Shaw LJ, Thisted RA, et al. Circulation. 2010;122(2):130–137. doi:10.1161/CIRCULATIONAHA.110.939249', 'Heart rate response to exercise stress testing in asymptomatic women: the St. James Women Take Heart Project'],
            ['Persinger R, Foster C, Gibson M, et al. Med Sci Sports Exerc. 2004;36(9):1632–1636.', 'Consistency of the talk test for exercise prescription'],
            ['Bull FC, Al-Ansari SS, Biddle S, et al. Br J Sports Med. 2020;54(24):1451–1462.', 'World Health Organization 2020 guidelines on physical activity and sedentary behaviour'],
            ['Helgerud J, Høydal K, Wang E, et al. Med Sci Sports Exerc. 2007;39(4):665–671.', 'Aerobic high-intensity intervals improve VO2max more than moderate training'],
            ['Deng Z, Li Q, Ma M, et al. BMC Sports Sci Med Rehabil. 2026;18(1).', 'Efficacy of different high-intensity interval training versus moderate-intensity continuous training for body composition and cardiorespiratory fitness in obese/overweight patients: a systematic review and network meta-analysis', '10.1186/s13102-026-01686-w'],
        ],
    },
    {
        title: 'Cardio alongside lifting',
        rule: 'Cardio at normal amounts doesn’t cost you muscle or strength. On days with both, lift first.',
        why: 'An umbrella review of 17 meta-analyses found that adding cardio to lifting improved aerobic fitness while strength, power and muscle growth matched lifting alone; lifting before cardio trended slightly better. Sprint intervals added fitness without hurting strength. At the level of single muscle fibres there may be a small cost, larger with running than with cycling.',
        note: 'Data on highly trained athletes are scarce, and “lift first” is a trend rather than a firm result. If your legs are the priority, cycling is the gentler choice.',
        refs: [
            ['Held S, Wolf L, Rappelt L, et al. Sports Med. 2026;56(6):1489–1512.', 'Maximizing Adaptations in Concurrent Training: An Umbrella Review of Meta-analyses', '10.1007/s40279-026-02401-y'],
            ['Lundberg TR, Feuerbacher JF, Sünkeler M, Schumann M. Sports Med. 2022;52(10):2391–2403.', 'The Effects of Concurrent Aerobic and Strength Training on Muscle Fiber Hypertrophy: A Systematic Review and Meta-Analysis', '10.1007/s40279-022-01688-x'],
            ['Ferraro-Farro D, Bandeira-Guimarães M, Blanco-Rambo E, et al. Int J Sports Med. 2026;47(10):747–759.', 'Does Sprint Interval Training Cause Interference in Concurrent Training? A Meta-Analysis Study', '10.1055/a-2820-4527'],
        ],
    },
    {
        title: 'Steps',
        rule: 'A daily step goal, 10,000 by default; reaching it ticks the steps habit.',
        why: 'Across 15 large studies, more daily steps were linked with lower risk of death, with benefits levelling off around 6,000–8,000 steps for older adults and 8,000–10,000 for younger adults.',
        note: 'These are observational links, not proof that steps alone cause the benefit.',
        refs: [
            ['Paluch AE, Bajpai S, Bassett DR, et al. Lancet Public Health. 2022;7(3):e219–e228.', 'Daily steps and all-cause mortality: a meta-analysis of 15 international cohorts'],
        ],
    },
    {
        title: 'Wander breaks',
        rule: 'If you sit for work, Settings → Reminders → Wander breaks sends a reminder after every 45, 60 or 90 minutes of sitting, on weekdays in your work hours: get up and walk for about 10 minutes.',
        why: 'Breaking up long sitting with light walking lowers blood sugar and insulin after meals, and walking works better than only standing. In a trial testing different schedules, 5 minutes of walking every 30 minutes lowered blood sugar the most, and even 1 minute every hour lowered blood pressure.',
        note: 'Ten minutes is our pick between what the trials tested and what fits a work day; shorter, more frequent breaks may suit blood sugar better. These are short lab studies, so the long-term effect is less certain. The app can’t tell whether you’re already moving, so some reminders will come at the wrong time.',
        refs: [
            ['Duran AT, Friel CP, Serafini MA, et al. Med Sci Sports Exerc. 2023;55(5):847–855.', 'Breaking Up Prolonged Sitting to Improve Cardiometabolic Risk: Dose-Response Analysis of a Randomized Crossover Trial', '10.1249/MSS.0000000000003109'],
            ['Loh R, Stamatakis E, Folkerts D, et al. Sports Med. 2020;50(2):295–330.', 'Effects of Interrupting Prolonged Sitting with Physical Activity Breaks on Blood Glucose, Insulin and Triacylglycerol Measures: A Systematic Review and Meta-analysis', '10.1007/s40279-019-01183-w'],
            ['Buffey AJ, Herring MP, Langley CK, et al. Sports Med. 2022;52(8):1765–1787.', 'The Acute Effects of Interrupting Prolonged Sitting Time in Adults with Standing and Light-Intensity Walking on Biomarkers of Cardiometabolic Health in Adults: A Systematic Review and Meta-analysis', '10.1007/s40279-022-01649-4'],
        ],
    },
    {
        title: 'Daily habits',
        rule: 'Six daily habits chosen by your goal, not your program: steps, protein for your goal and bodyweight, sleep (7+ hours) and a direction for eating. Each goal has its own section below.',
        why: 'Training builds the stimulus; whether you lose fat or gain muscle depends mostly on what you eat, how you sleep and how much you move. The 2026 position stand of the International Society of Sports Nutrition puts protein at 1.2–1.6 g per kg a day for general health and 1.6–2.2 g with resistance training, higher while dieting.',
        note: 'Ranges, not exact targets: needs differ between people. The calorie habits are a direction to follow, not a count the app checks.',
        refs: [
            ['Morton RW, Murphy KT, McKellar SR, et al. Br J Sports Med. 2018;52(6):376–384. doi:10.1136/bjsports-2017-097608', 'A systematic review, meta-analysis and meta-regression of the effect of protein supplementation on resistance training-induced gains in muscle mass and strength in healthy adults'],
            ['Watson NF, Badr MS, Belenky G, et al. J Clin Sleep Med. 2015;11(8):931–952. doi:10.5664/jcsm.4950', 'Joint Consensus Statement of the American Academy of Sleep Medicine and Sleep Research Society on the Recommended Amount of Sleep for a Healthy Adult: Methodology and Discussion'],
            ['Aragon AA, Campbell BI, Schoenfeld BJ, et al. J Int Soc Sports Nutr. 2026;23(1):2740266.', 'International Society of Sports Nutrition position stand: diets for body weight reduction', '10.1080/15502783.2026.2740266'],
        ],
    },
    {
        goal: 'fatloss',
        title: 'Goal: lose fat',
        rule: 'Eat up to about 500 kcal a day under maintenance, lose about 0.5% of bodyweight a week, keep lifting hard, and eat 1.8–2.4 g of protein per kg.',
        why: 'Fat loss needs an energy deficit; the type of diet matters far less. The 2026 ISSN position stand finds low-carb and low-fat diets perform about the same, as do intermittent fasting and daily restriction, while very aggressive diets lose more muscle. Lifting and enough protein are what protect muscle in a deficit. In a meta-analysis, a deficit of about 500 kcal a day was enough to stop lean-mass gains, though strength still rose, so the deficit stays moderate.',
        note: 'Maintenance calories are an estimate: let your weekly weight trend guide you. Plateaus are normal, partly because the body moves less while dieting, which is why steps stay a daily habit. 1.8–2.4 g is our pick within the published ranges.',
        refs: [
            ['Aragon AA, Campbell BI, Schoenfeld BJ, et al. J Int Soc Sports Nutr. 2026;23(1):2740266.', 'International Society of Sports Nutrition position stand: diets for body weight reduction', '10.1080/15502783.2026.2740266'],
            ['Murphy C, Koehler K. Scand J Med Sci Sports. 2022;32(1):125–137.', 'Energy deficiency impairs resistance training gains in lean mass but not strength: A meta-analysis and meta-regression', '10.1111/sms.14075'],
            ['Ashtary-Larky D, Mohammadi S. Health Sci Rep. 2026;9(7):e72803.', 'Weight Loss Plateau: Reasons, Challenges, and Solutions: A Narrative Review', '10.1002/hsr2.72803'],
        ],
    },
    {
        goal: 'muscle',
        title: 'Goal: build muscle',
        rule: 'Eat a little over maintenance (gain about 0.25–0.5% of bodyweight a week), eat 1.6–2.2 g of protein per kg, and do 10+ hard sets per muscle a week.',
        why: 'In trained lifters, a larger calorie surplus mostly added fat rather than extra muscle or strength compared with a small one. More weekly sets keep adding muscle, with smaller gains for each extra set. Across 105 trials, lean mass kept rising with protein above 1.3 g per kg a day, but more slowly.',
        note: 'Beginners can grow at maintenance; the surplus matters more as you get experienced. The surplus trial was small (17 lifters, 8 weeks).',
        refs: [
            ['Helms ER, Spence AJ, Sousa C, et al. Sports Med Open. 2023;9(1):102.', 'Effect of Small and Large Energy Surpluses on Strength, Muscle, and Skinfold Thickness in Resistance-Trained Individuals: A Parallel Groups Design', '10.1186/s40798-023-00651-y'],
            ['Pelland JC, Remmert JF, Robinson ZP, et al. Sports Med. 2026;56(2):481–505.', 'The Resistance Training Dose Response: Meta-Regressions Exploring the Effects of Weekly Volume and Frequency on Muscle Hypertrophy and Strength Gains', '10.1007/s40279-025-02344-w'],
            ['Tagawa R, Watanabe D, Ito K, et al. Nutr Rev. 2021;79(1):66–75.', 'Dose-response relationship between protein intake and muscle mass increase: a systematic review and meta-analysis of randomized controlled trials', '10.1093/nutrit/nuaa104'],
        ],
    },
    {
        goal: 'recomp',
        title: 'Goal: lose fat and build muscle',
        rule: 'Eat around maintenance or slightly under, keep protein high (1.8–2.4 g per kg), and keep adding reps or weight.',
        why: 'Building muscle while losing fat is most realistic for beginners, people coming back after a break and people with more fat to lose. It allows a small calorie gap at most: in a meta-analysis, a deficit near 500 kcal a day stopped lean-mass gains. Lifting and enough protein are what let muscle grow while body fat falls.',
        note: 'Progress is slow and the scale barely moves, so judge by your lifts, your waist and photos. Lean, experienced lifters usually do better alternating a gaining phase and a losing phase. Trials on recomposition itself are few; this section is a coaching summary of the studies above.',
        refs: [
            ['Murphy C, Koehler K. Scand J Med Sci Sports. 2022;32(1):125–137.', 'Energy deficiency impairs resistance training gains in lean mass but not strength: A meta-analysis and meta-regression', '10.1111/sms.14075'],
            ['Aragon AA, Campbell BI, Schoenfeld BJ, et al. J Int Soc Sports Nutr. 2026;23(1):2740266.', 'International Society of Sports Nutrition position stand: diets for body weight reduction', '10.1080/15502783.2026.2740266'],
            ['Tagawa R, Watanabe D, Ito K, et al. Nutr Rev. 2021;79(1):66–75.', 'Dose-response relationship between protein intake and muscle mass increase: a systematic review and meta-analysis of randomized controlled trials', '10.1093/nutrit/nuaa104'],
        ],
    },
    {
        goal: 'strength',
        title: 'Goal: get stronger',
        rule: 'Heavier main lifts (4–6 reps), eat around maintenance, 1.6–2.2 g of protein per kg.',
        why: 'Heavy loads give the biggest gains in one-rep max, while muscle size grows across a wide range of loads. Strength kept rising even in a calorie deficit, unlike lean mass. Training a lift more often each week adds strength, with smaller gains each time, and periodised training gave more strength than unchanging training at the same volume.',
        note: 'Strength is partly a skill: practice with good form counts. Eating around maintenance is a choice for recovery, not a tested number.',
        refs: [
            ['Schoenfeld BJ, Grgic J, Ogborn D, Krieger JW. J Strength Cond Res. 2017;31(12):3508–3523.', 'Strength and Hypertrophy Adaptations Between Low- vs. High-Load Resistance Training: A Systematic Review and Meta-analysis', '10.1519/JSC.0000000000002200'],
            ['Pelland JC, Remmert JF, Robinson ZP, et al. Sports Med. 2026;56(2):481–505.', 'The Resistance Training Dose Response: Meta-Regressions Exploring the Effects of Weekly Volume and Frequency on Muscle Hypertrophy and Strength Gains', '10.1007/s40279-025-02344-w'],
            ['Murphy C, Koehler K. Scand J Med Sci Sports. 2022;32(1):125–137.', 'Energy deficiency impairs resistance training gains in lean mass but not strength: A meta-analysis and meta-regression', '10.1111/sms.14075'],
            ['Moesgaard L, Beck MM, Christiansen L, et al. Sports Med. 2022;52(7):1647–1666.', 'Effects of Periodization on Strength and Muscle Hypertrophy in Volume-Equated Resistance Training Programs: A Systematic Review and Meta-analysis', '10.1007/s40279-021-01636-1'],
        ],
    },
    {
        goal: 'general',
        title: 'Goal: maintain and stay fit',
        rule: 'Eat around maintenance (weight steady within about 1 kg), 1.2–1.6 g of protein per kg, strength training at least twice a week, and move every day.',
        why: 'For general health, the 2026 ISSN position stand puts protein at 1.2–1.6 g per kg a day. WHO recommends muscle-strengthening work on 2 or more days a week plus 150–300 minutes of moderate activity. More daily steps are linked with a lower risk of death, levelling off around 8,000–10,000 for younger adults.',
        note: 'Holding a weight you reached is a real goal, and the part most diets miss. If you aren’t trying to grow, fewer sets than the 10–20 range are fine.',
        refs: [
            ['Aragon AA, Campbell BI, Schoenfeld BJ, et al. J Int Soc Sports Nutr. 2026;23(1):2740266.', 'International Society of Sports Nutrition position stand: diets for body weight reduction', '10.1080/15502783.2026.2740266'],
            ['Bull FC, Al-Ansari SS, Biddle S, et al. Br J Sports Med. 2020;54(24):1451–1462.', 'World Health Organization 2020 guidelines on physical activity and sedentary behaviour'],
            ['Paluch AE, Bajpai S, Bassett DR, et al. Lancet Public Health. 2022;7(3):e219–e228.', 'Daily steps and all-cause mortality: a meta-analysis of 15 international cohorts'],
        ],
    },
    {
        title: 'Strength tiers',
        rule: 'Tier thresholds are scaled to your bodyweight (allometric scaling, exponent 0.67).',
        why: 'Strength does not rise in a straight line with bodyweight, so scaling by bodyweight to the power of about two-thirds compares people of different sizes more fairly.',
        note: 'The tier thresholds themselves are approximations from strength-standard tables, not research values. Treat them as motivation, not a test.',
        refs: [
            ['Jaric S. Sports Med. 2002;32(10):615–631.', 'Muscle strength testing: use of normalisation for body size'],
        ],
    },
];

// The section for your goal comes first (and open); the other goals follow the general sections
function scienceSections() {
    const shown = COACH_SCIENCE.filter(section => !section.women || userGender() === 'female');
    const yours = shown.filter(section => section.goal === userGoal());
    return [...yours, ...shown.filter(section => !yours.includes(section))];
}

function referenceLink(title, doi) {
    return doi ? `https://doi.org/${doi}` : `https://pubmed.ncbi.nlm.nih.gov/?term=${encodeURIComponent(title)}`;
}

function openScience(focus = '') {
    haptic();
    document.getElementById('scienceBody').innerHTML = `
        <p class="science-intro">Every rule the coach follows, why, and the research behind it. Where a number is a coaching judgement rather than a study result, it says so.</p>
        ${scienceSections().map(section => `
            <details class="science-item${section.goal === userGoal() ? ' yours' : ''}"${section.goal === userGoal() || section.title === focus ? ' open' : ''}${section.title === focus ? ' data-focus' : ''}>
                <summary>${section.goal === userGoal() ? '<em class="science-yours">Your goal</em>' : ''}<span>${escapeHtml(section.title)}</span><small>${escapeHtml(section.rule)}</small></summary>
                <p>${escapeHtml(section.why)}</p>
                <p class="science-note">${escapeHtml(section.note)}</p>
                <ol class="science-refs">
                    ${section.refs.map(([cite, title, doi]) => `<li><a href="${referenceLink(title, doi)}" target="_blank" rel="noopener">${escapeHtml(title)}</a><span>${escapeHtml(cite)}</span></li>`).join('')}
                </ol>
            </details>`).join('')}
        <p class="science-disclaimer">General fitness guidance, not medical advice. If you have a health condition, an injury or pain, check with a doctor or physiotherapist before training.</p>
    `;
    document.getElementById('scienceModal').classList.add('active');
    const target = focus && document.querySelector('#scienceBody [data-focus]');
    if (target) setTimeout(() => target.scrollIntoView({ block: 'start', behavior: 'smooth' }), 250);
}

function closeScience() {
    document.getElementById('scienceModal').classList.remove('active');
}

// ════════════════════════════════════════════
//  COACHING: insights, walkthrough, weekly recap, reminders
// ════════════════════════════════════════════

// ── Insight: one line on Today when something stands out (dismissable for the day) ──
function coachInsight() {
    const prog = PROGRAMS[currentProgram];
    const weekday = new Date().getDay();
    const stats = getStreakStats();
    const name = ex => exerciseDisplayName(ex, getCurrentWeek());

    // A rest day stays a rest day: no lift advice while Today shows "Recover"
    const restDay = todayOffDay(prog) && !todayMode;
    // A lift stuck for 3+ sessions: say the ladder's next step for it
    const stalled = !restDay && prog.exercises.find(ex => !ex.assist && ex.repLabel !== 's' && stallLength(ex.id) >= 3);
    if (stalled) {
        const step = getProgression(stalled);
        return { key: `stall-${stalled.id}-${stallLength(stalled.id)}`, icon: 'record', text: `${name(stalled)} is stuck. ${step ? step.text : ''}`.trim() };
    }
    const daysOff = daysSinceLastWorkout();
    if (daysOff !== null && daysOff >= Math.max(5, usualGap() + 4)) {
        return { key: 'layoff', icon: 'lift', text: `${daysOff} days since your last workout. ${prog.days[getNextDay()]} is ready when you are.` };
    }
    // Balance: a muscle left behind, or one that keeps ending weeks under plan. Never about the muscle today's top-up
    // already covers, and the shortfall not again once this week's recap has said it.
    const topUp = !restDay ? topUpOffer() : null;
    const covered = g => topUp && topUp.group === g;
    const behind = !restDay && muscleLeftBehind();
    if (behind && !covered(behind.group)) {
        return { key: `behind-${behind.group}`, icon: 'lift', text: balanceText('behind', behind), action: balanceAction(behind), science: 'Balance over time' };
    }
    const recapSaid = allData._recapSeen === addDays(mondayOf(todayStr()), -7);
    const shortfall = !restDay && !recapSaid && chronicShortfall();
    if (shortfall && !covered(shortfall.group)) {
        return { key: `short-${shortfall.group}-${mondayOf(todayStr())}`, icon: 'lift', text: balanceText('short', shortfall), action: balanceAction(shortfall), science: 'Balance over time' };
    }
    if (stats.streak >= 2 && stats.thisWeek === 0 && (weekday === 5 || weekday === 6 || weekday === 0)) {
        return { key: 'streak', icon: 'streak', text: `Your ${stats.streak}-week streak ends Sunday. One workout this weekend keeps it alive.` };
    }
    // Only what matters today: cardio and steps are covered by the weekly quests, gains by the Progress strength card
    const near = nearestBadgeText();
    if (near) return { key: near.key, icon: near.track.icon, text: near.text };
    return null;
}

function insightDismissKey() {
    return currentUser ? `wt_insight_${currentUser.id}` : null;
}

function renderInsight() {
    const el = document.getElementById('insightCard');
    if (!el) return;
    const insight = coachInsight();
    let dismissed = '';
    try { dismissed = localStorage.getItem(insightDismissKey()) || ''; } catch (e) { /* private mode */ }
    if (!insight || dismissed === `${insightStamp(insight.key)}|${insight.key}`) {
        el.innerHTML = '';
        return;
    }
    el.innerHTML = `
        <div class="insight">
            <span class="insight-icon">${achievementIcon(insight.icon, 18)}</span>
            <p${insight.science ? ` class="tappable" onclick="openScience('${insight.science}')"` : ''}>${escapeHtml(insight.text)}</p>
            ${insight.action ? `<button class="insight-act" onclick="${insight.action.onclick}">${escapeHtml(insight.action.label)}</button>` : ''}
            <button class="insight-close" onclick="dismissInsight('${insight.key}')" aria-label="Dismiss">×</button>
        </div>`;
}

// Balance lines are dismissed for the week (they say it once); everything else for the day
function insightStamp(key) {
    return /^(behind|short)-/.test(key) ? mondayOf(todayStr()) : todayStr();
}

function dismissInsight(key) {
    haptic();
    try { localStorage.setItem(insightDismissKey(), `${insightStamp(key)}|${key}`); } catch (e) { /* private mode */ }
    renderInsight();
}

// ── First-time walkthrough: a spotlight over each part of Today ──
// The first visit gets a 3-stop tour (start, rings, the tab bar); everything else is taught by one-time tips
// when it first matters. Settings → Help → Replay runs the full 10-stop tour.
let tourStep = -1;
let tourFull = false;

const SHORT_TOUR = ['start', 'rings', 'nav'];

function tourSteps() {
    const steps = allTourSteps();
    if (tourFull) return steps.filter(step => step.id !== 'nav');
    return SHORT_TOUR.map(id => steps.find(step => step.id === id));
}

function allTourSteps() {
    const lifting = document.getElementById('liftView').style.display !== 'none';
    const cardioProgram = isCardioProgram();
    const cardioOn = cardioTarget() > 0;
    // The rings change with the program and the cardio setting, so the text does too
    const rings = cardioProgram
        ? (cardioOn
            ? 'Cardio sessions this week, cardio minutes toward your weekly target, and today\'s steps. A ring turns gold when it closes.'
            : 'Cardio sessions this week and today\'s steps. A ring turns gold when it closes.')
        : (cardioOn
            ? 'Lifting this week, cardio minutes toward your weekly target, and today\'s steps. A ring turns gold when it closes.'
            : 'Lifting this week and today\'s steps. A ring turns gold when it closes.');
    const start = cardioProgram
        ? { id: 'start', target: '#startWorkoutBtn', title: 'Start here', text: 'Today\'s session: each block, the zone to stay in and your heart rate. Odyr times every block for you.' }
        : lifting
            ? { id: 'start', target: '#startWorkoutBtn', title: 'Start here', text: 'Today\'s session. Weights are filled in for you, and records and badges unlock as you go.' }
            : { id: 'start', target: '#restDay', title: 'Rest day', text: 'Recovery comes first. Cardio is optional, and lifting is one tap away.' };
    return [
        { id: 'rings', target: '.hero-rings', title: cardioOn ? 'Three rings' : 'Two rings', text: rings },
        { target: '#sagaCard', title: 'Your journey', text: 'Workouts, cardio, steps and habits move you along Odyr\'s road. Each landmark unlocks a page of his journal. Tap the card to see the map.' },
        { target: '#weekPlan', title: 'Your week', text: cardioOn
            ? 'Lifting days are named; dashed days are optional cardio. Miss a day and the next session simply waits for you.'
            : 'Lifting days are named; the others are for rest. Miss a day and the next session simply waits for you.' },
        start,
        { target: '#questsCard', title: 'Weekly quests', text: 'Three new goals every Monday, set from your log and your goal. Each one you complete is worth 75 XP.' },
        { target: '#todayHero .hl-open', title: 'Steps', text: 'Tap Steps for your daily steps from Apple Health, with a one-time setup.' },
        { target: '#habitsCard', title: 'Daily habits', text: 'Set by your goal in Settings. Fat loss or muscle comes from these, whatever program you follow.' },
        { target: '.bottom-nav > .tab-btn[onclick="switchTab(\'progress\')"]', title: 'Progress', text: 'Your level, your consistency score, strength over time and a chart for every lift.' },
        { target: '.bottom-nav > .tab-btn[onclick="switchTab(\'settings\')"]', title: 'Settings', text: 'Your goal, cardio level, language and sounds. Help → How the coach works explains every rule, with its sources.' },
        { id: 'nav', target: '.bottom-nav', title: 'Everything else', text: 'Progress shows how far you’ve come; Settings holds your goal and help. The rest explains itself as you go.' },
    ];
}

function startTour(full = false) {
    if (!document.getElementById('mainApp').classList.contains('active')) return;
    tourFull = full;
    hideCoachTip();
    showTab('today');
    tourStep = 0;
    document.getElementById('tour').classList.add('show');
    showTourStep();
}

function showTourStep() {
    const steps = tourSteps();
    const step = steps[tourStep];
    const target = document.querySelector(step.target);
    if (!target || !target.getBoundingClientRect().width) {
        nextTourStep();
        return;
    }
    const fixed = getComputedStyle(target.closest('.bottom-nav') || target).position === 'fixed';
    if (!fixed) target.scrollIntoView({ block: 'center' });
    setTimeout(() => {
        const r = target.getBoundingClientRect();
        const pad = 8;
        const spot = document.getElementById('tourSpot');
        spot.style.left = `${r.left - pad}px`;
        spot.style.top = `${r.top - pad}px`;
        spot.style.width = `${r.width + pad * 2}px`;
        spot.style.height = `${r.height + pad * 2}px`;
        const card = document.getElementById('tourCard');
        card.querySelector('h3').textContent = step.title;
        card.querySelector('p').textContent = step.text;
        card.querySelector('.tour-dots').innerHTML = steps.map((_, i) => `<i class="${i === tourStep ? 'on' : ''}"></i>`).join('');
        card.querySelector('.tour-next').textContent = tourStep === steps.length - 1 ? 'Done' : 'Next';
        // Card goes below the spotlight, or above it when there isn't room
        const below = r.bottom + 16 + 190 < window.innerHeight;
        card.style.top = below ? `${r.bottom + pad + 12}px` : '';
        card.style.bottom = below ? '' : `${window.innerHeight - r.top + pad + 12}px`;
    }, fixed ? 0 : 280);
}

function nextTourStep() {
    haptic();
    tourStep++;
    if (tourStep >= tourSteps().length) endTour();
    else showTourStep();
}

function endTour() {
    tourStep = -1;
    document.getElementById('tour').classList.remove('show');
    window.scrollTo(0, 0);
    if (!allData._tourDone) {
        allData._tourDone = todayStr();
        scheduleSave();
    }
}

// Shown once per account, the first time Today opens with nothing else on screen
function maybeStartTour() {
    if (allData._tourDone || tourStep >= 0) return;
    setTimeout(() => {
        const busy = document.getElementById('recordMoment').classList.contains('show')
            || document.getElementById('celebrate').classList.contains('show')
            || document.querySelector('.modal-overlay.active');
        if (!allData._tourDone && !busy && document.getElementById('page-today').classList.contains('active')) startTour();
    }, 900);
}

// ── One-time tips: one short line the first time something matters, then never again ──
// Seen tips are kept in workout_data._tips ({id: date}). One tip on screen at a time (the rest queue);
// on Today at most one tip per visit, and none until the first workout is logged.
const COACH_TIPS = {
    'wo-first': 'Do the set, then tick it. Change the weight or reps first if they were different.',
    'wo-effort': 'How did it feel? Your answer sets next time’s weight.',
    'wo-rest': 'Rest counts down at the bottom. Form shows how to do an exercise; Swap changes it.',
    'wo-summary': 'Your workout in one page. Your level and your journey just moved.',
    journey: 'You moved along Odyr’s road. Tap the card to see the map and his journal.',
    quests: 'New: weekly quests. Three goals every Monday, worth 75 XP each. Tap to see this week’s.',
    trials: 'New: Trials. Each stretch of the road has a challenge, and finishing it earns a Relic.',
    badges: 'New: badges. The ones you’ve earned so far are waiting in the trophy room on Progress.',
    restday: 'Rest day. Recovery comes first; cardio is optional.',
    progress: 'Tap a lift to see its chart and your weekly log.',
    topup: 'A missed or shortened session left a muscle behind. One extra set evens out the week.',
    move: 'Sitting a lot? Wander breaks remind you to walk for 10 minutes, and help your goal. Turn them on in Settings → Reminders.',
};
const tipQueue = [];
let tipShowing = null;
let todayTipShown = false;

function tipSeen(id) {
    return !!(allData._tips && allData._tips[id]);
}

function queueTip(id) {
    if (!COACH_TIPS[id] || tipSeen(id) || tipShowing === id || tipQueue.includes(id) || tourStep >= 0) return;
    tipQueue.push(id);
    if (!tipShowing) setTimeout(nextCoachTip, 600);
}

// Feature tips on Today and Progress: only once a workout is logged, one per visit, never during the tour
function todayTip(id) {
    if (todayTipShown || tipSeen(id) || !allData._tourDone || !allWorkoutDates().length) return;
    todayTipShown = true;
    queueTip(id);
}

function nextCoachTip() {
    if (tipShowing) return;
    const id = tipQueue.shift();
    if (!id) return;
    if (!allData._tips) allData._tips = {};
    allData._tips[id] = todayStr();
    scheduleSave();
    tipShowing = id;
    const el = document.getElementById('coachTip');
    el.querySelector('p').textContent = COACH_TIPS[id];
    el.classList.add('show');
}

function dismissCoachTip() {
    haptic();
    hideCoachTip(true);
}

function hideCoachTip(keepQueue = false) {
    const el = document.getElementById('coachTip');
    if (el) el.classList.remove('show');
    tipShowing = null;
    if (keepQueue) setTimeout(nextCoachTip, 350);
    else tipQueue.length = 0;
}

function resetTips() {
    haptic();
    allData._tips = {};
    todayTipShown = false;
    scheduleSave();
    showToast('Tips will show again as you go');
}

// ── Weekly recap: last Monday–Sunday as a short story, shown once each week ──
function weekXp(monday) {
    const sunday = addDays(monday, 6);
    const inWeek = d => d >= monday && d <= sunday;
    const sessions = Object.values(metaFor('_sessions')).flat().filter(s => s && inWeek(s.date));
    let xp = 0;
    sessions.forEach(s => {
        if (s.type === 'workout') xp += 100 + SET_XP * (s.sets || 0);
        if (s.type === 'cardio') xp += (s.minutes || 0) * (s.zone >= 4 ? 2 : s.zone === 1 ? 0.5 : 1);
    });
    for (let i = 0; i < 7; i++) {
        const d = addDays(monday, i);
        xp += Math.max(0, healthCardio(d) - loggedCardio(d));
        xp += Math.min(150, Math.floor(stepsOn(d) / 100));
        const done = habitsDone(d);
        xp += done * 10 + (done >= dailyHabits().length ? 30 : 0);
    }
    xp += weekRecords(monday).length * 50;
    xp += Object.keys((metaFor('_quests')[monday] || {}).done || {}).length * QUEST_XP;
    xp += (allData._badgeLog || []).filter(b => inWeek(b.date)).reduce((sum, b) => sum + BADGE_TIERS[b.tier - 1].xp, 0);
    const specials = allData._specials || {};
    xp += specialBadges().filter(sp => specials[sp.id] && inWeek(specials[sp.id])).reduce((sum, sp) => sum + (sp.secret ? SECRET_XP : SPECIAL_XP), 0);
    xp += (Array.isArray(allData._bodyweight) ? allData._bodyweight : []).filter(b => b && inWeek(b.date)).length * 10;
    // Same sources as playerXp, except strength tiers (a tier has no date; it shows in the level, not the week)
    return Math.round(xp);
}

// Personal records set in a week, counted like the level counts them (v3.9): every program, every cycle,
// one running best per lift
function weekRecords(monday) {
    const sunday = addDays(monday, 6);
    const records = [];
    Object.keys(PROGRAMS).forEach(pid => {
        const logs = [...((metaFor('_archive')[pid] || []).map(c => c && c.data).filter(Boolean)), ...(allData[pid] ? [allData[pid]] : [])];
        PROGRAMS[pid].exercises.forEach(ex => {
            let best = null;
            logs.forEach(log => getLoggedWeeks(ex.id, log).forEach(l => {
                const date = (log[ex.id][l.week] || {}).date;
                if (best !== null && l.value > best && !ex.assist && date && date >= monday && date <= sunday) records.push(ex.name);
                best = best === null ? l.value : Math.max(best, l.value);
            }));
        });
    });
    return records;
}

const RECAP_FOCUS = {
    lift: 'Lifting held your score back. Book your sessions in the calendar like meetings.',
    cardio: 'Cardio is the gap. Two 30-minute Zone 2 sessions close most of it.',
    steps: 'Steps are the gap. A 20-minute walk after a meal adds about 2,000 a day.',
    habits: 'Habits are the gap. Pick one to tick every day this week.',
};

function recapData(monday) {
    const sunday = addDays(monday, 6);
    const { score, parts } = consistencyScore(sunday);
    const before = consistencyScore(addDays(monday, -1)).score;
    const delta = score - before;
    const workouts = allWorkoutDates().filter(d => d >= monday && d <= sunday).length;
    const target = weeklyLiftTarget(PROGRAMS[currentProgram]);
    const cardio = cardioMinutes(d => d >= monday && d <= sunday);
    const stepAvg = Math.round(Array.from({ length: 7 }, (_, i) => stepsOn(addDays(monday, i))).reduce((a, b) => a + b, 0) / 7);
    const records = weekRecords(monday);
    const badges = (allData._badgeLog || []).filter(b => b.date >= monday && b.date <= sunday)
        .map(b => `${BADGE_TIERS[b.tier - 1].name} ${(badgeTracks().find(t => t.id === b.track) || {}).name || ''}`)
        .concat(specialBadges().filter(sp => (allData._specials || {})[sp.id] >= monday && (allData._specials || {})[sp.id] <= sunday).map(sp => sp.name));
    const weakest = parts.reduce((a, b) => (b.ratio < a.ratio ? b : a));
    // The balance line only when the week's training itself was mostly there; otherwise "train more" matters more
    const lift = parts.find(p => p.key === 'lift');
    const shortfall = (!lift || lift.ratio >= 0.67) && parts.every(p => p.ratio >= 0.5) ? chronicShortfall(addDays(monday, 7)) : null;
    const focus = shortfall ? `${balanceText('short', shortfall)} · ${tr(PROGRAMS[currentProgram].days[shortfall.day])}`
        : weakest.ratio >= 0.9 ? 'Every part of your week was strong. Repeat it.' : RECAP_FOCUS[weakest.key];
    const range = `${parseDate(monday).toLocaleDateString(LOCALE, { month: 'short', day: 'numeric' })} – ${parseDate(sunday).toLocaleDateString(LOCALE, { month: 'short', day: 'numeric' })}`;
    return { score, delta, workouts, target, cardio, stepAvg, records, badges, focus, range, xp: weekXp(monday) };
}

function recapHtml(monday) {
    const { score, delta, workouts, target, cardio, stepAvg, records, badges, focus, range, xp } = recapData(monday);
    const tile = (label, value, sub) => `<div class="rc-tile"><span>${label}</span><strong>${value}</strong>${sub ? `<small>${sub}</small>` : ''}</div>`;
    return `
        <div class="recap-kicker">Your week · ${escapeHtml(range)}</div>
        <div class="recap-score"><strong>${score}</strong><span class="recap-delta ${delta >= 0 ? 'up' : 'down'}">${delta >= 0 ? '+' : '−'}${Math.abs(delta)} vs week before</span></div>
        <div class="recap-grid">
            ${tile('Workouts', `${workouts}<small>/${target}</small>`)}
            ${tile('Cardio', cardio, 'minutes')}
            ${tile('Steps', compactNum(stepAvg), 'a day')}
            ${tile('Records', records.length)}
            ${tile('XP', `+${xp.toLocaleString(LOCALE)}`)}
            ${tile('Badges', badges.length)}
        </div>
        ${records.length || badges.length ? `<div class="recap-list">
            ${records.map(r => `<div><span class="rl-dot gold"></span>New record: ${escapeHtml(r)}</div>`).join('')}
            ${badges.map(b => `<div><span class="rl-dot"></span>${escapeHtml(b)}</div>`).join('')}
        </div>` : ''}
        <div class="recap-focus"><span>This week's focus</span><p>${escapeHtml(focus)}</p></div>
    `;
}

let recapMonday = null;

function openRecap(monday = addDays(mondayOf(todayStr()), -7)) {
    recapMonday = monday;
    document.getElementById('recapBody').innerHTML = recapHtml(monday);
    document.getElementById('recapModal').classList.add('active');
}

function closeRecap() {
    document.getElementById('recapModal').classList.remove('active');
    setTimeout(nextMoment, 450);
}

// Once a week, the first time Today opens: last week's recap (if anything happened that week)
function maybeShowRecap() {
    if (!allData._tourDone) return;
    const lastMonday = addDays(mondayOf(todayStr()), -7);
    if (allData._recapSeen === lastMonday) return;
    const lastSunday = addDays(lastMonday, 6);
    const active = Object.values(metaFor('_sessions')).flat().some(s => s && s.date >= lastMonday && s.date <= lastSunday);
    if (!active) return;
    allData._recapSeen = lastMonday;
    scheduleSave();
    queueMoment(() => openRecap(lastMonday), true);
}

// ── Reminders: workout days, streaks at risk, steps (sent by the rest-push function) ──
const NUDGE_TYPES = [
    { id: 'workout', label: 'Workout days', note: 'A morning reminder on lifting days' },
    { id: 'streak', label: 'Streak at risk', note: 'Saturday morning, if the week has no workout yet' },
    { id: 'steps', label: 'Steps', note: 'Early evening, only if you\'re short of your goal' },
    { id: 'move', label: 'Wander breaks', note: 'A 10-minute walk after each stretch of sitting, on weekdays in your work hours' },
];

function nudgePrefs() {
    return { workout: true, streak: true, steps: true, move: false, ...((userProfile && userProfile.nudges) || {}) };
}

// ── "Remind you on your training days?" (v4.2): one tap after the first workout ──
// On the post-workout summary until answered (and at the bottom of Today, where the phone can be asked). It turns on
// this phone's alerts and the training-day reminders only; steps, streaks and wander breaks stay a choice in Settings.
// profile.remindAsked = 'yes' once accepted: a phone where alerts are off (a new one, or after logging out, which
// releases them) is asked too. "Not now", or turning alerts off in Settings, counts for that phone only.
const remindNoKey = () => `odyr_remind_no_${currentUser.id}`;
function rememberRemindNo(no) {
    try {
        if (no) localStorage.setItem(remindNoKey(), '1');
        else localStorage.removeItem(remindNoKey());
    } catch (e) { /* private mode */ }
}

function remindState() {
    if (!currentUser || !userProfile || !PROGRAMS[currentProgram] || !allWorkoutDates().length) return null;
    try { if (localStorage.getItem(remindNoKey())) return null; } catch (e) { /* private mode */ }
    if (restAlertsOn()) return null;
    if (pushSupported()) return Notification.permission === 'denied' ? null : 'ask';
    // iPhone in Safari: alerts need the Home Screen app, which keeps its own login (a guest without email would start over)
    if (isIOS() && !isStandalone()) return isGuest() ? 'save' : 'install';
    return null;
}

// "Mon · Wed · Fri" from the program's week ('' for programs without one)
function trainingDaysText(prog = PROGRAMS[currentProgram]) {
    const week = weekPlanOf(prog) || {};
    const monday = mondayOf(todayStr());
    return [0, 1, 2, 3, 4, 5, 6].map(i => addDays(monday, i)).filter(d => typeof week[parseDate(d).getDay()] === 'number')
        .map(d => parseDate(d).toLocaleDateString(LOCALE, { weekday: 'short' })).join(' · ');
}

function remindCardHtml(state) {
    const days = trainingDaysText();
    const card = (title, text, buttons) => `
        <div class="install-card remind-card">
            <svg class="install-mark" aria-hidden="true"><use href="#odyrMark"/></svg>
            <div class="install-text">
                <strong>${title}</strong>
                <span>${text}</span>
                ${buttons ? `<div class="remind-actions">${buttons}</div>` : ''}
            </div>
        </div>`;
    const no = '<button class="btn" onclick="declineReminders()">Not now</button>';
    if (state === 'on') return card('Reminders are on', 'Change them any time in Settings.', '');
    if (state === 'denied') return card('Notifications are blocked', 'Allow them for Odyr in your phone’s settings, then turn on Rest Alerts in Settings.', '');
    if (state === 'save') return card('Want reminders on your training days?', 'They need Odyr on your Home Screen, which keeps its own login. Save your progress with an email first, so nothing is lost.',
        `<button class="btn btn-primary" onclick="openGuestSave()">Save it</button>${no}`);
    if (state === 'install') return card('Want reminders on your training days?', 'They need Odyr on your Home Screen: tap Share, then Add to Home Screen. Open it there, log in once, and we’ll ask again.', no);
    return card(days ? 'Remind you on your training days?' : 'Remind you when a session is due?',
        days ? `${days}, at 8 in the morning. Plus a ping when your rest is over.` : 'One morning message after two days off. Plus a ping when your rest is over.',
        `<button class="btn btn-primary" onclick="acceptReminders(this)">Remind me</button>${no}`);
}

function renderRemindCards(forced = null) {
    const state = forced || remindState();
    document.querySelectorAll('[data-remind-card]').forEach(el => {
        // Today has its own install and guest cards: only the question itself goes there
        // (one card at a time down there)
        const alone = !['installCard', 'guestCard'].some(id => document.getElementById(id).innerHTML);
        const here = state && (el.dataset.remindCard === 'summary' || forced || (state === 'ask' && alone));
        el.innerHTML = here ? remindCardHtml(state) : '';
    });
}

async function acceptReminders(btn) {
    haptic();
    if (btn) btn.disabled = true;
    const { state } = await subscribeToPush();
    if (state === 'on') {
        // Only what was asked for. Choices made earlier in Settings are kept, and so are the defaults of an account
        // that already gets reminders on another phone (it has some planned)
        const kept = userProfile.nudges || await hasPlannedReminders();
        userProfile = { ...userProfile, remindAsked: 'yes', nudges: { ...(kept ? nudgePrefs() : { streak: false, steps: false, move: false }), workout: true } };
        scheduleSave();
        lastNudgePlan = '';
        scheduleNudges();
        renderNudgeSettings();
        renderPushStatus();
        renderRemindCards('on');
        return;
    }
    if (state === 'denied') { renderRemindCards('denied'); return; }
    if (btn) btn.disabled = false;
    if (state === 'error') showToast('Could not turn on reminders. Try again from Settings.');
}

async function hasPlannedReminders() {
    try {
        const { data } = await sb.from('scheduled_pushes').select('kind').eq('user_id', currentUser.id).limit(1);
        return !!(data && data.length);
    } catch (e) {
        return false;
    }
}

function declineReminders() {
    haptic();
    rememberRemindNo(true);
    renderRemindCards();
}

// Wander breaks (id "move"): a 10-minute walk after every `every` minutes of sitting, weekdays between start and end
const MOVE_BREAK_MIN = 10;
const MOVE_EVERY = [45, 60, 90];
// The first and last break of the day have their own line; the ones between take turns
const MOVE_FIRST = 'First stretch done. Rise and wander for ten.';
const MOVE_LAST = 'Last stretch of the day. One more wander.';
const MOVE_LINES = [
    'The road is waiting. Ten minutes on your feet.',
    'Odyr never sat still for long. Walk for ten.',
    'Step outside if you can. Ten minutes of air.',
    'Rise and wander. The desk will keep.',
    'Every step counts on the road. Ten minutes.',
    'Shoulders down, eyes up. Walk for ten.',
];

function moveLine(n, count) {
    if (n === 0) return MOVE_FIRST;
    if (n === count - 1) return MOVE_LAST;
    return MOVE_LINES[(n - 1) % MOVE_LINES.length];
}

// Goals where moving more through the day matters most: Odyr suggests move breaks (never turns them on)
const MOVE_GOALS = ['fatloss', 'recomp', 'general'];

function moveBreaksSuggested() {
    return MOVE_GOALS.includes(userGoal()) && !nudgePrefs().move;
}

function suggestMoveBreaks() {
    if (moveBreaksSuggested()) todayTip('move');
}

function moveBreakPrefs() {
    const m = (userProfile && userProfile.moveBreaks) || {};
    return {
        every: MOVE_EVERY.includes(Number(m.every)) ? Number(m.every) : 45,
        start: Number.isInteger(m.start) ? m.start : 9,
        end: Number.isInteger(m.end) ? m.end : 17,
    };
}

function setMoveBreaks(key, value) {
    haptic();
    userProfile = { ...userProfile, moveBreaks: { ...moveBreakPrefs(), [key]: Number(value) } };
    scheduleSave();
    lastNudgePlan = '';
    renderNudgeSettings();
    scheduleNudges();
}

// Minutes after midnight of each break on one day (a break is only planned if it ends by the end of the work day)
function moveBreakTimes(prefs = moveBreakPrefs()) {
    const times = [];
    const end = prefs.end * 60;
    for (let t = prefs.start * 60 + prefs.every; t + MOVE_BREAK_MIN <= end; t += prefs.every + MOVE_BREAK_MIN) times.push(t);
    return times;
}

function moveBreakSettingsHtml(enabled) {
    const p = moveBreakPrefs();
    const hour = h => `${String(h).padStart(2, '0')}:00`;
    const hours = (from, to, chosen) => Array.from({ length: to - from + 1 }, (_, i) => from + i)
        .map(h => `<option value="${h}" ${h === chosen ? 'selected' : ''}>${hour(h)}</option>`).join('');
    const count = moveBreakTimes(p).length;
    return `
        <div class="move-break-opts">
            <label><small>Sitting time</small>
                <select class="form-input" ${enabled ? '' : 'disabled'} onchange="setMoveBreaks('every', this.value)">
                    ${MOVE_EVERY.map(m => `<option value="${m}" ${m === p.every ? 'selected' : ''}>${m} min</option>`).join('')}
                </select>
            </label>
            <label><small>From</small>
                <select class="form-input" ${enabled ? '' : 'disabled'} onchange="setMoveBreaks('start', this.value)">${hours(5, 13, p.start)}</select>
            </label>
            <label><small>Until</small>
                <select class="form-input" ${enabled ? '' : 'disabled'} onchange="setMoveBreaks('end', this.value)">${hours(12, 22, p.end)}</select>
            </label>
        </div>
        <p class="settings-note">${tr(count === 1 ? '1 break a day, Monday to Friday' : `${count} breaks a day, Monday to Friday`)}</p>`;
}

function renderNudgeSettings() {
    const el = document.getElementById('nudgeSettings');
    if (!el) return;
    const prefs = nudgePrefs();
    el.innerHTML = `
        <p class="settings-note">${restAlertsOn() ? 'Gentle reminders on your lock screen. Turn off any you don\'t want.' : 'Turn on Rest Alerts above first; reminders use the same notifications.'}</p>
        ${NUDGE_TYPES.map(t => `
            <label class="toggle-row">
                <span><strong>${t.label}</strong><small>${t.note}</small>${t.id === 'move' && moveBreaksSuggested() ? `<small class="suggested">${tr('Suggested for your goal')}</small>` : ''}</span>
                <input type="checkbox" class="toggle" ${prefs[t.id] ? 'checked' : ''} ${restAlertsOn() ? '' : 'disabled'} onchange="setNudge('${t.id}', this.checked)">
            </label>${t.id === 'move' && prefs.move ? moveBreakSettingsHtml(restAlertsOn()) : ''}`).join('')}
    `;
}

function setNudge(id, on) {
    haptic();
    userProfile = { ...userProfile, nudges: { ...nudgePrefs(), [id]: on } };
    scheduleSave();
    lastNudgePlan = '';
    if (id === 'move') renderNudgeSettings();
    scheduleNudges();
}

function localTime(date, hour, minute) {
    const d = parseDate(date);
    d.setHours(hour, minute, 0, 0);
    return d;
}

// " One more workout earns Gold Iron Regular." when the next session reaches a tier
function workoutBadgeTease() {
    const track = badgeTracks().find(t => t.id === 'workouts');
    const p = badgeProgress(track, playerStats());
    return p.next !== null && p.remaining === 1 ? ` One more workout earns ${BADGE_TIERS[p.tier].name} ${track.name}.` : '';
}

// The next 7 days of reminders, replanned whenever Today renders (only rows that changed are rewritten)
let lastNudgePlan = '';
let nudgeTimer = null;

function scheduleNudges() {
    clearTimeout(nudgeTimer);
    nudgeTimer = setTimeout(planNudges, 2000);
}

async function planNudges() {
    if (!currentUser || !sb || offlineMode || !restAlertsOn()) return;
    const prefs = nudgePrefs();
    const prog = PROGRAMS[currentProgram];
    const now = new Date();
    const today = todayStr();
    const rows = [];
    const add = (kind, at, title, body = '', day = null) => {
        if (at > now) rows.push({ user_id: currentUser.id, kind, fire_at: at.toISOString(), title: tr(title), body: tr(body), day });
    };

    if (prefs.workout) {
        // Programs with their own weekdays; for the others the suggested week on Today, but only for people who said yes
        // to "Remind you on your training days?" (v4.2), which names those days. Anyone else keeps the single nudge.
        const week = prog.weekPlan || (userProfile.remindAsked === 'yes' ? weekPlanOf(prog) : null);
        if (week) {
            const doneThisWeek = new Set(workoutSessions().filter(s => s.date >= mondayOf(today)).map(s => s.date)).size;
            const weekDone = doneThisWeek >= weeklyLiftTarget(prog);
            for (let i = 0; i < 7; i++) {
                const date = addDays(today, i);
                const planned = week[parseDate(date).getDay()];
                if (typeof planned !== 'number' || allWorkoutDates().includes(date)) continue;
                if (weekDone && mondayOf(date) === mondayOf(today)) continue;   // this week's workouts are done
                // Finishing a workout plans again, so until then every reminder names what Today will show
                const day = getNextDay();
                const count = prog.exercises.filter(ex => ex.day === day).length;
                add('workout', localTime(date, 8, 0), `${prog.days[day]} today`, `${count === 1 ? '1 exercise is' : `${count} exercises are`} ready for you.${workoutBadgeTease()}`);
            }
        } else {
            // Rolling programs: a nudge after two days off
            const last = workoutSessions().slice(-1)[0];
            let date = last ? addDays(last.date, 3) : addDays(today, 1);
            const lapsed = localTime(date, 8, 0) <= now;
            if (lapsed) date = addDays(today, localTime(today, 8, 0) > now ? 0 : 1);   // never planned in the past
            add('workout', localTime(date, 8, 0), `${prog.days[getNextDay()]} is up next`, lapsed ? 'Ready when you are.' : 'Two rest days done. Ready when you are.');
        }
    }
    if (prefs.streak) {
        const stats = getStreakStats();
        const saturday = addDays(mondayOf(today), 5);
        if (stats.streak >= 2 && stats.thisWeek === 0) {
            add('streak', localTime(saturday, 10, 0), `Your ${stats.streak}-week streak ends Sunday`, 'One workout this weekend keeps it going.');
        }
    }
    if (prefs.steps) {
        for (let i = 0; i < 7; i++) {
            const date = addDays(today, i);
            add('steps', localTime(date, 18, 30), 'Steps', '', date);
        }
    }
    if (prefs.move) {
        // Weekdays only; today, no break within 2 hours after a workout ends
        const todays = Object.values(allData._sessions || {}).flat()
            .filter(s => s && s.date === today && s.type === 'workout' && Number.isFinite(s.startHour));
        const busyUntil = Math.max(-1, ...todays.map(s => s.startHour * 60 + (s.minutes || 60) + 120));
        const busyFrom = Math.min(24 * 60, ...todays.map(s => s.startHour * 60));
        for (let i = 0; i < 7; i++) {
            const date = addDays(today, i);
            const weekday = parseDate(date).getDay();
            if (weekday === 0 || weekday === 6) continue;
            const times = moveBreakTimes();
            times.forEach((t, n) => {
                if (date === today && t >= busyFrom && t <= busyUntil) return;
                add('move', localTime(date, Math.floor(t / 60), t % 60), 'Time to wander', moveLine(n, times.length));
            });
        }
    }

    const plan = JSON.stringify(rows.map(r => [r.kind, r.fire_at, r.title]));
    if (plan === lastNudgePlan) return;
    try {
        const { error: delError } = await sb.from('scheduled_pushes').delete().eq('user_id', currentUser.id).gt('fire_at', now.toISOString());
        if (delError) throw delError;
        if (rows.length) {
            const { error } = await sb.from('scheduled_pushes').insert(rows);
            if (error) throw error;
        }
        lastNudgePlan = plan;
    } catch (error) {
        console.warn('Reminders not scheduled:', error.message || error);
    }
}
