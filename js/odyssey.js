// ════════════════════════════════════════════
//  ODYSSEY: the journey made visible. Everything you do moves your traveller along an endless road of
//  sagas (1,000 leagues each, a landmark every 100). Missed days never send you back; you travel slower.
// ════════════════════════════════════════════

const SAGA_LENGTH = 1000;
const LEAGUES = { workout: 20, cardioMinutes: 10, steps: 2000, stepsDayMax: 5, habit: 1 };

// Eleven stops per saga: the Hearth at 0 … Odyr's Gate at 1,000 (which is the next saga's Hearth)
const LANDMARKS = [
    ['The Hearth', 'Every saga begins by the fire you leave behind.'],
    ['Frostwood', 'Cold mornings. You went anyway.'],
    ['Iron Pass', 'The road narrows. Your grip does not.'],
    ['Mirror Fjord', 'Still water shows how far you have come.'],
    ['Ember Forge', 'Heat, pressure, repetition. This is how iron learns.'],
    ['Valkyrie’s Watch', 'Halfway. Someone is watching how you carry yourself.'],
    ['Stormreach', 'The weather turns. You keep the pace.'],
    ['Wolf Hollow', 'The pack runs together. You run your own pace.'],
    ['The Long Bridge', 'Nothing to do but cross it, one step at a time.'],
    ['Hall of Echoes', 'Every rep you ever did answers back.'],
    ['Odyr’s Gate', 'The gate opens. Another road waits beyond it.'],
];
const ROMAN_SAGA = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];

// Leagues travelled on the dates that match (all programs), by source
function leagueSources(match = () => true) {
    return {
        workouts: allWorkoutDates().filter(match).length * LEAGUES.workout,
        cardio: Math.floor(cardioMinutes(match) / LEAGUES.cardioMinutes),
        steps: Object.keys(stepData).filter(match).reduce((sum, d) => sum + Math.min(LEAGUES.stepsDayMax, Math.floor(stepsOn(d) / LEAGUES.steps)), 0),
        habits: Object.keys(metaFor('_habits')).filter(match).reduce((sum, d) => sum + habitsDone(d) * LEAGUES.habit, 0),
    };
}

function leaguesBetween(from, to) {
    const s = leagueSources(d => d >= from && d <= to);
    return s.workouts + s.cardio + s.steps + s.habits;
}

// All leagues ever travelled, with where they came from
function journey() {
    const sources = leagueSources();
    const total = sources.workouts + sources.cardio + sources.steps + sources.habits;
    const saga = Math.floor(total / SAGA_LENGTH) + 1;
    const into = total % SAGA_LENGTH;
    const stop = Math.floor(into / 100);   // the last landmark passed in this saga
    return { total, saga, into, stop, next: stop + 1, toNext: (stop + 1) * 100 - into, sources };
}

function sagaName(saga) {
    return `Saga ${ROMAN_SAGA[saga] || saga}`;
}

// A landmark's position along a gentle horizontal road (the Today card), in a 340 × 64 box
function roadPoint(t) {
    const x = 14 + t * 312;
    return [x, 36 + Math.sin(t * Math.PI * 3) * 14];
}

function roadSvg(into, fromInto = into) {
    const pts = Array.from({ length: 61 }, (_, i) => roadPoint(i / 60).map(n => n.toFixed(1)).join(','));
    const stops = LANDMARKS.map((_, i) => {
        const [x, y] = roadPoint(i / 10);
        return `<circle class="road-stop${i * 100 <= into ? ' passed' : ''}" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${i === 0 || i === 10 ? 4 : 3}"/>`;
    }).join('');
    const [fx, fy] = roadPoint(fromInto / SAGA_LENGTH);
    return `
        <svg class="saga-road" viewBox="0 0 340 64" aria-hidden="true">
            <polyline class="road-line" points="${pts.join(' ')}"/>
            <polyline class="road-done" points="${pts.join(' ')}" pathLength="1000" stroke-dasharray="${fromInto} 1000"/>
            ${stops}
            <circle class="road-traveller" cx="${fx.toFixed(1)}" cy="${fy.toFixed(1)}" r="5.5"/>
        </svg>`;
}

// Glide the traveller (and the gold trail) from where it was last time to where it is now
// `svg`: the road, or any element holding it (the saga card also has a horizon picture, which comes first)
function travelTo(svg, fromInto, into) {
    const road = svg && svg.querySelector('.road-traveller') ? svg : svg && svg.closest('.saga-card, #sagaCard');
    if (!road) return;
    const traveller = road.querySelector('.road-traveller');
    svg = traveller ? traveller.ownerSVGElement : svg;
    const trail = svg.querySelector('.road-done');
    if (!traveller || fromInto === into) return;
    if (prefersReducedMotion()) {
        const [x, y] = roadPoint(into / SAGA_LENGTH);
        traveller.setAttribute('cx', x); traveller.setAttribute('cy', y);
        trail.setAttribute('stroke-dasharray', `${into} 1000`);
        return;
    }
    const start = performance.now();
    const duration = 1600;
    const step = now => {
        const t = Math.min(1, (now - start) / duration);
        const eased = 1 - Math.pow(1 - t, 3);
        const at = fromInto + (into - fromInto) * eased;
        const [x, y] = roadPoint(at / SAGA_LENGTH);
        traveller.setAttribute('cx', x.toFixed(1)); traveller.setAttribute('cy', y.toFixed(1));
        trail.setAttribute('stroke-dasharray', `${at.toFixed(1)} 1000`);
        if (t < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
    // Animation frames pause in background tabs; land in the right place regardless
    setTimeout(() => step(start + duration), duration + 120);
}

// The leagues shown on this phone last time (so every visit can show how far you travelled since)
function lastSeenLeagues() {
    try { const v = parseInt(localStorage.getItem(`odyr_leagues_${currentUser ? currentUser.id : ''}`), 10); return isNaN(v) ? null : v; } catch (e) { return null; }
}
function rememberLeagues(total) {
    try { localStorage.setItem(`odyr_leagues_${currentUser ? currentUser.id : ''}`, String(total)); } catch (e) { /* private mode */ }
}

// Today: the saga card under the rings. On each visit the traveller glides from where you last saw it.
// The horizon behind the saga card: a ridge of its own for each landmark, under the light of the hour
function skyOfHour(hour = new Date().getHours()) {
    return hour < 5 || hour >= 21 ? 'night' : hour < 9 ? 'dawn' : hour < 17 ? 'day' : 'dusk';
}

function horizonSvg(stop, saga = 1, sky = skyOfHour()) {
    const seed = saga * 7 + stop * 13;
    const ridge = (base, height, phase) => {
        const pts = Array.from({ length: 41 }, (_, i) => {
            const x = i / 40;
            const y = Math.sin(x * 6.1 + phase) * 0.5 + Math.sin(x * 14.7 + phase * 2.3) * 0.3 + Math.sin(x * 29.3 + phase * 3.7) * 0.2;
            return `${(x * 340).toFixed(1)},${(base - Math.abs(y) * height).toFixed(1)}`;
        });
        return `M0,120 L${pts.join(' L')} L340,120 Z`;
    };
    return `<svg class="horizon" data-sky="${sky}" viewBox="0 0 340 120" preserveAspectRatio="none" aria-hidden="true">
        <path class="hz-far" d="${ridge(74, 46, seed)}"/><path class="hz-near" d="${ridge(96, 34, seed * 1.7 + 2)}"/></svg>`;
}

// Leagues gained since the last visit, kept for this visit so Today's Journey row can say so (calm Today, v4.6)
let sagaGained = 0;
let sagaGlide = null;   // [from, to] of the traveller's last glide, replayed when the Journey sheet opens

function renderSagaCard() {
    const el = document.getElementById('sagaCard');
    if (!el) return;
    const j = journey();
    const seen = lastSeenLeagues();
    // Steps arrive after the first draw: only count travel once they're in, or they'd look like new leagues
    const gained = seen === null || !stepsLoaded ? 0 : Math.max(0, j.total - seen);
    if (gained > 0) sagaGained = gained;
    // Starting point of the glide: last visit's spot in this saga (the Hearth if a saga was completed since)
    const fromTotal = seen === null ? j.total : Math.min(j.total, seen);
    const fromInto = Math.floor(fromTotal / SAGA_LENGTH) === j.saga - 1 ? fromTotal % SAGA_LENGTH : 0;
    const places = landmarksOf(j.saga);
    const next = places[j.next];
    el.innerHTML = `
        <button class="saga-card" onclick="openOdyssey()">
            ${horizonSvg(j.stop, j.saga)}
            <div class="saga-top">
                <span class="saga-kicker">${escapeHtml(sagaName(j.saga))} · <span>${escapeHtml(places[j.stop][0])}</span></span>
                ${gained ? `<span class="saga-gain">+${gained.toLocaleString(LOCALE)} ${gained === 1 ? 'league' : 'leagues'} since your last visit</span>` : ''}
            </div>
            ${roadSvg(j.into, fromInto)}
            <div class="saga-next"><strong>${j.toNext.toLocaleString(LOCALE)}</strong> ${j.toNext === 1 ? 'league to' : 'leagues to'} <span>${escapeHtml(next[0])}</span> <span class="saga-open">›</span></div>
            ${sagaTrialHtml()}
            ${crewLineHtml()}
            ${journalUnreadCount() ? `<div class="saga-journal"><span class="jp-dot"></span>${journalUnreadCount() === 1 ? 'New page in Odyr’s journal' : `${journalUnreadCount()} new pages in Odyr’s journal`}</div>` : ''}
        </button>
        ${sagaLetterHtml()}
        ${sagaForkHtml()}`;
    travelTo(el.querySelector('svg'), fromInto, j.into);
    sagaGlide = [fromInto, j.into];
    if (stepsLoaded) rememberLeagues(Math.max(seen || 0, j.total));   // a failed steps load never lowers it
    if (gained > 0) todayTip('journey');
    if (typeof renderTodayRows === 'function') renderTodayRows();
}

// On the workout card: what this session does for the journey
function sessionSagaLine() {
    const j = journey();
    const next = landmarksOf(j.saga)[j.next][0];
    return j.toNext <= LEAGUES.workout
        ? `<span class="gold">This session takes you to ${escapeHtml(next)}</span>`
        : `+${LEAGUES.workout} leagues · ${j.toNext} to ${escapeHtml(next)}`;
}

// On the post-workout summary: the traveller walks the leagues this workout earned
function summarySagaHtml(from, to) {
    const saga = Math.floor(to / SAGA_LENGTH);
    const into = to % SAGA_LENGTH;
    const fromInto = Math.floor(from / SAGA_LENGTH) === saga ? from % SAGA_LENGTH : 0;
    const j = journey();
    const crossed = Math.floor(to / 100) > Math.floor(from / 100);
    const tens = Math.floor(to / 100) % 10;
    const landmark = crossed ? landmarksOf(tens === 0 ? Math.floor(to / SAGA_LENGTH) : saga + 1)[tens || 10][0] : '';
    return `
        <button class="sum-saga" onclick="closeSummary(); openOdyssey()">
            <span class="sum-saga-top"><span>Your journey</span><strong>+${(to - from).toLocaleString(LOCALE)} ${to - from === 1 ? 'league' : 'leagues'}</strong></span>
            ${roadSvg(into, fromInto)}
            <span class="sum-saga-next">${crossed ? `<span class="gold">You reached ${escapeHtml(landmark)}</span>` : `${j.toNext} ${j.toNext === 1 ? 'league' : 'leagues'} to ${escapeHtml(landmarksOf(j.saga)[j.next][0])}`}</span>
            ${sagaTrialHtml()}
        </button>`;
}

function playSummarySaga(from, to) {
    const svg = document.querySelector('#summaryBody .sum-saga svg');
    const saga = Math.floor(to / SAGA_LENGTH);
    if (svg) setTimeout(() => travelTo(svg, Math.floor(from / SAGA_LENGTH) === saga ? from % SAGA_LENGTH : 0, to % SAGA_LENGTH), 450);
    rememberLeagues(to);   // seen here, so Today doesn't announce the same leagues again
}

// A landmark reached (or a saga completed) gets its moment; the first run stores where you are quietly
function checkLandmarks() {
    if (!stepsLoaded) return;   // the total isn't complete yet
    const j = journey();
    const reached = Math.floor(j.total / 100);
    const had = allData._landmark;
    if (had === undefined || had === null) {
        allData._landmark = reached;
        scheduleSave();
        return;
    }
    if (reached <= had) return;
    allData._landmark = reached;
    scheduleSave();
    const passed = reached - had;   // a week of steps syncing at once can pass more than one
    const saga = Math.floor(reached / 10) + 1;
    const stop = reached % 10;
    const places = landmarksOf(stop === 0 ? saga - 1 : saga);
    queueMoment(() => showMoment(stop === 0
        ? { kicker: 'Saga complete', valueHtml: '<svg class="moment-mark" aria-hidden="true"><use href="#odyrMark"/></svg>', unit: '', name: places[10][0], sub: `${sagaName(saga)} begins. ${places[10][1]}`, sound: 'level' }
        : { kicker: 'Landmark reached', valueHtml: '<svg class="moment-mark" aria-hidden="true"><use href="#odyrMark"/></svg>', unit: '', name: places[stop][0], sub: [tr(places[stop][1]), passed > 1 ? tr(`${passed} landmarks passed since you last looked.`) : '', journalUnreadCount() > 0 ? tr('A new page waits in Odyr’s journal.') : ''].filter(Boolean).join(' '), sound: 'badge',
            share: {
                kicker: tr('Landmark reached'),
                title: tr(places[stop][0]),
                line: tr(places[stop][1]),
                stats: [
                    [tr('Saga'), ROMAN_SAGA[saga] || String(saga), ''],
                    [tr('Leagues'), journey().total.toLocaleString(LOCALE), ''],
                    [tr('Workouts'), String(allWorkoutDates().length), ''],
                    [tr('Landmark'), `${stop} / 10`, ''],
                ],
                file: 'odyr-landmark',
            } }));
}

// The Odyssey screen: the whole saga as a winding road, every landmark with its line, and how leagues are earned
function openOdyssey() {
    haptic();
    renderOdyssey();
    showScreen('odyssey');
}

function closeOdyssey() {
    haptic();
    showScreen('app');
}

function renderOdyssey() {
    const j = journey();
    const H = 1100;
    // A vertical road winding left and right, Hearth at the bottom, Gate at the top
    const point = t => [180 + Math.sin(t * Math.PI * 4.5) * 92, H - 60 - t * (H - 120)];
    const pts = Array.from({ length: 121 }, (_, i) => point(i / 120).map(n => n.toFixed(1)).join(','));
    const [tx, ty] = point(j.into / SAGA_LENGTH);
    const places = landmarksOf(j.saga);
    const stops = places.map(([name], i) => {
        const [x, y] = point(i / 10);
        const passed = i * 100 <= j.into;
        const left = x > 180;
        return `
            ${relicEarnedAt(i, j.saga) ? `<circle class="road-relic" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="11"/>` : ''}
            <circle class="road-stop${passed ? ' passed' : ''}" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${i === 0 || i === 10 ? 7 : 5}"/>
            <text class="road-label${passed ? ' passed' : ''}" x="${(left ? x - 14 : x + 14).toFixed(1)}" y="${(y + 4).toFixed(1)}" text-anchor="${left ? 'end' : 'start'}">${escapeHtml(name)}</text>`;
    }).join('');
    const s = j.sources;
    document.getElementById('odysseyBody').innerHTML = `
        <div class="odyssey-hero">
            <div class="kicker">${escapeHtml(sagaName(j.saga))} · ${escapeHtml(sagaWorld(j.saga).title)}</div>
            <h2>${escapeHtml(places[j.stop][0])}</h2>
            <p class="odyssey-line">${escapeHtml(places[j.stop][1])}</p>
            <div class="odyssey-stats"><span><strong>${j.into.toLocaleString(LOCALE)}</strong> of ${SAGA_LENGTH.toLocaleString(LOCALE)} leagues</span><span><strong>${j.toNext.toLocaleString(LOCALE)}</strong> ${j.toNext === 1 ? 'league to' : 'leagues to'} <span>${escapeHtml(places[j.next][0])}</span></span></div>
        </div>
        <div id="crewCard"></div>
        <svg class="odyssey-map" viewBox="0 0 360 ${H}" aria-hidden="true">
            <polyline class="road-line" points="${pts.join(' ')}"/>
            <polyline class="road-done" points="${pts.join(' ')}" pathLength="1000" stroke-dasharray="${j.into} 1000"/>
            ${stops}
            <circle class="road-traveller" cx="${tx.toFixed(1)}" cy="${ty.toFixed(1)}" r="8"/>
        </svg>
        ${trialsSectionHtml()}
        ${relicsSectionHtml()}
        ${yourSagaHtml()}
        ${journalListHtml()}
        <div class="section-head"><h3>How you travel</h3><span>${j.total.toLocaleString(LOCALE)} leagues in all</span></div>
        <div class="odyssey-sources">
            <div><span>Workouts</span><strong>${s.workouts.toLocaleString(LOCALE)}</strong><small>${LEAGUES.workout} per workout</small></div>
            <div><span>Cardio</span><strong>${s.cardio.toLocaleString(LOCALE)}</strong><small>1 per ${LEAGUES.cardioMinutes} min</small></div>
            <div><span>Steps</span><strong>${s.steps.toLocaleString(LOCALE)}</strong><small>1 per ${LEAGUES.steps.toLocaleString(LOCALE)}, ${LEAGUES.stepsDayMax} a day max</small></div>
            <div><span>Habits</span><strong>${s.habits.toLocaleString(LOCALE)}</strong><small>1 per habit ticked</small></div>
        </div>
        <p class="odyssey-note">Missed days never send you back. The road just waits for you.</p>
    `;
    renderCrew();
    // Open with the traveller in view
    requestAnimationFrame(() => {
        const map = document.querySelector('.odyssey-map');
        if (map) window.scrollTo(0, Math.max(0, map.getBoundingClientRect().top + window.scrollY + (ty / H) * map.getBoundingClientRect().height - window.innerHeight / 2));
    });
}
