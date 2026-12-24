// ════════════════════════════════════════════
//  CALM WORKOUT (v4.6): one set at a time
// ════════════════════════════════════════════
// The workout screen shows one set: the exercise, its weight and reps as two big numbers, and one gold Done.
// Resting fills the screen with the Odyr ring and asks how the set felt. Everything else (the other exercises, Form,
// Swap, plates, adding or skipping sets) is one tap away under "N of M" and "…". "Show every set" brings back the
// full list (js/workout.js), remembered per phone. Never more taps per set than the list: a prefilled set is one Done.

const WO_VIEW_KEY = 'odyr_wo_view';
let focusEdit = null;   // 'kg' | 'reps' while the − / + steppers show for that number

function woView() {
    try { return localStorage.getItem(WO_VIEW_KEY) === 'list' ? 'list' : 'focus'; } catch (e) { return 'focus'; }
}

function focusMode() {
    return woView() === 'focus';
}

function setWoView(view) {
    try { localStorage.setItem(WO_VIEW_KEY, view); } catch (e) { /* private mode */ }
    closeFocusSheet();
    focusEdit = null;
    if (activeWorkout) renderWorkout();
    window.scrollTo(0, 0);
}

// The set in front: one picked from the dots, else the first unticked set of the exercise in front (the one last
// worked on while it has sets left, then the next unfinished exercise in order). Null once every set is done.
function focusTarget() {
    const w = activeWorkout;
    if (!w) return null;
    const slots = Object.keys(w.rows);
    const f = w.focus || {};
    const open = s => (w.rows[s] || []).some(r => !r.done);
    const picked = f.slot && w.rows[f.slot] && f.pick !== null && f.pick !== undefined && w.rows[f.slot][f.pick];
    let slot = f.slot && w.rows[f.slot] && (picked || open(f.slot)) ? f.slot : null;
    if (!slot) {
        const from = f.slot && slots.includes(f.slot) ? slots.indexOf(f.slot) : -1;
        slot = slots.slice(from + 1).concat(slots.slice(0, from + 1)).find(open) || null;
    }
    if (!slot) return null;
    const rows = w.rows[slot];
    const i = picked && f.slot === slot ? f.pick : rows.findIndex(r => !r.done);
    return { slot, i, picked: !!(picked && f.slot === slot) };
}

function focusStep(ex, field) {
    if (field === 'reps') return ex.repLabel === 's' ? 5 : 1;
    return (usesLb() ? LB_INCREMENT[ex.unit] : KG_INCREMENT[ex.unit]) || (usesLb() ? 5 : 2.5);
}

function focusRepLabel(ex) {
    return ex.repLabel === 's' ? 'sec' : ex.repLabel || 'reps';
}

// One line under the numbers: the coach's step for this lift, else what was done last time
function focusHint(ex) {
    const progression = getProgression(ex);
    if (progression && progression.text) return escapeHtml(progression.text);
    const last = getLastSetsEntry(ex.id);
    const sets = last ? entrySets(last.entry) || [] : [];
    if (!sets.length) return '';
    if (isRepsBased(ex)) {
        const reps = Math.max(...sets.map(s => parseInt(s.reps) || 0));
        return reps > 0 ? escapeHtml(tr(`Last time ${reps} ${repWord(ex)}`)) : '';
    }
    const top = sets.reduce((a, s) => (parseFloat(s.kg) || 0) > (parseFloat(a.kg) || 0) ? s : a, sets[0]);
    const kg = parseFloat(top.kg);
    if (!(kg > 0)) return '';
    return escapeHtml(tr(`Last time ${formatNum(kgToDisplay(kg))} ${setWeightUnit(ex)} × ${parseInt(top.reps) || 0}`));
}

function focusNavHtml(t) {
    const slots = Object.keys(activeWorkout.rows);
    const pos = t ? slots.indexOf(t.slot) + 1 : slots.length;
    return `
        <div class="fs-nav">
            <button class="fs-count" onclick="openFocusList()">${escapeHtml(tr(`Exercise ${pos} of ${slots.length}`))}<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button>
            ${rest.interval && t && t.picked ? '<span class="fs-navrest" id="fsNavRest" role="timer"></span>' : ''}
            <button class="fs-more" onclick="openFocusMore()" aria-label="More options"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" aria-hidden="true"><path d="M5 12h.01M12 12h.01M19 12h.01"/></svg></button>
        </div>`;
}

// Before the first tick: the day's special note (break, deload, check-in) and the warm-up, both quiet
function focusIntroHtml() {
    const w = activeWorkout;
    if (Object.values(w.rows).some(rows => rows.some(r => r.done))) return '';
    let note = '';
    if (w.layoffDays) note = `Welcome back after ${w.layoffDays} days off. Weights are 10% lighter today.`;
    else if (w.deload) note = 'Deload week: lighter weights and fewer sets on purpose.';
    else if (w.readiness && w.readiness.level === 'low') note = 'Easier day: about 10% lighter and one set fewer.';
    else if (w.readiness && w.readiness.level === 'high') note = 'You’re ready. Chase an extra rep on your last sets.';
    return (note ? `<p class="fs-note">${escapeHtml(note)}</p>` : '') + workoutWarmupHtml();
}

function focusSetHtml(t) {
    const w = activeWorkout;
    const ex = workoutExercise(t.slot);
    const rows = w.rows[t.slot];
    const row = rows[t.i];
    const move = guideMove(ex.name);
    const demo = move ? guideDemoSvg(move) : '';
    const kgShown = row.kg !== '' && row.kg !== undefined ? row.kg : (isRepsBased(ex) ? '0' : '—');
    const repsShown = row.reps || row.target || '—';
    const num = (field, value, label) => `
        <button class="fs-num${focusEdit === field ? ' on' : ''}" data-field="${field}" aria-label="${escapeHtml(tr(field === 'kg' ? 'Weight. Tap to change, or drag up and down' : 'Reps. Tap to change, or drag up and down'))}">
            <b>${escapeHtml(String(value))}</b><span>${escapeHtml(label)}</span></button>`;
    return `
        ${focusIntroHtml()}
        <div class="fs-stage" id="fsStage">
            ${demo ? `<button class="fs-demo" onclick="openGuide('${t.slot}', true)" aria-label="${escapeHtml(tr('How to do it'))}">${demo}</button>` : ''}
            <h2 class="fs-name">${escapeHtml(exerciseDisplayName(ex, w.week))}</h2>
            <div class="fs-sub">${escapeHtml(tr(`Set ${t.i + 1} of ${rows.length}`))}${ex.swappedFrom ? ` · ${escapeHtml(tr(`in for ${ex.swappedFrom}`))}` : ''}</div>
            <div class="fs-nums">${num('kg', kgShown, setWeightUnit(ex))}<span class="fs-times">×</span>${num('reps', repsShown, focusRepLabel(ex))}</div>
            <div class="fs-step" id="fsStep">${focusStepHtml(ex)}</div>
            ${row.done ? focusFeelHtml(t.slot, t.i) : ''}
            <div class="fs-dots">${rows.map((r, j) => `<button class="fs-dot${r.done ? ' done' : ''}${j === t.i ? ' now' : ''}" onclick="focusPick('${t.slot}', ${j})" aria-label="${escapeHtml(tr(r.done ? `Set ${j + 1}, done` : `Set ${j + 1}`))}"><i></i></button>`).join('')}</div>
        </div>
        <button class="fs-go" id="fsGo" onclick="focusDone()">${row.done ? 'Save change' : 'Done'}</button>`;
}

function focusStepHtml(ex) {
    if (focusEdit) {
        return `<button class="fs-stepbtn" data-d="-1" aria-label="Less">−</button><button class="fs-stepbtn" data-d="1" aria-label="More">+</button>`;
    }
    return `<span class="fs-hint">${focusHint(ex)}</span>`;
}

// Resting: the ring fills as the rest passes; how the last set felt, one tap; what comes next
function focusRestHtml(t) {
    const w = activeWorkout;
    const last = w.lastSet && w.rows[w.lastSet.slot] && w.rows[w.lastSet.slot][w.lastSet.i];
    const tale = (document.getElementById('restTaleText') || {}).textContent || '';
    let next = '';
    if (t) {
        const ex = workoutExercise(t.slot);
        const row = w.rows[t.slot][t.i];
        const reps = row.reps || row.target;
        const weight = row.kg !== '' && !isRepsBased(ex) ? `${row.kg} ${setWeightUnit(ex)}${reps ? ` × ${reps}` : ''}` : (reps ? `${reps} ${focusRepLabel(ex)}` : '');
        next = `<div class="fs-next"><span>Up next</span> ${escapeHtml(exerciseDisplayName(ex, w.week))}${weight ? ` · ${escapeHtml(weight)}` : ''}</div>`;
    }
    return `
        <div class="fs-stage fs-rest" id="fsStage">
            <div class="fs-ring">
                <svg viewBox="0 0 100 100" aria-hidden="true"><path class="fr-track" d="M68.6 21.6 A34 34 0 1 0 78.6 32.8"/><path class="fr-fill" id="fsRestArc" d="M68.6 21.6 A34 34 0 1 0 78.6 32.8" pathLength="100"/></svg>
                <b id="fsRestTime" role="timer"></b>
            </div>
            ${focusNewsHtml()}
            ${last ? focusFeelHtml(w.lastSet.slot, w.lastSet.i) : ''}
            ${tale ? `<p class="fs-tale">${escapeHtml(tale)}</p>` : ''}
            ${next}
        </div>
        <div class="fs-rest-actions"><button class="fs-quiet" onclick="adjustRest(15)">+15 s</button><button class="fs-skip" onclick="stopRest()">Skip rest</button></div>`;
}

// The set's news (a record, else a beaten ghost), in one gold line on the rest screen: the tap's only reaction besides the rest itself
function focusNewsHtml() {
    const n = activeWorkout.setNews, last = activeWorkout.lastSet;
    if (!n || !last || n.slot !== last.slot || n.i !== last.i) return '';
    return `<p class="fs-news is-${n.kind}" data-no-i18n>${escapeHtml(n.text)}</p>`;
}

// "How did it feel?" for one done set: on the rest screen, on a done set picked from the dots, and for the last set
// of the workout on the end screen (it has no rest), so no set is left without an effort the coach can use
function focusFeelHtml(slot, i) {
    const row = activeWorkout.rows[slot] && activeWorkout.rows[slot][i];
    if (!row || !row.done) return '';
    return `<div class="fs-feel"><div class="fs-sub">How did it feel?</div><div class="fs-chips">${EFFORTS.map(e =>
        `<button class="${row.rir !== undefined && Number(row.rir) === e.rir ? 'on' : ''}" onclick="rateSet('${slot}', ${i}, ${e.rir})">${e.label}</button>`).join('')}</div></div>`;
}

function focusEndHtml() {
    const done = Object.values(activeWorkout.rows).flat().filter(r => r.done).length;
    const last = activeWorkout.lastSet;
    return `
        <div class="fs-stage fs-end" id="fsStage">
            <svg class="fs-mark" aria-hidden="true"><use href="#odyrMark"/></svg>
            <h2 class="fs-name">Every set done</h2>
            <p class="fs-voice">${escapeHtml(tr(done === 1 ? '1 set' : `${done} sets`))}</p>
            ${last ? focusFeelHtml(last.slot, last.i) : ''}
        </div>
        <button class="fs-go" onclick="finishWorkout()">Finish workout</button>`;
}

function renderFocus() {
    stopFocusRepeat();
    const body = document.getElementById('workoutBody');
    if (!body || !activeWorkout) return;
    const t = focusTarget();
    const resting = !!rest.interval && !(t && t.picked) && !!activeWorkout.lastSet;
    body.innerHTML = `<div class="fs">${focusNavHtml(t)}${!t ? focusEndHtml() : resting ? focusRestHtml(t) : focusSetHtml(t)}</div>`;
    bindFocusDial();
    updateWorkoutFocus();
    if (resting) tickRest();
}

// ── The two numbers: tap shows − / + (hold to repeat), drag up or down changes them directly ──
function focusRow() {
    const t = focusTarget();
    return t ? { t, ex: workoutExercise(t.slot), row: activeWorkout.rows[t.slot][t.i] } : null;
}

function focusValue(ex, row, field) {
    return field === 'kg' ? (parseFloat(row.kg) || 0) : (parseInt(row.reps || row.target) || 0);
}

function setFocusValue(field, value) {
    const cur = focusRow();
    if (!cur) return;
    const { t, ex } = cur;
    const v = field === 'kg' ? formatNum(Math.max(0, value)) : String(Math.max(1, Math.round(value)));
    updateSet(t.slot, t.i, field, v);
    const b = document.querySelector(`.fs-num[data-field="${field}"] b`);
    if (b) b.textContent = v;
    if (field === 'kg') updatePlates(t.slot);
    return ex;
}

function bumpFocus(d) {
    const cur = focusRow();
    if (!cur || !focusEdit) return;
    setFocusValue(focusEdit, focusValue(cur.ex, cur.row, focusEdit) + d * focusStep(cur.ex, focusEdit));
    haptic();
}

function toggleFocusEdit(field) {
    focusEdit = focusEdit === field ? null : field;
    const cur = focusRow();
    document.querySelectorAll('.fs-num').forEach(b => b.classList.toggle('on', b.dataset.field === focusEdit));
    const step = document.getElementById('fsStep');
    if (step && cur) step.innerHTML = focusStepHtml(cur.ex);
    bindFocusSteppers();
}

function bindFocusDial() {
    document.querySelectorAll('.fs-num').forEach(btn => {
        const field = btn.dataset.field;
        let y0 = null, base = 0, moved = false;
        btn.addEventListener('pointerdown', e => {
            const cur = focusRow();
            if (!cur) return;
            y0 = e.clientY;
            base = focusValue(cur.ex, cur.row, field);
            moved = false;
            try { btn.setPointerCapture(e.pointerId); } catch (err) { /* old browsers */ }
        });
        btn.addEventListener('pointermove', e => {
            if (y0 === null) return;
            const dy = y0 - e.clientY;
            if (!moved && Math.abs(dy) < 8) return;
            moved = true;
            const cur = focusRow();
            if (!cur) return;
            const steps = Math.round(dy / (field === 'kg' ? 18 : 24));
            const next = base + steps * focusStep(cur.ex, field);
            if (next !== focusValue(cur.ex, cur.row, field)) {
                setFocusValue(field, next);
                haptic();
            }
            btn.classList.add('on');
        });
        const up = e => {
            if (y0 === null) return;
            y0 = null;
            if (!moved && e.type === 'pointerup') toggleFocusEdit(field);
            else btn.classList.toggle('on', focusEdit === field);
        };
        btn.addEventListener('pointerup', up);
        btn.addEventListener('pointercancel', up);
        // Keyboard and VoiceOver: a click without a pointer press (detail 0) opens the steppers
        btn.addEventListener('click', e => { if (e.detail === 0) toggleFocusEdit(field); });
    });
    bindFocusSteppers();
}

// Hold-to-repeat on − / +: one timer for the whole view, stopped by any finger-up (even on a button a redraw replaced)
const focusRepeat = { hold: null, repeat: null };
function stopFocusRepeat() {
    clearTimeout(focusRepeat.hold);
    clearInterval(focusRepeat.repeat);
    focusRepeat.hold = focusRepeat.repeat = null;
}
['pointerup', 'pointercancel', 'blur'].forEach(ev => window.addEventListener(ev, stopFocusRepeat));

function bindFocusSteppers() {
    document.querySelectorAll('.fs-stepbtn').forEach(btn => {
        const d = Number(btn.dataset.d);
        btn.addEventListener('pointerdown', e => {
            e.preventDefault();
            stopFocusRepeat();
            bumpFocus(d);
            focusRepeat.hold = setTimeout(() => { focusRepeat.repeat = setInterval(() => bumpFocus(d), 90); }, 420);
        });
        ['pointerup', 'pointercancel', 'pointerleave'].forEach(ev => btn.addEventListener(ev, stopFocusRepeat));
        btn.addEventListener('click', e => { if (e.detail === 0) bumpFocus(d); });
    });
}

// ── Actions ──
function focusDone() {
    const t = focusTarget();
    if (!t) { finishWorkout(); return; }
    const row = activeWorkout.rows[t.slot][t.i];
    focusEdit = null;
    activeWorkout.focus = { slot: t.slot, pick: null };
    if (row.done) {
        // A finished set picked from the dots: its numbers already changed as they were edited
        persistActiveWorkout();
        renderFocus();
        return;
    }
    // No reps yet (AMRAP sets, nothing logged before): ask for them instead of saving a set that won't count
    if (!(parseInt(row.reps || row.target) > 0)) {
        if (focusEdit !== 'reps') { focusEdit = null; toggleFocusEdit('reps'); }
        const b = document.querySelector('.fs-num[data-field="reps"]');
        if (b) { b.classList.remove('nudge'); void b.offsetWidth; b.classList.add('nudge'); }
        return;
    }
    activeWorkout.lastSet = { slot: t.slot, i: t.i };
    toggleSetDone(t.slot, t.i);   // the last set of the workout starts no rest (toggleSetDone) and lands on Finish
}

function focusPick(slot, j) {
    const rows = activeWorkout.rows[slot];
    if (!rows || !rows[j]) return;
    focusEdit = null;
    const first = rows.findIndex(r => !r.done);
    activeWorkout.focus = { slot, pick: j === first ? null : j };
    persistActiveWorkout();
    renderFocus();
}

function focusJump(slot) {
    const rows = activeWorkout.rows[slot];
    if (!rows) return;
    focusEdit = null;
    activeWorkout.focus = { slot, pick: rows.some(r => !r.done) ? null : rows.length - 1 };
    persistActiveWorkout();
    closeFocusSheet();
    renderFocus();
}

function openFocusSheet(html) {
    document.getElementById('focusSheet').innerHTML = html;
    document.getElementById('focusModal').classList.add('active');
}

function closeFocusSheet() {
    const modal = document.getElementById('focusModal');
    if (modal) modal.classList.remove('active');
}

function openFocusList() {
    const t = focusTarget();
    const w = activeWorkout;
    openFocusSheet(`<h2>Exercises</h2><p>Any order you like.</p>` + Object.entries(w.rows).map(([slot, rows]) => {
        const done = rows.filter(r => r.done).length;
        const state = done === rows.length ? tr('Done') : tr(`${done} of ${rows.length}`);
        return `<button class="fs-item${t && t.slot === slot ? ' now' : ''}" onclick="focusJump('${slot}')"><span>${escapeHtml(exerciseDisplayName(workoutExercise(slot), w.week))}</span><em>${escapeHtml(state)}</em></button>`;
    }).join('') + `<button class="fs-item fs-item-quiet" onclick="setWoView('list')"><span>Show every set</span><em>›</em></button>`);
}

function openFocusMore() {
    const t = focusTarget();
    const w = activeWorkout;
    const slot = t ? t.slot : Object.keys(w.rows).pop();
    const ex = workoutExercise(slot);
    const rows = w.rows[slot];
    const canRemove = rows.length > 1 && !rows[rows.length - 1].done;
    const canSkip = rows.some(r => r.done) && rows.some(r => !r.done);
    const trimmable = Object.values(w.rows).some(r => r.filter(x => !x.done).length > (r.some(x => x.done) ? 0 : 1));
    const plates = platesHtml(slot);
    const item = (action, label) => `<button class="fs-item" onclick="focusAction('${action}', '${slot}')"><span>${escapeHtml(tr(label))}</span></button>`;
    openFocusSheet(`
        <h2>${escapeHtml(exerciseDisplayName(ex, w.week))}</h2>
        ${ex.note && !ex.alternates ? `<p class="fs-coach-note">${escapeHtml(ex.note)}</p>` : ''}
        ${plates ? `<div class="plates fs-plates" id="plates_${slot}">${plates}</div>` : ''}
        ${item('form', 'How to do it')}
        ${item('swap', 'Swap this exercise')}
        ${item('add', 'Add a set')}
        ${canRemove ? item('remove', 'Remove a set') : ''}
        ${canSkip ? item('skip', 'Skip the rest of this exercise') : ''}
        ${trimmable ? item('short', 'Short on time? One set of each') : ''}
        ${item('list', 'Show every set')}
        ${item('finish', 'Finish workout')}`);
}

function focusAction(action, slot) {
    closeFocusSheet();
    focusEdit = null;
    if (action === 'form') openGuide(slot, true);
    else if (action === 'swap') openSwap(slot);
    else if (action === 'add') { activeWorkout.focus = { slot, pick: null }; addSet(slot); }
    else if (action === 'remove') removeSet(slot);
    else if (action === 'skip') skipRestOfSets(slot);
    else if (action === 'short') shortOnTime();
    else if (action === 'list') setWoView('list');
    else if (action === 'finish') finishWorkout();
}
