// Automated checks for Odyr. Open index.html?test (or ?test&lang=fr) and the results appear at the bottom of the page.
// They run inside the real app with sample data (tests/fixture.js) and a pretend database (tests/setup.js).
// GitHub runs the same page on every push (.github/workflows/tests.yml → tests/ci.mjs).

(async () => {
    const results = [];
    const check = async (name, fn) => {
        try {
            loadFixture();
            await fn();
            results.push({ name, ok: true });
        } catch (error) {
            results.push({ name, ok: false, error: String(error && error.stack || error).split('\n').slice(0, 3).join(' | ') });
        }
    };
    const assert = (cond, message) => { if (!cond) throw new Error(message); };
    const equal = (a, b, message) => { if (a !== b) throw new Error(`${message}: expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`); };
    const ex = id => PROGRAMS.fullBody3.exercises.find(e => e.id === id);
    const logSets = (id, kg, reps, rir) => {
        allData.fullBody3[id] = { 0: { kg: String(kg), date: todayStr(), sets: reps.map(r => ({ kg: String(kg), reps: String(r), ...(rir !== undefined ? { rir: String(rir) } : {}) })) } };
    };

    // ── Units and standards ──
    await check('kg ↔ lb conversion round-trips', () => {
        userProfile.units = 'lb';
        equal(kgToDisplay(100), '220.5', '100 kg shown in lb');
        assert(Math.abs(displayToKg('220.5') - 100) < 0.05, 'lb back to kg');
        userProfile.units = 'kg';
        equal(kgToDisplay(62.5), '62.5', 'kg shown as kg');
    });

    await check('Tier thresholds scale with bodyweight (exponent 0.67)', () => {
        const e = ex('incline-db-press');
        userProfile.weight = 95;
        equal(getThresholds(e)[2], e.thresholds[2], 'reference lifter keeps the base thresholds');
        userProfile.weight = 76;
        const expected = Math.round(e.thresholds[2] * Math.pow(76 / 95, 0.67) * 10) / 10;
        equal(getThresholds(e)[2], expected, 'lighter lifter gets scaled thresholds');
    });

    // ── Coach: progression rules ──
    await check('Top of the range with normal effort → add one step', () => {
        const e = ex('incline-db-press');
        const p = getPrescription(e);
        logSets(e.id, 26, Array(p.sets).fill(p.repMax), 2);
        const prog = getProgression(e);
        equal(prog.type, 'kg', 'progression type');
        equal(prog.kg, Math.round((26 + incrementKg(e)) * 1000) / 1000, 'next weight');
    });

    await check('Top of the range, every set easy → double jump', () => {
        const e = ex('incline-db-press');
        const p = getPrescription(e);
        logSets(e.id, 26, Array(p.sets).fill(p.repMax), 4);
        equal(getProgression(e).kg, Math.round((26 + 2 * incrementKg(e)) * 1000) / 1000, 'next weight');
    });

    await check('Missed reps at max effort → one step lighter', () => {
        const e = ex('incline-db-press');
        const p = getPrescription(e);
        logSets(e.id, 26, Array(p.sets).fill(p.repMin - 2), 0);
        const prog = getProgression(e);
        equal(prog.type, 'retry', 'progression type');
        assert(prog.kg < 26, 'weight goes down');
    });

    await check('Same weight and reps three sessions running → the stall ladder adds a set', () => {
        const e = ex('incline-db-press');
        const p = getPrescription(e);
        const mid = Math.max(p.repMin, p.repMax - 2);
        allData.fullBody3[e.id] = Object.fromEntries([0, 1, 2].map(w => [w, { kg: '26', date: todayStr(), sets: Array(p.sets).fill(0).map(() => ({ kg: '26', reps: String(mid) })) }]));
        equal(getProgression(e).label, '+1 set', 'progression label');
    });

    // ── Data ──
    await check('Programs never share data, even for the same exercise name', () => {
        currentProgram = 'fullBody3';
        logSets('incline-db-press', 30, [10, 10, 10]);
        currentProgram = 'male';
        assert(!progData()['incline-db-press'], 'other program sees no data');
        currentProgram = 'fullBody3';
    });

    await check('Old flat data moves into the selected program', () => {
        const { data, migrated } = migrateWorkoutData({ 0: { 0: '52.5' }, _sessions: {} }, 'male');
        assert(migrated, 'migration ran');
        equal(data.male[PROGRAMS.male.exercises[0].id][0], '52.5', 'value moved to the first exercise id');
        assert(data._sessions, 'meta keys kept');
    });

    await check('Saving upserts one row per user (onConflict user_id)', async () => {
        window.__sbCalls.length = 0;
        await saveToCloud();
        const call = window.__sbCalls.find(c => c.table === 'user_data');
        assert(call, 'user_data was written');
        equal(call.options && call.options.onConflict, 'user_id', 'conflict column');
        equal(call.row.user_id, currentUser.id, 'row belongs to the user');
        assert(call.row.workout_data.fullBody3, 'workout data included');
    });

    await check('A decimal comma typed in a weight field becomes a dot', () => {
        const input = document.createElement('input');
        input.inputMode = 'decimal';
        document.body.appendChild(input);
        input.value = '62,5';
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.remove();
        equal(input.value, '62.5', 'normalised value');
    });

    // ── Workout flow ──
    await check('Finishing a workout saves sets, logs the session and opens the summary', () => {
        activeWorkout = null;
        showScreen('app');
        renderToday();
        beginWorkout(null);
        const [first] = Object.keys(activeWorkout.rows);
        activeWorkout.rows[first].forEach(r => { r.done = true; r.reps = 10; r.kg = 60; });
        const sessionsBefore = programSessions().length;
        const week = activeWorkout.week;
        finishWorkout();
        equal(programSessions().length, sessionsBefore + 1, 'session count');
        const saved = progData()[first][week];
        assert(saved && saved.sets && saved.sets.length, 'sets saved under the week');
        assert(document.getElementById('summaryScreen').classList.contains('active'), 'summary is showing');
        assert(lastSummary.records.length === 1, 'a heavier set counts as a record');
        assert(lastSummary.xpGained > 0, 'XP was earned');
        closeSummary();
    });

    // ── Scores and levels ──
    await check('Levels: XP thresholds rise and ranks match', () => {
        for (let l = 2; l <= MAX_LEVEL; l++) assert(xpForLevel(l) > xpForLevel(l - 1), `level ${l} needs more XP than ${l - 1}`);
        equal(levelFromXp(xpForLevel(10)), 10, 'level from XP');
        equal(rankFor(10), 'Contender', 'rank at level 10');
        equal(rankFor(MAX_LEVEL), 'Mythic', 'top rank at the last level');
        // Harder curve: about six weeks of steady training (~2,000 XP a week) to reach level 10, a year for 30
        assert(xpForLevel(10) > 9000 && xpForLevel(10) < 14000, `level 10 needs ${xpForLevel(10)} XP`);
        assert(xpForLevel(30) > 80000 && xpForLevel(30) < 130000, `level 30 needs ${xpForLevel(30)} XP`);
        allData._level = 40; delete allData._levelCurve;
        momentQueue.length = 0;
        checkAchievements();
        equal(allData._level, playerXp(playerStats()).level, 'stored level resets to the new curve');
    });

    await check('Consistency score stays between 0 and 100', () => {
        const { score } = consistencyScore();
        assert(score >= 0 && score <= 100, `score ${score}`);
    });

    // ── Every screen renders ──
    await check('Every screen and sheet renders without an error', () => {
        const steps = [
            () => switchTab('today'), () => switchTab('steps'), () => renderStepsSetup(true),
            () => switchTab('progress'), () => switchTab('settings'), () => openTrophyRoom(), () => openBadge(badgeTracks()[0].id),
            () => closeBadge(), () => closeTrophyRoom(), () => openRecap(), () => closeRecap(), () => openScience(), () => closeScience(),
            () => openGenerator(), () => closeGenerator(), () => openBuilder(), () => showScreen('selector'), () => showScreen('app'),
            () => openGuide(PROGRAMS.fullBody3.exercises[0].id), () => closeGuide(), () => openOdyssey(), () => closeOdyssey(), () => startPro(), () => cancelPro(),
        ];
        steps.forEach((step, i) => {
            try { step(); } catch (error) { throw new Error(`step ${i + 1}: ${error.message}`); }
        });
    });

    // ── Every program, for a brand-new account and with data ──
    await check('Every program works for a new account and with data (all screens + a workout)', () => {
        Object.keys(PROGRAMS).filter(id => !id.startsWith('custom-')).forEach(prog => [true, false].forEach(fresh => {
            loadFixture();
            if (fresh) {
                allData = {};
                userProfile = { gender: 'female', age: 30, weight: 62, height: 168, units: 'kg' };
            }
            const tag = `${prog}${fresh ? ' (new account)' : ''}`;
            const step = (name, fn) => { try { fn(); } catch (error) { throw new Error(`${tag}, ${name}: ${error.message}`); } };
            currentProgram = prog;
            step('open program', () => selectProgram(prog));
            ['today', 'steps', 'progress', 'settings'].forEach(t => step(`${t} tab`, () => showTab(t)));
            step('trophy room', () => { openTrophyRoom(); closeTrophyRoom(); });
            step('walkthrough', () => { showTab('today'); startTour(); endTour(); });
            step('workout', () => {
                activeWorkout = null;
                showTab('today');
                if (isCardioProgram()) {
                    startCardioSession();
                    skipCardioBlock();
                    finishCardioSession(true);
                    closeRecord();
                    return;
                }
                beginWorkout(null);
                Object.values(activeWorkout.rows)[0].forEach(r => { r.done = true; r.reps = 8; r.kg = r.kg || 20; });
                finishWorkout();
                closeSummary();
            });
        }));
        currentProgram = 'fullBody3';
    });

    await check('Reduce Motion keeps fades (no rule cuts every animation)', () => {
        const css = [...document.styleSheets].find(sheet => (sheet.href || '').includes('app.css'));
        const reduce = [...css.cssRules].filter(r => r.media && r.media.mediaText.includes('reduce'));
        assert(!reduce.some(r => /animation-duration:\s*0\.01ms/.test(r.cssText)), 'a blanket rule switches every animation off');
        assert(reduce.some(r => [...r.cssRules].some(k => k.name === 'sheetUp')), 'fade-only versions of the entrances are missing');
    });

    await check('The tab bar lens settles under the chosen tab', async () => {
        showScreen('app');
        const realFrame = window.requestAnimationFrame;
        // The hidden test window pauses real frames, so frames are simulated
        window.requestAnimationFrame = cb => setTimeout(() => cb(performance.now()), 16);
        tabLens.raf = null;
        try {
            for (const tab of ['progress', 'today', 'settings']) {
                switchTab(tab);
                await new Promise(resolve => setTimeout(resolve, 1400));
                const lens = document.querySelector('.tab-lens').getBoundingClientRect();
                const btn = document.querySelector(`.bottom-nav > .tab-btn[onclick="switchTab('${tab}')"]`).getBoundingClientRect();
                const off = (lens.left + lens.width / 2) - (btn.left + btn.width / 2);
                assert(Math.abs(off) < 2, `lens not centred under ${tab}: ${off.toFixed(1)}px off (lens ${lens.left.toFixed(1)}+${lens.width.toFixed(1)}, tab ${btn.left.toFixed(1)}+${btn.width.toFixed(1)}, x ${tabLens.x.toFixed(1)} → ${tabLens.target.toFixed(1)}, lift ${tabLens.lift.toFixed(2)})`);
            }
        } finally {
            window.requestAnimationFrame = realFrame;
            tabLens.raf = null;
        }
    });

    await check('Tapping a tab always switches, even with a little finger wobble', () => {
        showScreen('app');
        const nav = document.querySelector('.bottom-nav');
        const tap = (tab, wobble = 0) => {
            const btn = document.querySelector(`.bottom-nav > .tab-btn[onclick="switchTab('${tab}')"]`);
            const r = btn.getBoundingClientRect();
            const x = r.left + r.width / 2;
            const y = r.top + r.height / 2;
            const opts = { bubbles: true, pointerId: 1, isPrimary: true, button: 0 };
            btn.dispatchEvent(new PointerEvent('pointerdown', { ...opts, clientX: x, clientY: y }));
            if (wobble) nav.dispatchEvent(new PointerEvent('pointermove', { ...opts, clientX: x + wobble, clientY: y + wobble }));
            btn.dispatchEvent(new PointerEvent('pointerup', { ...opts, clientX: x + wobble, clientY: y + wobble }));
            btn.click();   // the browser's own click right after: must not switch twice
        };
        let switches = 0;
        const real = window.switchTab;
        window.switchTab = tab => { switches++; return real(tab); };
        try {
            tap('progress');
            assert(document.getElementById('page-progress').classList.contains('active'), 'plain tap did not switch');
            tap('settings', 7);
            assert(document.getElementById('page-settings').classList.contains('active'), 'tap with a small wobble did not switch');
            tap('today');
            assert(document.getElementById('page-today').classList.contains('active'), 'third tap did not switch');
            equal(switches, 3, 'switches (one per tap)');
        } finally {
            window.switchTab = real;
            tabLens.handledAt = 0;
        }
    });

    await check('The tab bar collapses on scroll down and comes back on scroll up, at the top or on a tap', () => {
        showScreen('app');
        switchTab('today');
        const nav = document.querySelector('.bottom-nav');
        const scroll = y => { window.scrollTo(0, y); tabBarOnScroll(); };
        // Room to scroll whatever Today's length (it is about one screen since v4.7)
        const room = document.createElement('div');
        room.style.height = '2000px';
        document.getElementById('page-today').appendChild(room);
        tabLens.lift = 0;
        try {
        scroll(0); scroll(120); scroll(300);
        assert(nav.classList.contains('collapsed'), 'did not collapse when scrolling down');
        scroll(260);
        assert(!nav.classList.contains('collapsed'), 'did not come back when scrolling up');
        scroll(400); scroll(600);
        assert(nav.classList.contains('collapsed'), 'did not collapse again');
        const before = document.querySelector('.main-app .page.active').id;
        const btn = nav.querySelector('.tab-btn[onclick="switchTab(\'settings\')"]');
        const r = btn.getBoundingClientRect();
        nav.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 1, isPrimary: true, button: 0, clientX: r.left + 2, clientY: r.top + 2 }));
        nav.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 1, isPrimary: true, button: 0, clientX: r.left + 2, clientY: r.top + 2 }));
        btn.click();
        assert(!nav.classList.contains('collapsed'), 'tapping the pill did not open the bar');
        equal(document.querySelector('.main-app .page.active').id, before, 'tapping the pill switched tabs');
        scroll(0);
        tabLens.handledAt = 0;
        openRecap();
        assert(getComputedStyle(nav).opacity === '0' || getComputedStyle(nav).translate !== 'none', 'bar still showing under a sheet');
        closeRecap();
        } finally { room.remove(); }
    });

    await check('Missed sessions: rounds bring a skipped session back, top-ups follow the program\'s own week', () => {
        const savedProgram = currentProgram;
        const sessions = metaFor('_sessions');
        const saved = { ...sessions };
        const S = (day, date = '2026-11-02') => ({ type: 'workout', day, date });
        const next = list => rotationState(list).next;
        try {
            currentProgram = 'male';   // Forge: A, B, C
            equal(next([]), 0, 'a new account starts at A');
            const swapped = rotationState([S(1)]);
            equal(swapped.next, 0, 'B done first: A comes next');
            assert(swapped.catchUp, 'the skipped session is marked as a catch-up');
            equal(next([S(1), S(0)]), 2, 'then C');
            equal(next([S(0), S(1)]), 2, 'in order: C');
            assert(!rotationState([S(0), S(1)]).catchUp, 'no catch-up when nothing was skipped');
            // Twice a week on a three-day program: nothing expires, so C still comes
            equal(next([S(0, '2026-11-02'), S(1, '2026-11-05')]), 2, 'two sessions a week still reach C');
            equal(next([S(0), S(1), S(2)]), 0, 'a full round starts again at A');
            equal(next([S(1), S(0), S(2)]), 0, 'a round done out of order also starts again in order');
            equal(next([S(0), S(1), S(2), S(1)]), 0, 'skipping A in the next round brings it back');
            // The owner's week: Push missed Monday, Pull Wednesday, Legs Friday, Push caught up next Monday
            const prev = [S(0, '2026-11-23'), S(1, '2026-11-25'), S(2, '2026-11-27')];
            equal(next(prev), 0, 'missing Monday: Push stays up next');
            const pull = [...prev, S(1, '2026-12-02')];
            equal(next(pull), 0, 'Pull done instead: Push is owed');
            assert(rotationState(pull).catchUp, 'and shown as a catch-up');
            equal(next([...pull, S(2, '2026-12-04')]), 0, 'Legs on Friday: Push still owed');
            equal(next([...pull, S(2, '2026-12-04'), S(0, '2026-12-07')]), 1, 'after the Monday catch-up, Pull comes next (not Push again)');
            equal(next([...pull, S(2, '2026-12-04'), S(0, '2026-12-07'), S(1, '2026-12-09')]), 2, 'then Legs: the week is back in order');
            currentProgram = 'hearth';   // home A/B alternation
            equal(next([S(0), S(1), S(0)]), 1, 'A/B alternation stays intact');
            currentProgram = 'maleTotalBody';   // Anvil: one session
            equal(topUpOffer(), null, 'one-session programs never get a top-up');
            assert(weekPlanOf(PROGRAMS.skadi) === PROGRAMS.skadi.weekPlan, 'fixed-weekday programs keep their own week');
            // The top-up rule: short of the program's own week (capped at 10), biggest gap first; full weeks stay quiet
            const c = topUpCandidates({ done: { ch: 3 }, upcoming: { ch: 6, sh: 8 }, plan: { ch: 12, sh: 8, ab: 3 }, todayMain: ['ch', 'sh', 'ab'] });
            equal(c.map(x => x.group).join(), 'ab,ch', 'abs 3 short, chest 1 short (target capped at 10), shoulders on track');
            equal(topUpCandidates({ done: { ch: 4 }, upcoming: { ch: 8 }, plan: { ch: 12 }, todayMain: ['ch'] }).length, 0, 'a week on plan offers nothing');
            equal(topUpCandidates({ done: {}, upcoming: {}, plan: { ab: 1 }, todayMain: ['ab'] }).length, 0, 'muscles the program barely trains are never topped up');
            equal(topUpCandidates({ done: {}, upcoming: {}, plan: { ch: 9 }, todayMain: ['ch'], skip: { ch: { dismissed: true } } }).length, 0, 'once per muscle per week');
            assert(COACH_SCIENCE.some(sec => sec.title === 'Missed sessions'), 'How the coach works explains it');
            // The real offer, on fixed dates (week of Mon 30 Nov – Sun 6 Dec 2026)
            const savedDay = todayDay;
            const savedTopUp = allData._topUp;
            try {
                allData._topUp = {};
                // Home A/B program, a normal B A B week: nothing missed, nothing offered
                currentProgram = 'hearth';
                sessions.hearth = [S(0, '2026-11-23'), S(1, '2026-11-25'), S(0, '2026-11-27'), S(1, '2026-11-30')];
                todayDay = getNextDay();
                equal(topUpOffer('2026-12-02'), null, 'a normal week on an alternating program offers nothing');
                // Forge catch-up week: B on Monday, A today, C still to come; nothing is short
                currentProgram = 'male';
                sessions.male = [S(0, '2026-11-23'), S(1, '2026-11-25'), S(2, '2026-11-27'), S(1, '2026-11-30')];
                todayDay = getNextDay();
                equal(todayDay, 0, 'A comes back after B was done first');
                equal(topUpOffer('2026-12-02'), null, 'a catch-up week on track offers nothing');
                // Wayfarer (full body): nothing done all week, Sunday is the last chance → a real gap
                currentProgram = 'fullBody3';
                sessions.fullBody3 = [S(0, '2026-11-23'), S(1, '2026-11-25'), S(2, '2026-11-27')];
                todayDay = getNextDay();
                const offer = topUpOffer('2026-12-06');
                assert(offer && !offer.added && offer.exIds.length >= 1 && offer.exIds.length <= 2, 'a real gap offers one set on one or two exercises');
                topUpStore('2026-12-06')[offer.group] = { added: true, day: todayDay, exIds: offer.exIds, date: '2026-12-06' };
                assert(topUpOffer('2026-12-06').added, 'Today shows it as added');
                const ex = PROGRAMS.fullBody3.exercises.find(e => e.id === offer.exIds[0]);
                equal(topUpSets(ex, { level: 'low' }, '2026-12-06'), 0, 'never on a low check-in');
                equal(topUpSets(ex, null, '2026-12-06'), 1, 'the workout gets the extra set');
                equal(topUpSets(ex, null, '2026-12-06'), 0, 'and only once');
                const after = topUpOffer('2026-12-06');
                assert(!after || after.group !== offer.group, 'a used top-up is not offered again that week');
                currentProgram = 'male';
                assert(!Object.keys(topUpStore('2026-12-06', false)).length, 'top-ups are kept per program');
            } finally {
                todayDay = savedDay;
                allData._topUp = savedTopUp;
            }
        } finally {
            currentProgram = savedProgram;
            Object.keys(sessions).forEach(k => delete sessions[k]);
            Object.assign(sessions, saved);
        }
    });

    await check('Balance over time: swaps count for what they train, a muscle left behind or chronically short is named', () => {
        const savedProgram = currentProgram;
        const sessions = metaFor('_sessions');
        const savedSessions = { ...sessions };
        const savedMale = allData.male;
        // The fixture's other programs are dated from today: keep them out of this check's fixed dates
        const savedOthers = {};
        Object.keys(allData).filter(k => !k.startsWith('_') && k !== 'male').forEach(k => { savedOthers[k] = allData[k]; delete allData[k]; });
        try {
            currentProgram = 'male';
            const forge = PROGRAMS.male;
            const dayEx = d => forge.exercises.filter(ex => ex.day === d);
            const S = (day, date) => ({ type: 'workout', day, date });
            const log = (data, ex, week, date, n = getPrescription(ex).sets) => {
                data[ex.id] = data[ex.id] || {};
                data[ex.id][week] = { kg: '40', sets: Array.from({ length: n }, () => ({ kg: '40', reps: '8' })), date };
            };
            // A swap logged under its own id counts for the exercise actually done
            allData.male = { 'db-bench~machine-chest-press': { 0: { kg: '50', sets: [{ kg: '50', reps: '8' }, { kg: '50', reps: '8' }], date: '2026-12-08' } } };
            equal(loggedExerciseName(forge, 'db-bench~machine-chest-press', allData.male['db-bench~machine-chest-press'][0]), 'Machine Chest Press', 'an older swap is found from its id');
            assert((loggedMuscleSets('2026-12-07', '2026-12-13', 'male').sets.ch || 0) >= 2, 'its sets count for the chest');
            allData.male['db-bench~my-own-press'] = { 0: { kg: '50', sets: [{ kg: '50', reps: '8' }], date: '2026-12-08', name: 'Incline DB Press' } };
            equal(loggedExerciseName(forge, 'db-bench~my-own-press', allData.male['db-bench~my-own-press'][0]), 'Incline DB Press', 'a saved swap name wins');
            // Legs left behind: push and pull this week, legs 12 days ago
            allData.male = {};
            dayEx(0).forEach(ex => log(allData.male, ex, 0, '2026-11-24'));
            dayEx(1).forEach(ex => log(allData.male, ex, 0, '2026-11-26'));
            dayEx(2).forEach(ex => log(allData.male, ex, 0, '2026-11-28'));
            dayEx(0).forEach(ex => log(allData.male, ex, 1, '2026-12-08'));
            dayEx(1).forEach(ex => log(allData.male, ex, 1, '2026-12-09'));
            // Training three times a week, but every session since 28 Nov skipped legs
            sessions.male = [S(0, '2026-11-17'), S(1, '2026-11-19'), S(2, '2026-11-21'), S(0, '2026-11-24'), S(1, '2026-11-26'), S(2, '2026-11-28'),
                S(0, '2026-12-01'), S(1, '2026-12-03'), S(0, '2026-12-05'), S(0, '2026-12-08'), S(1, '2026-12-09')];
            const behind = muscleLeftBehind('2026-12-10');
            assert(behind && ['qd', 'hm', 'gl'].includes(behind.group), `a leg muscle is named (got ${behind && behind.group})`);
            equal(behind.days, 12, '12 days without training');
            equal(behind.day, 2, 'and the Legs session is suggested');
            assert(/last trained 12 days ago|dernière séance il y a 12 jours/.test(balanceText('behind', behind)), 'one plain, neutral line on the coach card');
            assert(balanceAction(behind).onclick === 'selectTodayDay(2)', 'with a button that opens Legs');
            equal(muscleLeftBehind('2026-11-29'), null, 'nothing to say right after legs day');
            // A new 12-week cycle archives the log: the recent past still counts
            const archived = allData.male;
            allData._archive = { ...(allData._archive || {}), male: [{ start: '2026-11-01', end: '2026-12-08', data: archived }] };
            allData.male = {};
            equal(muscleLeftBehind('2026-11-29'), null, 'a new cycle does not make every muscle look untrained');
            allData.male = archived;
            delete allData._archive.male;
            // Twice a week on a three-day program: Legs comes round slowly, so the line waits longer
            sessions.male = [S(0, '2026-11-03'), S(1, '2026-11-06'), S(2, '2026-11-10'), S(0, '2026-11-13'), S(1, '2026-11-17'), S(2, '2026-11-20'), S(0, '2026-11-24'), S(1, '2026-11-27')];
            allData.male = {};
            dayEx(2).forEach(ex => log(allData.male, ex, 0, '2026-11-20'));
            dayEx(0).forEach(ex => log(allData.male, ex, 1, '2026-11-24'));
            dayEx(1).forEach(ex => log(allData.male, ex, 1, '2026-11-27'));
            equal(muscleLeftBehind('2026-11-30'), null, 'ten days between leg days at two sessions a week is normal');
            // Legs short three weeks running (push and pull done, legs skipped)
            allData.male = {};
            sessions.male = [S(0, '2026-11-02'), S(1, '2026-11-04'), S(2, '2026-11-06')];
            [['2026-11-16', '2026-11-18'], ['2026-11-23', '2026-11-25'], ['2026-11-30', '2026-12-02']].forEach(([mon, wed], k) => {
                sessions.male.push(S(0, mon), S(1, wed));
                dayEx(0).forEach(ex => log(allData.male, ex, k, mon));
                dayEx(1).forEach(ex => log(allData.male, ex, k, wed));
            });
            const short = chronicShortfall('2026-12-10');
            assert(short && ['qd', 'hm', 'gl', 'ab'].includes(short.group), `a legs-day muscle keeps coming up short (got ${short && short.group})`);
            assert(short.short >= 2, 'in at least two of the last three weeks');
            sessions.male = sessions.male.map(x => x.date < '2026-11-29' && x.date > '2026-11-15' ? { ...x, deload: true } : x);
            equal(chronicShortfall('2026-12-10'), null, 'deload weeks are not short weeks');
            // Rotating through sessions (twice a week) is not an imbalance: each muscle misses out once at most
            allData.male = {};
            sessions.male = [S(0, '2026-11-02'), S(1, '2026-11-04'), S(2, '2026-11-06')];
            [[0, 1], [2, 0], [1, 2]].forEach(([a, b], k) => {
                const mon = addDays('2026-11-16', 7 * k), wed = addDays(mon, 2);
                sessions.male.push(S(a, mon), S(b, wed));
                dayEx(a).forEach(ex => log(allData.male, ex, 2 * k, mon));
                dayEx(b).forEach(ex => log(allData.male, ex, 2 * k + 1, wed));
            });
            equal(chronicShortfall('2026-12-10'), null, 'two sessions a week in rotation is not flagged');
            assert(COACH_SCIENCE.some(sec => sec.title === 'Balance over time'), 'How the coach works explains it');
        } finally {
            currentProgram = savedProgram;
            allData.male = savedMale;
            Object.assign(allData, savedOthers);
            Object.keys(sessions).forEach(k => delete sessions[k]);
            Object.assign(sessions, savedSessions);
        }
    });

    await check('Wander breaks: off by default, weekdays in work hours, suggested for some goals', async () => {
        const realAlerts = window.restAlertsOn;
        const realFrom = sb.from;
        const saved = { user: currentUser, profile: userProfile, offline: offlineMode };
        let inserted = [];
        sb.from = table => {
            const q = realFrom(table);
            if (table === 'scheduled_pushes') q.insert = rows => { inserted = rows; return q; };
            return q;
        };
        window.restAlertsOn = () => true;
        try {
            currentUser = currentUser || { id: 'test-user' };
            offlineMode = false;
            const others = { workout: false, streak: false, steps: false };
            userProfile = { ...saved.profile, goal: 'muscle', nudges: others };
            assert(!nudgePrefs().move, 'move breaks must be off until turned on');
            assert(!moveBreaksSuggested(), 'not suggested for Build muscle');
            userProfile = { ...userProfile, goal: 'fatloss' };
            assert(moveBreaksSuggested(), 'suggested for Lose fat');
            lastNudgePlan = '';
            await planNudges();
            equal(inserted.filter(r => r.kind === 'move').length, 0, 'move reminders while off');

            userProfile = { ...userProfile, nudges: { ...others, move: true }, moveBreaks: { every: 45, start: 9, end: 17 } };
            assert(!moveBreaksSuggested(), 'no suggestion once on');
            equal(JSON.stringify(moveBreakTimes()), JSON.stringify([585, 640, 695, 750, 805, 860, 915, 970]), '45 min sitting + 10 min walk from 9:00 to 17:00');
            lastNudgePlan = '';
            await planNudges();
            const moves = inserted.filter(r => r.kind === 'move');
            assert(moves.length >= 8, `planned ${moves.length} breaks over the next 7 days`);
            moves.forEach(r => {
                const d = new Date(r.fire_at);
                assert(d.getDay() !== 0 && d.getDay() !== 6, `break on a weekend: ${r.fire_at}`);
                const min = d.getHours() * 60 + d.getMinutes();
                assert(min >= 9 * 60 && min + 10 <= 17 * 60, `break outside work hours: ${r.fire_at}`);
                assert(r.title && r.body, 'break has a title and a line');
            });
            const perDay = {};
            moves.forEach(r => { const k = new Date(r.fire_at).toDateString(); perDay[k] = (perDay[k] || 0) + 1; });
            assert(Object.values(perDay).every(n => n <= 8), 'more than 8 breaks in a day');
            equal(moveLine(0, 8), MOVE_FIRST, 'first break of the day');
            equal(moveLine(7, 8), MOVE_LAST, 'last break of the day');
            equal(new Set([1, 2, 3, 4, 5, 6].map(n => moveLine(n, 8))).size, 6, 'no line repeats within a day');
        } finally {
            sb.from = realFrom;
            window.restAlertsOn = realAlerts;
            currentUser = saved.user;
            userProfile = saved.profile;
            offlineMode = saved.offline;
            lastNudgePlan = '';
        }
    });

    await check('Locking the phone mid-rest puts the rest\'s end time on the lock screen', async () => {
        const shown = [];
        const closed = [];
        const fakeReg = {
            showNotification: async (title, options) => { shown.push({ title, options }); },
            getNotifications: async () => shown.filter(n => !n.closed).map(n => ({ close: () => { n.closed = true; closed.push(n.title); } })),
        };
        const realSW = Object.getOwnPropertyDescriptor(Navigator.prototype, 'serviceWorker');
        const realPerm = Object.getOwnPropertyDescriptor(Notification, 'permission');
        const realAlerts = window.restAlertsOn;
        Object.defineProperty(navigator, 'serviceWorker', { configurable: true, get: () => ({ ready: Promise.resolve(fakeReg) }) });
        Object.defineProperty(Notification, 'permission', { configurable: true, get: () => 'granted' });
        window.restAlertsOn = () => true;
        try {
            startRest(90, 'Barbell Row · 2 sets left');
            await showRestOnLockScreen();
            equal(shown.length, 1, 'notifications shown');
            assert(/next set at/i.test(shown[0].title) || /série suivante/.test(shown[0].title), `title: ${shown[0].title}`);
            equal(shown[0].options.tag, 'rest-timer', 'shares the "Rest over" tag so it gets replaced');
            assert(shown[0].options.silent, 'locking the phone should not buzz');
            stopRest();
            await new Promise(resolve => setTimeout(resolve, 20));
            equal(closed.length, 1, 'cleared when the rest stops');
        } finally {
            delete navigator.serviceWorker;
            if (realSW) Object.defineProperty(Navigator.prototype, 'serviceWorker', realSW);
            Object.defineProperty(Notification, 'permission', realPerm);
            window.restAlertsOn = realAlerts;
            stopRest();
        }
    });

    await check('Every celebration and timer event plays its own sound', () => {
        const played = [];
        const real = window.playSound;
        window.playSound = name => played.push(name);
        momentQueue.length = 0;
        closeRecord();
        document.querySelectorAll('.modal-overlay.active').forEach(m => m.classList.remove('active'));
        try {
            const track = badgeTracks()[0];
            showBadgeMoment(track, 2); closeRecord();
            showSpecialMoment(specialBadges()[0]); closeRecord();
            showLevelMoment(playerXp(playerStats())); closeRecord();
            celebrateTier(PROGRAMS.fullBody3.exercises[0], 2); closeCelebration();
            showRecord(PROGRAMS.fullBody3.exercises[0], 50, 40); closeRecord();
            // The tick only plays on a visible screen; the test window may be hidden
            Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
            rest.total = 90; rest.endAt = Date.now() + 2500; rest.beeped = false; rest.lastTick = null; tickRest();
            delete document.visibilityState;
            rest.endAt = Date.now() - 10; tickRest();
            stopRest();
        } finally {
            window.playSound = real;
            momentQueue.length = 0;
        }
        ['badge', 'level', 'tier', 'record', 'tick', 'rest'].forEach(name => assert(played.includes(name), `no "${name}" sound (got ${played.join(', ')})`));
    });

    await check('A sound asked for before the first touch plays on that touch', () => {
        const realCtx = audioCtx;
        const realSounds = { ...SOUNDS };
        const heard = [];
        SOUNDS.badge = () => heard.push('badge');
        try {
            audioCtx = { state: 'suspended', resume: () => { audioCtx.state = 'running'; return Promise.resolve(); } };
            playSound('badge');
            equal(heard.length, 0, 'played before a touch');
            audioCtx.state = 'running';
            unlockAudio();
            equal(heard.length, 1, 'not played on the first touch');
        } finally {
            audioCtx = realCtx;
            Object.assign(SOUNDS, realSounds);
            pendingSound = null;
        }
    });

    // ── Exercise guide ──
    await check('Every exercise in the app has a guide with a demo', () => {
        const names = new Set();
        Object.values(PROGRAMS).forEach(p => p.exercises.forEach(e => { names.add(e.name); (e.alternates || []).forEach(a => names.add(a)); }));
        Object.values(SWAPS).forEach(list => list.forEach(([name]) => names.add(name)));
        Object.values(GEN_PATTERNS).forEach(list => list.forEach(([name]) => names.add(name)));
        LIBRARY.forEach(([name]) => names.add(name));
        names.forEach(name => {
            const move = guideMove(name);
            assert(move, `no movement for "${name}"`);
            assert(GUIDE_TEXT[move] && GUIDE_DEMOS[move], `"${move}" is missing its text or demo`);
        });
    });

    await check('Bronze clips only for the exercises they show exactly', () => {
        equal(['DB Bench Press', 'Barbell Bench Press', 'Push-Ups', 'Crunch', 'Bodyweight Squat'].map(guideClip).join(), 'benchdb,bench,pushup,crunch,squat', 'matched');
        equal(['Incline DB Press', 'Cable Crunch', 'Goblet Squat', 'Pike Push-Up', 'Incline Push-Ups', 'Machine Chest Press', 'Barbell Back Squat'].map(guideClip).filter(Boolean).join(), '', 'only exact matches');
        Object.values(GUIDE_CLIPS).forEach(c => assert(c.frames > 10 && c.frames <= CLIP_COLS * 8 && c.ms > 1000, 'clip sheet'));
    });

    await check('Guide figures keep their limb lengths through every movement, and hands stay on fixed bars', () => {
        const span = (P, a, b) => Math.hypot(P[a][0] - P[b][0], P[a][1] - P[b][1]);
        Object.entries(GUIDE_DEMOS).filter(([, demo]) => !demo.glide).forEach(([move, demo]) => {
            const A = demoPose(demo, 'a'), B = demoPose(demo, 'b');
            const bones = demo.view === 'front' ? [['s1', 'e1'], ['e1', 'w1'], ['p1', 'k1'], ['k1', 'a1']] : [['s', 'p'], ['s', 'e'], ['e', 'w'], ['p', 'k'], ['k', 'a']];
            [0, 0.25, 0.5, 0.75, 1].forEach(u => {
                const P = demoFrame(demo, A, B, u);
                Object.values(P).forEach(([x, y]) => assert(isFinite(x) && isFinite(y), `${move}: bad point at ${u}`));
                bones.forEach(([a, b]) => {
                    const want = span(A, a, b) + (span(B, a, b) - span(A, a, b)) * u;
                    assert(Math.abs(span(P, a, b) - want) <= Math.max(3, want * 0.12), `${move} ${a}${b} at ${u}: ${span(P, a, b).toFixed(1)} instead of ${want.toFixed(1)}`);
                });
            });
        });
        const up = GUIDE_DEMOS.vpull, hand = demoFrame(up, demoPose(up, 'a'), demoPose(up, 'b'), 0.5).w1;
        equal(hand.map(Math.round).join(), '66,18', 'the hand left the bar');
    });

    await check('The guide opens for every exercise of every program', () => {
        Object.keys(PROGRAMS).filter(id => !id.startsWith('custom-')).forEach(id => {
            currentProgram = id;
            PROGRAMS[id].exercises.forEach(e => {
                openGuide(e.id);
                const clip = document.querySelector('#guideBody .guide-clip');
                assert(clip ? guideClip(exerciseDisplayName(e, getCurrentWeek())) === clip.dataset.clip
                    : document.querySelectorAll('#guideBody .guide-demo .gd-limb').length >= 7 && !/NaN/.test(document.querySelector('#guideBody .guide-demo').innerHTML), `no demo drawn for ${e.name}`);
                assert(document.querySelectorAll('#guideBody .guide-cues li').length === 3, `cues missing for ${e.name}`);
            });
        });
        currentProgram = 'fullBody3';
        closeGuide();
    });

    // ── Anatomy map + library ──
    await check('Every library exercise lists the muscles it trains', () => {
        const lib = exerciseLibrary();
        assert(lib.length >= 150, `only ${lib.length} exercises`);
        lib.forEach(e => {
            assert(e.muscles.main.length, `${e.name} has no main muscle`);
            [...e.muscles.main, ...e.muscles.extra].forEach(g => assert(MUSCLE_GROUPS.some(m => m.id === g), `${e.name}: unknown muscle "${g}"`));
            assert(EQUIPMENT[e.equipment], `${e.name} has no equipment`);
        });
    });

    await check('Library: every exercise has a family, the right demo, and search finds it the way people type', () => {
        const names = LIBRARY.map(([n]) => n);
        equal(new Set(names).size, names.length, 'a library name is listed twice');
        assert(names.length >= 280, `only ${names.length} library exercises`);
        LIBRARY.forEach(([name, eq, , , , family]) => {
            assert(FAMILY_NAMES[family], `${name} has no family`);
            assert(EQUIPMENT[eq], `${name}: unknown equipment ${eq}`);
        });
        // Tricky names land on the right demo (general rules would catch them first otherwise)
        const expect = { 'Standing DB Press': 'vpress', 'Kettlebell Press': 'vpress', 'Decline DB Press': 'press', 'Single-Arm Cable Press': 'press',
            'Single-Arm Cable Pressdown': 'pressdown', 'Cable Upright Row': 'uprightRow', 'Barbell Row': 'row', 'Plank': 'plank', 'Side Plank': 'plank',
            'Kettlebell Swing': 'swing', 'Bird Dog': 'birdDog', 'Sissy Squat': 'squat', 'Barbell Back Squat': 'squatBar', 'Single-Leg Lying Curl': 'legcurl',
            'Seated Leg Curl': 'legcurlSeated', 'Lateral Band Walk': 'abduction', 'Cable Glute Kickback': 'abduction', 'Triceps Kickback': 'pressdown',
            'Russian Twist': 'woodchop', 'Dead Hang': 'vpull', 'JM Press': 'overheadTri', 'Machine Dip': 'dip', 'Farmer Carry': 'carry', 'Hammer Curl': 'curl' };
        Object.entries(expect).forEach(([name, move]) => equal(guideMove(name), move, name));
        // Holds count seconds, plate-loaded bodyweight lifts don't get the plate calculator
        const lib = exerciseLibrary();
        const by = name => lib.find(e => e.name === name);
        equal(by('Plank').repLabel, 's', 'a plank is held for seconds');
        assert(!by('Plate Front Raise').bar, 'a plate raise is not a barbell');
        assert(by('Barbell Bench Press').bar, 'bench press keeps its plates');
        // Search: short names, plurals, hyphens, accents and one wrong letter
        const search = (text, loose) => lib.filter(e => matchesSearch(e, searchWords(text), loose)).map(e => e.name);
        assert(search('incline db press').includes('Incline DB Press'), 'db = dumbbell');
        assert(search('incline dumbbells press').includes('Incline DB Press'), 'plurals');
        assert(search('rdl').includes('Barbell RDL'), 'RDL');
        assert(search('pullups').includes('Pull-Ups') && search('pull up').includes('Pull-Ups'), 'pull-ups however typed');
        assert(search('ohp').includes('Barbell Overhead Press'), 'OHP');
        equal(search('bulgarain', false).length, 0, 'a typo finds nothing strictly');
        assert(search('bulgarain', true).includes('Bulgarian Split Squat'), 'one wrong letter is forgiven');
    });

    await check('Library: browsing shows families that unfold; search shows a flat list', () => {
        openExerciseLibrary('ch');
        const heads = [...document.querySelectorAll('#pickerList .lib-fam-head')];
        assert(heads.length >= 4, 'chest families are listed');
        assert(heads[0].textContent.includes('Flat press') || heads[0].textContent.includes('Incline press'), `chest families come first, got ${heads[0].textContent}`);
        assert(!document.querySelector('#pickerList .lib-fam-list'), 'families start folded');
        togglePickerFamily('inclinePress');
        const open = document.querySelector('#pickerList .lib-family.open');
        assert(open && open.querySelectorAll('.lib-row').length >= 5, 'incline press unfolds its variants');
        assert(open.querySelector('.lib-focus'), 'variants show their focus note');
        setPickerGroup('ch');
        setPickerEquipment('kb');
        assert(pickerFound.length && pickerFound.every(e => e.equipment === 'kb'), 'the kettlebell chip filters variants');
        setPickerEquipment('kb');
        document.getElementById('pickerSearch').value = 'push';
        renderPickerList();
        assert(!document.querySelector('#pickerList .lib-fam-head') && document.querySelectorAll('#pickerList .lib-row').length >= 5, 'search is one flat list');
        closePicker();
    });

    await check('Swap: same-movement variants and the whole library, with their own history', () => {
        const savedProgram = currentProgram;
        currentProgram = 'male';
        todayDay = 0;
        activeWorkout = null;
        beginWorkout(null);
        const slot = PROGRAMS.male.exercises.find(e => e.day === 0 && e.name === 'DB Bench Press').id;
        openSwap(slot);
        assert(document.querySelector('#swapList .swap-head'), 'Same movement section');
        assert(swapFamily.length && swapFamily.every(e => e.family === 'flatPress'), 'variants come from the flat press family');
        assert(!swapFamily.some(e => SWAPS[slot] && SWAPS[slot].some(([n]) => n === e.name)), 'no repeats of the fixed swaps');
        swapFromFamily(0);
        const swapped = workoutExercise(slot);
        equal(swapped.name, swapFamily[0].name, 'the variant is swapped in');
        assert(swapped.id.startsWith(`${slot}~`), 'the swap keeps its own history');
        openSwap(slot);
        browseSwaps();
        assert(document.getElementById('pickerModal').classList.contains('active') && pickerMode === 'swap', 'Browse all opens the library to swap');
        equal(pickerGroup, 'ch', 'on the exercise\'s main muscle');
        setPickerGroup('ch');
        document.getElementById('pickerSearch').value = 'plank';
        renderPickerList();
        swapFromLibrary(0);
        equal(workoutExercise(slot).name, 'Plank', 'any library exercise can be swapped in');
        equal(workoutExercise(slot).repLabel, 's', 'it brings its own rep label');
        assert(prescriptionText(workoutExercise(slot)).includes('20–45 s'), 'and its own hold time, not the press\'s 8–12');
        equal(getProgression(workoutExercise(slot)), null, 'holds get no weight progression');
        assert(!document.getElementById('pickerModal').classList.contains('active'), 'the library closes');
        activeWorkout = null;
        currentProgram = savedProgram;
        showScreen('app');
    });

    await check('The prologue tells the story in four panels, once per account, and always lets you skip', () => {
        try { localStorage.removeItem(prologueKey()); } catch (e) { /* private mode */ }
        let done = 0;
        showPrologue(() => { done++; showScreen('app'); });
        assert(document.getElementById('prologueScreen').classList.contains('active'), 'prologue not on screen');
        assert(!document.getElementById('prologueSkip').hidden, 'no Skip on the first panel');
        for (let i = 1; i < PROLOGUE.length; i++) prologueNext();
        equal(prologueStep, PROLOGUE.length - 1, 'tapping should reach the last panel');
        assert(!document.getElementById('prologueBegin').hidden, 'no Begin button on the last panel');
        prologueNext();
        equal(prologueStep, PROLOGUE.length - 1, 'tapping past the end should stay on the last panel');
        finishPrologue();
        equal(done, 1, 'Begin should continue to the next screen');
        assert(prologueSeen(), 'the prologue should be remembered as seen');
        if (LANG === 'fr') PROLOGUE.forEach(p => assert(tr(p.text) !== p.text, `untranslated prologue panel: ${p.text}`));
    });

    await check('The narrator speaks with a male voice for men and a female voice for women', () => {
        if (!window.speechSynthesis) return;
        const real = speechSynthesis.getVoices;
        const lang = speechLocale().slice(0, 2);
        const fake = (name, l = lang === 'fr' ? 'fr-FR' : 'en-US') => ({ name, lang: l });
        speechSynthesis.getVoices = () => lang === 'fr'
            ? [fake('Amélie'), fake('Thomas'), fake('Grandpa'), fake('Marie (Premium)')]
            : [fake('Samantha'), fake('Daniel', 'en-GB'), fake('Eddy'), fake('Ava (Enhanced)'), fake('Aaron')];
        try {
            const male = narrationVoice('male').name;
            const female = narrationVoice('female').name;
            assert(MALE_VOICES.test(male), `men should hear a male voice, got ${male}`);
            assert(FEMALE_VOICES.test(female), `women should hear a female voice, got ${female}`);
            assert(!NOVELTY_VOICES.test(narrationVoice(null).name), 'never a novelty voice');
            assert(lang === 'fr' ? female === 'Marie (Premium)' : female === 'Ava (Enhanced)', 'enhanced voices should come first');
            assert(narrationPitch('male') < narrationPitch('female'), 'the male voice should sit lower');
            // Settings → Narrator voice wins over the profile
            const saved = userProfile;
            userProfile = { ...saved, gender: 'male' };
            equal(narratorSex(), 'male', 'automatic should follow the profile');
            localStorage.setItem('odyr_voice', 'female');
            equal(narratorSex(), 'female', 'a chosen voice should win over the profile');
            assert(FEMALE_VOICES.test(narrationVoice().name), 'the chosen female voice should be used');
            userProfile = saved;
        } finally {
            speechSynthesis.getVoices = real;
            localStorage.removeItem('odyr_voice');
        }
    });

    await check('Both 3D figures have a mesh for every muscle group and stay light', async () => {
        for (const [figure, url] of Object.entries(BODY_MODELS)) {
            const buf = await (await fetch(url)).arrayBuffer();
            const view = new DataView(buf);
            equal(view.getUint32(0, true), 0x46546C67, `${url} is a GLB`);
            const json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, view.getUint32(12, true))));
            const names = json.meshes.map(m => m.name);
            MUSCLE_GROUPS.forEach(g => assert(names.includes(`g_${g.id}`), `no ${figure} 3D mesh for ${g.name}`));
            assert(names.includes('rest'), `no ${figure} skin outside the muscle groups`);
            assert(json.meshes.every(m => 'COLOR_0' in m.primitives[0].attributes), `no ${figure} shading between muscles`);
            assert(buf.byteLength < 1024 * 1024, `${figure} 3D body too heavy for a phone: ${Math.round(buf.byteLength / 1024)} KB`);
        }
    });

    await check('The Body setting picks the figure, else the profile decides', () => {
        const saved = userProfile;
        try {
            userProfile = { ...saved, gender: 'female' };
            localStorage.removeItem('odyr_body');
            equal(bodySex(), 'f', 'automatic follows a female profile');
            localStorage.setItem('odyr_body', 'm');
            equal(bodySex(), 'm', 'the setting wins over the profile');
            userProfile = { ...saved, gender: 'male' };
            localStorage.setItem('odyr_body', 'f');
            equal(bodySex(), 'f', 'a man can pick the female figure');
            equal(BODY_MODELS[bodyFigure()], 'models/body-female.glb', '3D follows the same choice');
        } finally {
            localStorage.removeItem('odyr_body');
            userProfile = saved;
        }
    });

    await check('Today: tapping a muscle row lights only that muscle; dropped 3D graphics leave the flat map', async () => {
        const saved = { mode: bodyMode, all: bodyRowsAll, drops: body3dDrops };
        try {
            showScreen('app');
            switchTab('today');
            bodyMode = 'week';
            bodyMuscle = null;
            const sets = { gl: 12, qd: 6, ch: 4, ab: 2, sh: 2, ub: 1 };
            const real = window.weeklyMuscleSets;
            window.weeklyMuscleSets = () => sets;
            try {
                renderTodayBody({ sets: { gl: 6, qd: 3 }, main: ['gl', 'qd'] }, false);
                const el = document.getElementById('todayMuscles');
                equal(el.querySelectorAll('button.bs-row').length, 4, 'four rows first');
                showAllBodyRows();
                equal(el.querySelectorAll('button.bs-row').length, 6, '+2 more does not open');
                setBodyMuscle('qd');
                equal(el.querySelectorAll('.bs-row.on').length, 1, 'the tapped row is not marked');
                const flat = el.querySelector('.b3-flat').innerHTML;
                assert(flat.includes(BODY_COLORS[2]) && !flat.includes('odyrGold'), 'other muscles stayed lit');
                setBodyMuscle('qd');
                assert(el.querySelector('.b3-flat').innerHTML.includes('odyrGold'), 'tapping again does not bring them back');
                setBodyMuscle('qd');
                setBodyMode('session');
                equal(bodyMuscle, null, 'the muscle stays picked in another view');
                Object.keys(BODY_ANGLES).forEach(g => assert(MUSCLE_GROUPS.some(m => m.id === g), `angle for unknown ${g}`));
                MUSCLE_GROUPS.forEach(g => assert(Number.isFinite(BODY_ANGLES[g.id]), `no angle for ${g.id}`));
                // Every muscle of another day is let go
                setBodyMuscle('gl');
                const day = todayDay;
                todayDay = (day || 0) + 1;
                renderTodayBody({ sets: { gl: 2, ch: 6 }, main: ['ch'] }, false);
                equal(bodyMuscle, null, 'a muscle stayed picked on another day, with no row to tap off');
                todayDay = day;
                // A real drop leaves the flat map; a quick one counts, one in the first minute only
                if (webglAvailable()) {
                    body3dDrops = 0;
                    await mountBody3d(el.querySelector('.body3d'), {});
                    if (body3d) {
                        body3d.renderer.domElement.dispatchEvent(new Event('webglcontextlost', { cancelable: true }));
                        assert(!body3d && !el.querySelector('canvas'), 'an empty 3D box stayed after a drop');
                        await mountBody3d(el.querySelector('.body3d'), {});
                        if (body3d) {
                            body3d.born -= 120000;
                            body3d.renderer.domElement.dispatchEvent(new Event('webglcontextlost', { cancelable: true }));
                            equal(body3dDrops, 0, 'a drop after a good while counted against 3D');
                        }
                    }
                    let probes = 0;
                    const real2 = HTMLCanvasElement.prototype.getContext;
                    HTMLCanvasElement.prototype.getContext = function (...a) { probes++; return real2.apply(this, a); };
                    webglAvailable(); webglAvailable();
                    HTMLCanvasElement.prototype.getContext = real2;
                    equal(probes, 0, 'every render opens another graphics context');
                }
                // Dropped twice: no more 3D, the flat map stays
                unmountBody3d();
                body3dDrops = 2;
                await mountBody3d(el.querySelector('.body3d'), {});
                assert(!el.querySelector('canvas') && !el.querySelector('.body3d.live'), 'the 3D came back as an empty box');
            } finally {
                window.weeklyMuscleSets = real;
            }
        } finally {
            bodyMode = saved.mode; bodyRowsAll = saved.all; body3dDrops = saved.drops; bodyMuscle = null;
            renderToday();
        }
    });

    await check('Small text is readable: 4.5 to 1 or better on the page, on cards and on the tab bar', () => {
        const css = getComputedStyle(document.documentElement);
        const lum = hex => {
            const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
            return 0.2126 * r + 0.7152 * g + 0.0722 * b;
        };
        const ratio = (a, b) => { const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };
        ['--text', '--text-dim', '--text-muted'].forEach(token => {
            const color = css.getPropertyValue(token).trim();
            [['page', '#13100e'], ['card', '#24201b'], ['tab bar', '#28231e']].forEach(([where, bg]) =>
                assert(ratio(color, bg) >= 4.5, `${token} on ${where}: ${ratio(color, bg).toFixed(2)}`));
        });
        showScreen('app');
        switchTab('today');
        assert(!document.getElementById('startWorkoutBtn').classList.contains('secondary'), 'Start is not the gold button');
    });

    await check('The body map lights the right muscles and filters the library', () => {
        const box = document.createElement('div');
        box.innerHTML = bodyMapSvg({ main: ['ch'], extra: ['tr'] });
        const chest = box.querySelectorAll('path[fill="url(#odyrGold)"]');
        assert(chest.length >= 2, 'chest not lit');
        assert(box.querySelector('path[fill="var(--bm-extra)"]'), 'supporting muscle not lit');
        openExerciseLibrary('hm');
        assert(pickerFound.length && pickerFound.every(e => e.muscles.main.includes('hm') || e.muscles.extra.includes('hm')), 'hamstring filter');
        assert(pickerFound[0].muscles.main.includes('hm'), 'main-muscle exercises come first');
        setPickerEquipment('mc');
        assert(pickerFound.every(e => e.equipment === 'mc'), 'equipment filter');
        closePicker();
    });

    await check('The weekly muscle map counts this week\'s sets', () => {
        const sets = weeklyMuscleSets();
        assert(Object.keys(sets).length, 'no muscles counted from the sample week');
        assert(sets.qd > 0 || sets.gl > 0, 'squat sets not counted');
        showScreen('app');
        todayMode = 'lift';
        switchTab('today');
        bodyMode = 'week';
        renderTodayBody();
        const body = document.getElementById('todayMuscles');
        assert(body.querySelector('.body-hero .body3d'), 'one body on Today');
        assert(!document.getElementById('muscleWeekCard'), 'a second body is still on Progress');
        assert(body.querySelector('.bh-seg .on').textContent.length, 'no Session / This week switch');
        // Sets per muscle: the numbers behind the map, against 10–20 a week
        assert(/10\+/.test(body.querySelector('.bh-legend').textContent), 'week legend should end at 10+');
        const rows = [...body.querySelectorAll('.ms-row')];
        assert(rows.length >= MAJOR_GROUPS.length, 'sets per muscle list missing');
        const first = rows[0];
        equal(parseFloat(first.querySelector('.ms-n').textContent), Math.round(Math.max(...Object.values(sets)) * 2) / 2, 'top muscle sets');
        bodyMode = 'session';
        renderTodayBody();
        assert(body.querySelector('.bh-seg button.on').getAttribute('onclick').includes('session'), 'switch to Session');
        assert(/6\+/.test(body.querySelector('.bh-legend').textContent), 'session legend should end at 6+');
        // Four clear colour steps, the same numbers as the legend dots
        equal(JSON.stringify([0, 0.5, 2, 3, 5, 6, 9].map(n => bodyStep(n, 'session'))), JSON.stringify([0, 1, 1, 2, 2, 3, 3]), 'session steps 1–2 / 3–5 / 6+');
        equal(JSON.stringify([0, 4, 5, 9, 10, 25].map(n => bodyStep(n, 'week'))), JSON.stringify([0, 1, 2, 2, 3, 3]), 'week steps 1–4 / 5–9 / 10+');
        equal(body.querySelectorAll('.bh-legend .bl-step').length, 3, 'three legend dots');
        assert(/1–2[\s\S]*3–5[\s\S]*6\+/.test(body.querySelector('.bh-legend').textContent), 'session dots read 1–2, 3–5, 6+');
        // Each step must stay clearly lighter than the one below it (CIE L*), so colour-blind users can tell them apart
        const lightness = hex => {
            const lin = c => (c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
            const [r, g, b] = [1, 3, 5].map(i => lin(parseInt(hex.slice(i, i + 2), 16)));
            const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
            return y > 0.008856 ? 116 * Math.cbrt(y) - 16 : 903.3 * y;
        };
        BODY_COLORS.slice(1).forEach((c, i) => assert(lightness(c) - lightness(BODY_COLORS[i]) >= 15, `colour steps ${i} and ${i + 1} too close in lightness`));
        // Tapping a dot keeps only that step lit; tapping it again shows everything
        const allLit = Object.keys(bodyWeights(bodySession.sets, 'session')).length;
        setBodyFocus(3);
        assert(Object.values(bodyWeights(bodySession.sets, 'session', bodyFocus)).every(v => v === 3), 'focus keeps only Full muscles');
        assert(body.querySelector('.bh-legend').classList.contains('focused'), 'legend shows the focus');
        setBodyFocus(3);
        equal(bodyFocus, 0, 'second tap clears the focus');
        equal(Object.keys(bodyWeights(bodySession.sets, 'session', bodyFocus)).length, allLit, 'all muscles lit again');
        assert(body.querySelectorAll('.bh-read .bs-row').length, 'no session sets');
        renderTodayBody(bodySession, true);
        equal(body.parentElement.id, 'restBody', 'body not under the rest card');
        renderTodayBody(bodySession, false);
        equal(body.parentElement.id, 'liftView', 'body not back in the workout card');
        bodyMode = null;
        todayMode = null;
    });

    await check('The Progress overview shows the level and all-time numbers first', () => {
        renderOverview();
        const el = document.getElementById('progressOverview');
        const xp = playerXp(playerStats());
        assert(el.querySelector('.ov-hero .th-ring'), 'no level ring');
        assert(el.querySelector('.ov-rank').textContent.trim().length, 'no rank');
        equal(el.querySelectorAll('.ov-tile').length, 4, 'four tiles (this week lives on Today)');
        assert(el.textContent.includes(String(xp.level)), 'level number missing');
        assert(el.compareDocumentPosition(document.getElementById('progressList')) & Node.DOCUMENT_POSITION_FOLLOWING, 'overview not above the lifts');
    });

    await check('Three tabs: Steps opens from Today, lifts are logged and fixed in Progress', () => {
        showScreen('app');
        const tabs = [...document.querySelectorAll('.bottom-nav > .tab-btn')].map(b => b.getAttribute('onclick'));
        equal(tabs.join(' '), "switchTab('today') switchTab('progress') switchTab('settings')", 'tab bar');
        switchTab('today');
        document.querySelector('#todayHero .hl-open').click();
        assert(document.getElementById('page-steps').classList.contains('active'), 'Steps row did not open steps');
        assert(document.querySelector(".bottom-nav > .tab-btn[onclick=\"switchTab('today')\"]").classList.contains('active'), 'Today not lit while on Steps');
        document.querySelector('#page-steps .sub-back').click();
        assert(document.getElementById('page-today').classList.contains('active'), 'back link did not return to Today');

        // Fix a week by hand in the lift log: saved, and the chart's numbers follow
        switchTab('progress');
        const ex = PROGRAMS[currentProgram].exercises.find(e => e.thresholds && !isRepsBased(e));
        selectProgressExercise(ex.id);
        const input = document.getElementById(`inp_${ex.id}_11`);
        assert(input, 'no week 12 box in the log');
        input.value = '300';
        input.dispatchEvent(new Event('input'));
        input.dispatchEvent(new Event('change'));
        equal(entryKg(progData()[ex.id][11]), String(displayToKg('300')), 'typed week saved');
        assert(document.getElementById('progressStats').textContent.includes(trackerToDisplay(ex, displayToKg('300'))), 'best not updated');
    });

    await check('Progress: a lift opens its chart and strength standards under its row, nothing shown twice', () => {
        showScreen('app');
        switchTab('progress');
        const page = document.getElementById('page-progress');
        ['levelCard', 'achievementsCard', 'progressSummary', 'progressExercise'].forEach(id => assert(!document.getElementById(id), `${id} still on the page`));
        assert(!page.contains(document.getElementById('consistencyCard')), 'score breakdown still on Progress');
        const panel = document.getElementById('liftPanel');
        const segs = document.querySelectorAll('#liftDays .ld-seg');
        if (segs.length > 1) { segs[(liftDay + 1) % segs.length].click(); segs[(liftDay + segs.length - 1) % segs.length].click(); }
        else { liftOpen = false; renderLifts(); }
        assert(!document.querySelector('.progress-row.active') && panel.hidden, 'a lift is open before any tap');
        document.querySelector('.progress-row').click();
        const open = document.querySelector('.progress-row.active');
        assert(open && open.nextElementSibling === panel && !panel.hidden, 'open lift has no panel under it');
        const ex = getExercise(open.dataset.ex);
        if (ex.thresholds) assert(document.querySelectorAll('#tierTrack .tier-mark').length === 6, 'strength standards bar missing');
        if (getLoggedWeeks(ex.id).length && typeof Chart !== 'undefined') assert(progressChart, 'no chart for a lift with data');
        const other = [...document.querySelectorAll('.progress-row')].find(r => r !== open);
        other.click();
        assert(other.nextElementSibling === panel && !panel.hidden, 'tapping another lift did not open it');
        other.click();
        assert(panel.hidden, 'tapping the open lift did not fold it');
        other.click();
    });

    await check('The score breakdown opens from Progress; XP sources live in the trophy room', () => {
        showScreen('app');
        switchTab('progress');
        document.querySelector('#progressOverview .ov-tile[onclick="openScore()"]').click();
        assert(document.getElementById('scoreModal').classList.contains('active'), 'score sheet did not open');
        assert(document.querySelectorAll('#consistencyCard .cp-row').length, 'no score parts');
        closeScore();
        openTrophyRoom();
        assert(document.querySelector('#trophyBody .level-sources'), 'no XP sources in the trophy room');
        closeTrophyRoom();
    });

    await check('Strength over time: weight and reps together, by date, across cycles, always in view', () => {
        const ex = PROGRAMS[currentProgram].exercises.find(e => e.thresholds && !isRepsBased(e));
        // Epley: 100 kg × 10 ≈ 133 kg; 100 × 8 < 100 × 10 (more reps at the same weight counts as stronger)
        const e1 = strengthOf(ex, { kg: '100', sets: [{ kg: '100', reps: 10 }] });
        assert(Math.abs(e1 - 133.33) < 0.1, `estimated 1-rep max ${e1}`);
        assert(strengthOf(ex, { kg: '100', sets: [{ kg: '100', reps: 8 }] }) < e1, 'more reps should mean stronger');
        // A finished cycle keeps counting: its workouts come first on the timeline
        allData._archive = { [currentProgram]: [{ start: '2026-01-05', end: '2026-03-30', data: { [ex.id]: { 0: { kg: '10', sets: [{ kg: '10', reps: 8 }], date: '2026-01-05' } } } }] };
        const history = strengthHistory(ex);
        equal(history[0].date, '2026-01-05', 'archived workout first');
        assert(history.length >= 2 && history.every((p, i) => !i || p.date >= history[i - 1].date), 'not in date order');
        assert(strengthChange(history) > 0, 'growth from the old cycle not counted');
        showScreen('app');
        switchTab('progress');
        const card = document.querySelector('#progressOverview .strength-card');
        assert(card && card.querySelector('.spark-line'), 'no strength trend card at the top of Progress');
        assert(card.querySelector('.sc-value').textContent.trim().startsWith('+'), 'overall change not shown');
        const trained = dayLifts().filter(e => strengthHistory(e).length).length;
        assert(trained && document.querySelectorAll('.progress-row .spark').length === trained, 'every trained lift needs its trend on its row');
        selectProgressExercise(dayLifts().find(e => strengthHistory(e).length).id);
        if (typeof Chart !== 'undefined') equal(progressChart.data.labels.length, strengthHistory(getExercise(progressExerciseId)).length, 'chart points = workouts');
        assert(!document.getElementById('page-progress').querySelector('[data-pro-card]'), 'the Pro card is back on Progress');
    });

    await check('Badges are harder, and badges earned under the old targets are re-measured once, quietly', () => {
        badgeTracks().forEach(t => {
            equal(t.goals.length, 8, `${t.id} tiers`);
            assert(t.goals.every((g, i) => !i || g >= t.goals[i - 1]), `${t.id} targets must rise`);
        });
        const workouts = badgeTracks().find(t => t.id === 'workouts');
        assert(workouts.goals[0] > 1 && workouts.goals[7] >= 1000, 'workout badges not harder');
        // An old save holding Obsidian on Set Machine with only a few sets logged
        allData._badges = { sets: 8 };
        allData._badgeVersion = 2;
        allData._badgeDates = { sets: { 8: '2026-10-01' } };
        allData._level = 99;
        momentQueue.length = 0;
        const stats = playerStats();
        checkAchievements();
        const expected = badgeTracks().find(t => t.id === 'sets').goals.filter(g => stats.sets >= g).length;
        equal(allData._badges.sets, expected, 'Set Machine re-measured');
        assert(!allData._badgeDates.sets[8], 'old Obsidian date kept');
        equal(allData._badgeVersion, 3, 'badge version');
        equal(allData._level, playerXp(playerStats()).level, 'level follows the lower badge XP');
        equal(momentQueue.length, 0, 'no pop-ups for the re-measure');
    });

    await check('Lifts show one workout at a time, opening on the last workout done', () => {
        showScreen('app');
        liftDay = null;
        switchTab('progress');
        const prog = PROGRAMS[currentProgram];
        const segs = document.querySelectorAll('#liftDays .ld-seg');
        equal(segs.length, prog.days.length, 'one segment per workout');
        equal(liftDay, lastLiftDay(prog), 'opens on the last workout done');
        const rows = () => [...document.querySelectorAll('#progressList .progress-row')].map(r => getExercise(r.dataset.ex));
        assert(rows().every(ex => ex.day === liftDay), 'rows from another workout shown');
        const other = (liftDay + 1) % prog.days.length;
        segs[other].click();
        assert(rows().length && rows().every(ex => ex.day === other), 'segment did not switch the list');
        assert(!document.querySelector('.progress-row.active'), 'a lift opened by itself in the new workout');
        // Selecting a lift from another workout jumps to its segment
        const elsewhere = prog.exercises.find(ex => ex.day !== liftDay);
        selectProgressExercise(elsewhere.id);
        equal(liftDay, elsewhere.day, 'did not follow the lift to its workout');
        assert(document.querySelector(`.progress-row.active[data-ex="${elsewhere.id}"]`), 'that lift is not open');
    });

    await check('Women and men each get their own standards, tier name, heart rate, programs and quotes', () => {
        const prog = PROGRAMS.male;   // written for a 95 kg man
        const upper = prog.exercises.find(e => e.thresholds && !isRepsBased(e) && !exerciseMuscles(e.name).main.some(g => LOWER_BODY.includes(g)));
        const lower = prog.exercises.find(e => e.thresholds && !isRepsBased(e) && exerciseMuscles(e.name).main.some(g => LOWER_BODY.includes(g)));
        const pull = prog.exercises.find(e => e.thresholds && isRepsBased(e));
        const saved = currentProgram;
        currentProgram = 'male';
        try {
            userProfile = { ...userProfile, gender: 'male', weight: 70 };
            const man = [upper, lower, pull].map(e => getThresholds(e));
            equal(tierName(6), 'God', 'top tier for a man');
            userProfile = { ...userProfile, gender: 'female', weight: 70 };
            const woman = [upper, lower, pull].map(e => getThresholds(e));
            equal(tierName(6), 'Goddess', 'top tier for a woman, even on a men\'s program');
            assert(Math.abs(woman[0][3] / man[0][3] - SEX_FACTOR.upper) < 0.02, 'upper-body standards not converted');
            assert(Math.abs(woman[1][3] / man[1][3] - SEX_FACTOR.lower) < 0.02, 'lower-body standards not converted');
            assert(woman[2][0] >= 1 && woman[2][5] < man[2][5], 'pull-up standards not converted');
            equal(estimatedMaxHr(), Math.round(206 - 0.88 * userProfile.age), 'women\'s max heart rate');
            // A man on a women's program gets men's standards
            currentProgram = 'female';
            userProfile = { ...userProfile, gender: 'male' };
            const ex = PROGRAMS.female.exercises.find(e => e.thresholds && !isRepsBased(e));
            assert(getThresholds(ex)[3] > ex.thresholds[3] * getStrengthMultiplier('female'), 'men not converted up');
            // Program menu and quotes
            userProfile = { ...userProfile, gender: 'female' };
            rememberGender();
            showScreen('selector');
            const order = [...document.querySelectorAll('#programSelector .program-card:not(.custom-card)')]
                .map(c => cardProgramId(c)).filter(id => PROGRAMS[id]);
            assert(order.slice(0, 2).every(id => PROGRAMS[id].gender === 'female'), `women's programs not first: ${order.join(', ')}`);
            equal(document.querySelector('#programSelector .program-index').textContent, '01', 'cards renumbered');
            const ids = sel => [...document.querySelectorAll(sel)].map(c => cardProgramId(c));
            assert(ids('#forYouGrid .program-card').every(id => !PROGRAMS[id].gender || PROGRAMS[id].gender === 'female'), 'For you holds a men\'s program');
            assert(ids('#moreProgramGrid .program-card').length && ids('#moreProgramGrid .program-card').every(id => PROGRAMS[id].gender === 'male'), 'men\'s programs not under More programs');
            const more = document.getElementById('morePrograms');
            assert(!more.hidden && !more.open, 'More programs should be there, folded');
            userProfile = { ...userProfile, gender: null };
            showScreen('selector');
            assert(more.hidden && document.querySelectorAll('#forYouGrid .program-card').length === Object.keys(PROGRAMS).filter(id => !id.startsWith('custom-') && !isCardioProgram(PROGRAMS[id])).length, 'without a sex every lifting program should be listed');
            userProfile = { ...userProfile, gender: 'female' };
            const maleOnly = QUOTES.map((_, i) => i).filter(i => !quoteFits(i));
            assert(maleOnly.length && maleOnly.every(i => MALE_ONLY.test(Array.isArray(QUOTES[i]) ? QUOTES[i][0] : QUOTES[i])), 'male-only quotes not skipped');
        } finally {
            currentProgram = saved;
            try { localStorage.removeItem('odyr_gender'); } catch (e) { /* private mode */ }
            showScreen('app');
        }
    });

    await check('Every program card says what the program gets you', () => {
        const cards = [...document.querySelectorAll('#programSelector .program-card:not(.custom-card):not(.build-card)')];
        equal(cards.length, Object.keys(PROGRAMS).filter(id => !id.startsWith('custom-')).length, 'one card per program');
        cards.forEach(card => assert(card.querySelector('.program-promise') && card.querySelector('.program-promise').textContent.trim().length > 10,
            `${card.querySelector('.program-title').textContent} has no promise`));
        // The same key facts on every card: difficulty and days a week in the tag, equipment last in the details
        showScreen('selector');
        cards.forEach(card => {
            const p = PROGRAMS[cardProgramId(card)];
            const name = card.querySelector('.program-title').textContent;
            assert(p.level >= 1 && p.level <= 3 && p.perWeek && p.equipment, `${name}: missing level, days or equipment`);
            equal(card.querySelectorAll('.program-tag .lvl i.on').length, p.level, `${name}: level bars`);
            // (the translator may not have run yet, so either language counts)
            const tag = card.querySelector('.program-tag').textContent;
            assert([PROGRAM_LEVELS[p.level], tr(PROGRAM_LEVELS[p.level])].some(t => tag.includes(t)), `${name}: level name in the tag`);
            assert(/Equipment|Matériel/.test(card.querySelector('.program-specs > div:nth-child(3)').textContent), `${name}: equipment not last in the details`);
        });
        showScreen('app');
    });

    await check('Full walkthrough (Replay) covers the week, journey, habits and Settings, and fits the cardio setting', () => {
        const saved = userProfile;
        try {
            showScreen('app');
            todayMode = null;
            switchTab('today');
            tourFull = true;
            const titles = tourSteps().map(s => s.title);
            ['This week', 'Your journey', 'Daily habits', 'Progress', 'Settings'].forEach(t =>
                assert(titles.includes(t), `walkthrough has no "${t}" stop`));
            const shown = tourSteps().filter(s => { const el = document.querySelector(s.target); return el && el.getBoundingClientRect().width; });
            assert(shown.length >= 6, `only ${shown.length} walkthrough stops can be shown`);
            userProfile = { ...saved, cardio: 'off' };
            switchTab('today');
            assert(!/cardio minutes/.test(tourSteps()[0].text), 'cardio Off: the week text still mentions cardio');
            userProfile = { ...saved, cardio: 'standard' };
            switchTab('today');
            assert(/cardio minutes/.test(tourSteps()[0].text), 'cardio on: the week text names cardio');
        } finally {
            userProfile = saved;
            tourFull = false;
        }
    });

    await check('Calm Today: the card shows the figure and muscle names; the details open in a sheet and come back', () => {
        showScreen('app');
        todayMode = null;
        switchTab('today');
        const el = document.getElementById('todayMuscles');
        if (!el.querySelector('.body-hero')) return;
        assert(el.classList.contains('calm'), 'the card is not calm');
        equal(el.querySelector('.bh-read').offsetWidth, 0, 'the muscle list shows on the card');
        equal(el.querySelector('.bh-legend').offsetWidth, 0, 'the legend shows on the card');
        assert(el.querySelector('.bh-caption').offsetWidth && el.querySelector('.bh-caption').textContent.trim(), 'no muscle names');
        el.querySelector('.bh-caption').click();
        equal(el.parentElement.id, 'todaySheet', 'the figure did not move into the sheet');
        assert(!el.classList.contains('calm') && el.querySelector('.bh-read').offsetWidth, 'the sheet hides the details');
        closeTodaySheet();
        equal(el.parentElement.id, 'liftView', 'the figure did not come back');
        assert(el.classList.contains('calm'), 'back on the card but not calm');
        equal(document.getElementById('todaySaga').offsetWidth, 0, 'the journey line still shows on the card');
    });

    await check('Calm Today: the session, then This week, Habits and Journey rows that open sheets', () => {
        showScreen('app');
        todayMode = null;
        switchTab('today');
        const rows = [...document.querySelectorAll('#todayRows .today-row')];
        equal(rows.map(r => r.id).join(','), 'row_week,row_habits,row_journey', 'three rows');
        const hold = document.getElementById('todayHold');
        assert(hold.hidden && hold.contains(document.getElementById('todayHero')) && hold.contains(document.getElementById('sagaCard')), 'the cards wait off screen');
        // This week: rings, week strip and quests move into the sheet, still drawn
        openTodaySheet('week');
        const sheet = document.getElementById('todaySheet');
        assert(document.getElementById('todayModal').classList.contains('active'), 'the sheet opens');
        assert(sheet.contains(document.getElementById('todayHero')) && sheet.querySelector('.ring-tile'), 'the rings are in the sheet');
        renderToday();
        assert(sheet.contains(document.getElementById('todayHero')) && sheet.querySelector('.ring-tile'), 'a redraw keeps the sheet filled');
        closeTodaySheet();
        assert(hold.contains(document.getElementById('todayHero')) && !sheet.children.length, 'the cards go back on close');
        // Habits: ticking one updates the row's count
        const savedHabits = allData._habits;
        allData._habits = {};
        openTodaySheet('habits');
        assert(sheet.querySelector('.habits-card[open]'), 'habits open in the sheet');
        toggleHabit(1, true);
        closeTodaySheet();
        assert(/^1 (of|sur) /.test(document.querySelector('#row_habits .tr-value').textContent.trim()), `habit count: ${document.querySelector('#row_habits .tr-value').textContent}`);
        allData._habits = savedHabits;
        // Journey: the saga card, and leaving Today closes the sheet
        openTodaySheet('journey');
        assert(sheet.querySelector('.saga-card .road-traveller'), 'the saga card is in the sheet');
        switchTab('progress');
        assert(!document.getElementById('todayModal').classList.contains('active') && hold.contains(document.getElementById('sagaCard')), 'changing tab closes the sheet');
        switchTab('today');
        // Nothing but the session and three rows above the fold on a phone
        const page = document.getElementById('page-today');
        assert(!page.querySelector('.today-tiles:not(#todayHold .today-tiles)'), 'tiles still on the page');
    });

    await check('First visit: a 3-stop tour, then one-time tips that show once each', async () => {
        // Tips stay silent during a tour: close one an earlier check's render may have opened, and stop a late one
        allData._tourDone = todayStr();
        if (tourStep >= 0) endTour();
        showScreen('app');
        todayMode = null;
        switchTab('today');
        tourFull = false;
        equal(tourSteps().map(s => s.id).join(','), 'start,rings,nav', 'short tour stops');
        assert(tourSteps().every(s => document.querySelector(s.target)), 'a short-tour stop has nothing to point at');
        // Workout tips: first set, then effort and rest, each once
        allData._tips = {};
        hideCoachTip();
        queueTip('wo-first');
        await new Promise(r => setTimeout(r, 700));
        equal(tipShowing, 'wo-first', 'first-workout tip not shown');
        assert(document.getElementById('coachTip').classList.contains('show'), 'tip not visible');
        queueTip('wo-first');
        dismissCoachTip();
        queueTip('wo-first');
        await new Promise(r => setTimeout(r, 700));
        assert(tipShowing !== 'wo-first', 'a seen tip came back');
        // Today tips: not before the first workout, at most one per visit
        hideCoachTip();
        todayTipShown = false;
        allData._tourDone = todayStr();
        const real = allWorkoutDates;
        window.allWorkoutDates = () => [];
        todayTip('quests');
        equal(tipQueue.length, 0, 'tip before the first workout');
        window.allWorkoutDates = real;
        todayTip('quests');
        todayTip('restday');
        equal(tipQueue.join(','), 'quests', 'more than one Today tip in a visit');
        hideCoachTip();
        resetTips();
        assert(!tipSeen('wo-first'), 'Show tips again did not reset');
    });

    await check('Sign-in errors from Supabase become plain messages', () => {
        equal(authMessage({ code: 'over_email_send_rate_limit', message: 'email rate limit exceeded' }), 'Too many sign-up or reset emails right now. Please try again in an hour.');
        equal(authMessage({ message: 'email rate limit exceeded' }), 'Too many sign-up or reset emails right now. Please try again in an hour.', 'message-only fallback');
        equal(authMessage({ code: 'invalid_credentials', message: 'Invalid login credentials' }), 'Wrong email or password.');
        equal(authMessage({ code: 'user_already_exists', message: 'User already registered' }), 'An account already exists for this email. Log in instead, or tap "Forgot password?".');
        equal(authMessage({ name: 'AuthRetryableFetchError', message: 'Failed to fetch' }), 'No connection. Check your internet and try again.');
        equal(authMessage({ message: 'something new' }), 'Something went wrong. Please try again in a moment.');
    });

    await check('Habits follow your goal and cardio science is in every program; programs promise no fat loss or muscle', () => {
        const saved = { profile: userProfile, program: currentProgram };
        try {
            // Protein follows bodyweight and goal (80 kg): general health, lifting, dieting
            const protein = { general: '95–130 g protein', muscle: '130–175 g protein', strength: '130–175 g protein', fatloss: '145–190 g protein', recomp: '145–190 g protein' };
            Object.entries(protein).forEach(([goal, grams]) => {
                userProfile = { ...saved.profile, goal, weight: 80 };
                const habits = dailyHabits();
                equal(habits.length, 6, `${goal} habit count`);
                assert(/step goal/.test(habits[0]), `${goal}: steps must come first (auto-ticked)`);
                assert(habits.includes(grams), `${goal}: protein not personalised (${habits[1]})`);
                assert(COACH_SCIENCE.some(sec => sec.goal === goal), `${goal}: no science section`);
                equal(scienceSections()[0].goal, goal, `${goal}: its science section must come first`);
            });
            userProfile = { ...saved.profile, goal: 'recomp', weight: 80 };
            assert(/around maintenance/.test(dailyHabits().join(' ')), 'recomposition habits');
            userProfile = { ...saved.profile, goal: 'fatloss', weight: 80 };
            assert(/under maintenance/.test(dailyHabits().join(' ')), 'fat-loss habits');
            userProfile = { ...saved.profile, goal: 'muscle', weight: 80 };
            assert(/over maintenance/.test(dailyHabits().join(' ')), 'muscle habits');
            showScreen('app');
            Object.keys(PROGRAMS).filter(id => !id.startsWith('custom-')).forEach(id => {
                currentProgram = id;
                todayMode = null;
                switchTab('today');
                assert(document.querySelectorAll('#habitsCard .mobility-item').length === 6, `${id}: no daily habits`);
                const entry = document.querySelector('#cardioEntry .cardio-entry');
                const weekPlanOffDay = weekPlanOf(PROGRAMS[id]) && ['cardio', 'rest'].includes(weekPlanOf(PROGRAMS[id])[new Date().getDay()]);
                if (weekPlanOffDay) return;   // the cardio view is already on screen
                assert(entry, `${id}: no cardio card`);
                entry.click();
                assert(document.querySelector('#cardioView .evidence-card'), `${id}: cardio science missing`);
                assert(document.getElementById('liftView').style.display === 'none', `${id}: lifting still shown`);
                document.querySelector('#cardioView .back-link.top').click();
                assert(document.getElementById('liftView').style.display !== 'none', `${id}: back did not return to lifting`);
            });
            const cards = document.querySelectorAll('#programSelector .program-card:not(.custom-card):not(.build-card)');
            cards.forEach(card => assert(!/lose fat|fat loss|fat-loss|build muscle/i.test(card.textContent), `${card.querySelector('.program-title').textContent} still promises a body result`));
            equal(I18N_PACKS.fr.strings.Anvil, 'Enclume', 'French name for Anvil');
            equal(I18N_PACKS.fr.strings.Wayfarer, 'Sentier', 'French name for Wayfarer');
        } finally {
            userProfile = saved.profile;
            currentProgram = saved.program;
            todayMode = null;
        }
    });

    await check('Odyssey: leagues from everything you do, travel since last visit, landmarks, the journey screen', () => {
        const j = journey();
        equal(j.sources.workouts, allWorkoutDates().length * LEAGUES.workout, 'workout leagues');
        equal(j.total, j.sources.workouts + j.sources.cardio + j.sources.steps + j.sources.habits, 'total');
        equal(j.into, j.total % SAGA_LENGTH, 'leagues into the saga');
        assert(j.toNext > 0 && j.toNext <= 100, 'leagues to the next landmark');
        // Since your last visit
        stepsLoaded = true;
        try { localStorage.setItem(`odyr_leagues_${currentUser.id}`, String(Math.max(0, j.total - 30))); } catch (e) { /* private mode */ }
        showScreen('app');
        switchTab('today');
        const card = document.querySelector('#sagaCard .saga-card');
        assert(card && card.querySelector('.road-traveller'), 'no saga card on Today');
        if (j.total >= 30) assert(/\+30 leagues/.test(card.textContent), `travel since last visit not shown: ${card.textContent}`);
        equal(lastSeenLeagues(), j.total, 'this visit remembered');
        // Landmarks: the first run is quiet, the next one reached gets a moment
        delete allData._landmark;
        momentQueue.length = 0;
        checkLandmarks();
        equal(momentQueue.length, 0, 'first run should be quiet');
        allData._landmark -= 1;
        checkLandmarks();
        assert(momentQueue.length === 1 || document.getElementById('recordMoment').classList.contains('show'), 'no landmark moment');
        momentQueue.length = 0;
        closeRecord();
        // The journey screen
        card.click();
        assert(document.getElementById('odysseyScreen').classList.contains('active'), 'journey screen did not open');
        equal(document.querySelectorAll('#odysseyBody .road-label').length, LANDMARKS.length, 'every landmark named');
        closeOdyssey();
    });

    await check('Saga: no fake travel, the session line, the summary road, rest tales, journal cliffhangers', async () => {
        // Steps arriving after the first draw are not new travel
        const days = {};
        for (let i = 0; i < 20; i++) days[addDays(todayStr(), -i)] = { steps: 10000 };
        const realSteps = stepData;
        stepData = days;
        const full = journey().total;
        rememberLeagues(full);
        stepData = {};
        stepsLoaded = false;
        renderSagaCard();
        equal(lastSeenLeagues(), full, 'an incomplete total lowered the last visit');
        stepData = days;
        stepsLoaded = true;
        renderSagaCard();
        assert(!document.querySelector('#sagaCard .saga-gain'), 'steps arriving late looked like new leagues');
        stepData = realSteps;
        // The workout card says what this session does
        const j = journey();
        assert(sessionSagaLine().includes(LANDMARKS[j.next][0]), 'session line has no next landmark');
        // Summary road
        const html = summarySagaHtml(195, 215);
        assert(/You reached/.test(html) && html.includes(LANDMARKS[2][0]), 'landmark reached not on the summary');
        // Tales: four per stretch, short, one new line per workout, kept across its rests
        equal(REST_TALES.length, 10, 'a tale for every stretch');
        REST_TALES.flat().forEach(t => assert(t.length <= 100 && tr(t).length <= 110, `tale too long: ${t}`));
        equal(JOURNAL_HOOKS.length, JOURNAL.length, 'a cliffhanger per page');
        allData._tales = {};
        activeWorkout = { rows: {}, week: 0, day: 0, startedAt: Date.now() };
        const first = restTale();
        assert(first, 'no tale');
        equal(restTale(), first, 'the tale changed between rests');
        const key = `${j.saga}-${j.stop}`;
        equal(allData._tales[key], 1, 'tale counted once');
        activeWorkout = { rows: {}, week: 0, day: 0, startedAt: Date.now() };
        assert(restTale() !== first, 'the next workout should tell the next line');
        allData._tales[key] = 4;
        activeWorkout = { rows: {}, week: 0, day: 0, startedAt: Date.now() };
        equal(restTale(), '', 'no line once the stretch is told');
        activeWorkout = null;
        // Logging out leaves nothing for the next account
        const kept = { user: currentUser, program: currentProgram, profile: userProfile, data: allData, steps: stepData, loaded: stepsLoaded, hero: heroStepsRequested, crew, crewState };
        stepData = { [todayStr()]: { steps: 9000 } };
        crew = { id: 'someone-elses' };
        crewState = 'ready';
        await signOutAndReset();
        equal(Object.keys(stepData).length, 0, 'steps carried over to the next account');
        equal(crew, null, 'crew carried over to the next account');
        equal(crewState, 'idle', 'crew state not reset');
        currentUser = kept.user; currentProgram = kept.program; userProfile = kept.profile; allData = kept.data;
        stepData = kept.steps; stepsLoaded = kept.loaded; heroStepsRequested = kept.hero; crew = kept.crew; crewState = kept.crewState;
        showScreen('app');
        openJournal(0);
        assert(document.querySelector('#journalBody .journal-hook').textContent.length, 'no cliffhanger on the page');
        closeJournal();
    });

    await check('Saga: Trials from your log, Relics, Crossroads that set the next Trials', () => {
        stepsLoaded = true;
        momentQueue.length = 0;
        const today = todayStr();
        const session = (date, sets = 12) => ({ date, day: 0, week: 0, type: 'workout', minutes: 40, sets });
        // A brand-new account has no Trial yet
        const fixture = allData;
        allData = { _tourDone: today };
        equal(currentTrial(), null, 'a Trial before the first workout');
        // First stretch: what was done today doesn't count, the next workouts do
        allData = { _tourDone: today, _landmark: 0, _sessions: { [currentProgram]: [session(today)] } };
        const first = currentTrial();
        equal(first.name, 'Cold Start', 'first Trial');
        equal(trialProgress(first), 0, 'a workout before the Trial began counted');
        allData._sessions[currentProgram].push(session(today));
        equal(trialProgress(first), 1, 'next workout not counted');
        allData._sessions[currentProgram].push(session(today));
        checkTrials();
        assert(allData._saga.trials[first.key].done, 'Trial not finished');
        assert(momentQueue.length === 1 || document.getElementById('recordMoment').classList.contains('show'), 'no Relic moment');
        momentQueue.length = 0;
        closeRecord();
        checkTrials();
        equal(momentQueue.length, 0, 'the Relic moment came twice');
        assert(/Frost Thorn|Épine/.test(relicsSectionHtml()), 'Relic not in the collection');
        // Crossroads at Mirror Fjord: no Trial until a path is chosen; the path sets it
        allData = { _tourDone: today, _landmark: 3, _sessions: { [currentProgram]: Array.from({ length: 16 }, (_, i) => session(addDays(today, -i - 1))) } };
        equal(journey().stop, 3, 'at Mirror Fjord');
        equal(pendingCrossroad(), 0, 'fork not offered');
        equal(currentTrial(), null, 'a Trial before the choice');
        openCrossroads();
        equal(document.querySelectorAll('#crossroadsBody .cross-path').length, 3, 'three paths');
        choosePath('forest');
        assert(!document.getElementById('crossroadsModal').classList.contains('active'), 'sheet stayed open');
        equal(pendingCrossroad(), null, 'fork still offered');
        const t = currentTrial();
        equal(t.name, 'Deep Roots', 'the Forest sets the Trial');
        equal(t.path, 'forest', 'path kept');
        // Every stretch and path has a Trial and a Relic; Trials stay winnable without cardio or steps
        for (let stop = 0; stop < 10; stop++) ['mountain', 'coast', 'forest'].forEach(p => assert(trialDefinition(stop, p).name && RELICS[stop].rune, `stretch ${stop}`));
        const savedProfile = userProfile;
        userProfile = { ...savedProfile, cardio: 'off' };
        const realSteps = stepData;
        stepData = {};
        ['coast'].forEach(p => [3, 4, 5, 6, 7, 8].forEach(stop => assert(!['cardio', 'steps'].includes(trialDefinition(stop, p).kind), `unwinnable Trial at ${stop}`)));
        userProfile = savedProfile;
        stepData = realSteps;
        // The journey screen shows it all
        openOdyssey();
        assert(document.querySelector('#odysseyBody .trial-row') && document.querySelectorAll('#odysseyBody .relic-cell').length === 10, 'Trials or Relics missing');
        closeOdyssey();
        allData = fixture;
    });

    await check('Sagas II and III, letters, crew expeditions, Your Saga from the log', async () => {
        stepsLoaded = true;
        const today = todayStr();
        const realSteps = stepData;
        stepData = {};
        const session = (daysAgo, extra = {}) => ({ date: addDays(today, -daysAgo), day: 0, week: 0, type: 'workout', minutes: 40, sets: 12, ...extra });
        // Every world is complete, and Saga IV comes back round to the first
        [1, 2, 3].forEach(saga => {
            const w = sagaWorld(saga);
            equal(w.landmarks.length, 11, 'landmarks');
            equal(w.pages.length, 11, 'pages');
            equal(w.hooks.length, 11, 'cliffhangers');
            equal(w.tales.length, 10, 'tales');
            equal(w.relics.length, 10, 'relics');
            equal(w.crossroads.length, 2, 'crossroads');
            w.pages.forEach(t => assert(t.split(/\s+/).length <= 95, 'page too long'));
            w.tales.flat().forEach(t => assert(t.length <= 100 && tr(t).length <= 110, `tale too long: ${t}`));
            w.relics.forEach(r => assert(r.rune, 'relic without a rune'));
        });
        equal(sagaWorld(4).title, sagaWorld(1).title, 'Saga IV starts the worlds again');
        // Saga II: 1,040 leagues puts you on its first stretch, with its own pages and tale
        const fixture = allData;
        allData = { _tourDone: today, _journalRead: [], _sessions: { [currentProgram]: Array.from({ length: 52 }, (_, i) => session(i + 1)) } };
        const j = journey();
        equal(j.saga, 2, 'in Saga II');
        equal(landmarksOf(j.saga)[j.stop][0], 'Salt Harbour', 'first place of Saga II');
        equal(journalUnlocked(0), 11, 'Saga I pages all open');
        equal(journalUnlocked(1), 1, 'Saga II opens page by page');
        equal(journalUnreadCount(), 12, 'unread across sagas');
        openJournal(11);
        assert(allData._journalRead.includes(11), 'Saga II page not marked read');
        assert(/gold tear|larme d’or/.test(document.getElementById('journalBody').textContent), 'wrong page');
        closeJournal();
        activeWorkout = { rows: {}, week: 0, day: 0, startedAt: Date.now() };
        equal(restTale(), sagaWorld(2).tales[0][0], 'tale from Saga II');
        activeWorkout = null;
        openOdyssey();
        assert(document.querySelectorAll('#odysseyBody .journal-sagas button').length === 2, 'no saga switch in the journal');
        closeOdyssey();
        // Your Saga: one chapter per landmark passed, written from the log
        const chapters = sagaChapters();
        equal(chapters.length, Math.floor(j.total / 100), 'a chapter per landmark');
        assert(chapterLines(chapters[0]).length >= 2, 'chapter too short');
        assert(/workouts/.test(chapterLines(chapters[1])[0]), 'chapter ignores the log');
        // Letters: only after a week away, once
        allData = { _tourDone: today, _sessions: { [currentProgram]: [session(3)] } };
        equal(pendingLetter(), null, 'a letter after 3 days');
        allData._sessions[currentProgram] = [session(9)];
        assert(pendingLetter(), 'no letter after 9 days');
        openLetter();
        assert(document.getElementById('letterModal').classList.contains('active'), 'letter did not open');
        closeLetter();
        equal(pendingLetter(), null, 'the same letter came twice');
        // Expedition: same place all week, a moment once when the ship arrives
        const savedCrew = crew;
        momentQueue.length = 0;
        crew = { id: 'c', name: 'Crew', code: 'ABC123', members: [{ user_id: currentUser.id, display_name: 'A', week_start: mondayOf(today), week_leagues: 120, week_workouts: 3 }] };
        checkExpedition();
        assert(allData._expeditions[mondayOf(today)], 'expedition not completed');
        assert(momentQueue.length === 1 || document.getElementById('recordMoment').classList.contains('show'), 'no expedition moment');
        momentQueue.length = 0;
        closeRecord();
        checkExpedition();
        equal(momentQueue.length, 0, 'expedition moment twice');
        crew = savedCrew;
        allData = fixture;
        stepData = realSteps;
    });

    await check('Two sessions of a lift in one week are both kept; after week 12 a new cycle starts by itself', () => {
        const savedData = allData, savedProgram = currentProgram, savedDay = todayDay;
        try {
            // Two sessions in the same week: the first moves to `earlier`, both count
            const first = addSessionToEntry(undefined, { kg: '60', sets: [{ kg: 60, reps: 10 }, { kg: 60, reps: 10 }], date: '2026-11-02', deload: false });
            const second = addSessionToEntry(first, { kg: '62.5', sets: [{ kg: 62.5, reps: 8 }], date: '2026-11-05', deload: false });
            equal(second.earlier.length, 1, 'the first session of the week was lost');
            equal(second.kg, '62.5', 'kg is the week\'s best');
            equal(entrySessions(second).length, 2, 'both sessions listed');
            equal(addSessionToEntry(second, { kg: '50', sets: [{ kg: 50, reps: 5 }], date: '2026-11-05', deload: true }).earlier.length, 1, 'the same day replaces, not stacks');
            assert(!('deload' in first), 'no deload flag on a normal session');
            currentProgram = 'male';
            allData = JSON.parse(JSON.stringify(savedData));
            const ex = PROGRAMS.male.exercises[0];
            allData.male = { [ex.id]: { 0: second } };
            equal(strengthHistory(ex).length, 2, 'the strength line misses a session');
            const counted = loggedMuscleSets('2026-11-01', '2026-11-07', 'male').sets.ch;
            equal(counted, 3, 'both sessions\' sets count for the muscles');
            // Merging two devices that each logged one session of that week keeps both
            const merged = mergeWorkoutData({ male: { [ex.id]: { 0: addSessionToEntry(undefined, { kg: '60', sets: [{ kg: 60, reps: 10 }], date: '2026-11-02' }) } } },
                { male: { [ex.id]: { 0: addSessionToEntry(undefined, { kg: '61', sets: [{ kg: 61, reps: 9 }], date: '2026-11-04' }) } } });
            equal(entrySessions(merged.male[ex.id][0]).length, 2, 'a session logged on the other device was lost');
            // After 12 weeks the next workout opens a new cycle instead of overwriting week 12
            allData._cycleStart = { ...(allData._cycleStart || {}), male: addDays(todayStr(), -90) };
            allData._archive = { ...(allData._archive || {}), male: [] };
            todayDay = 0;
            todayWeek = null;
            activeWorkout = null;
            beginWorkout(null);
            equal(allData._archive.male.length, 1, 'the finished cycle was not archived');
            equal(allData._cycleStart.male, todayStr(), 'the new cycle starts today');
            equal(getCurrentWeek(), 0, 'week 1 of the new cycle');
            assert(!allData.male[ex.id], 'week 12 numbers carried into the new cycle');
            assert(activeWorkout.rows[ex.id][0].kg !== '', 'the first workout of the new cycle opens with empty weights');
            equal(getBestKg(ex.id), 62.5, 'the best ever (and its tier) drops in a new cycle');
            // Another device's copy of the old weeks doesn't come back after the reset
            const remote = { male: { [ex.id]: { 11: { kg: '70', sets: [{ kg: 70, reps: 8 }], date: todayStr() }, 10: '68' } }, _cycleStart: { male: addDays(todayStr(), -90) },
                _archive: { male: [{ ...allData._archive.male[0], end: addDays(todayStr(), 1) }] } };
            const back = mergeWorkoutData(allData, remote);
            assert(!(back.male[ex.id] || {})[11], 'old weeks came back from the other device');
            equal(back._cycleStart.male, todayStr(), 'the old cycle start came back');
            assert(!(back.male[ex.id] || {})[10], 'an old typed value came back');
            equal(back._archive.male.length, 1, 'the same finished cycle was stored twice');
            activeWorkout = null;
            clearTimeout(saveTimer);
        } finally {
            allData = savedData;
            currentProgram = savedProgram;
            todayDay = savedDay;
            activeWorkout = null;
            showScreen('app');
        }
    });

    await check('History: every workout listed; fix a set or delete a workout, and it stays deleted on the other device', () => {
        const savedData = allData, savedProgram = currentProgram;
        try {
            allData = JSON.parse(JSON.stringify(savedData));
            currentProgram = 'male';
            const ex = PROGRAMS.male.exercises.find(e => e.id === 'db-bench');
            const d1 = addDays(todayStr(), -9), d2 = addDays(todayStr(), -2);
            allData.male = { [ex.id]: { 0: addSessionToEntry(addSessionToEntry(undefined,
                { kg: '30', sets: [{ kg: 30, reps: 10 }, { kg: 30, reps: 10 }], date: d1 }),
                { kg: '32', sets: [{ kg: 32, reps: 8 }], date: d2 }) } };
            const s1 = { date: d1, day: 0, week: 0, type: 'workout', minutes: 50, sets: 2, startHour: 18 };
            const s2 = { date: d2, day: 0, week: 0, type: 'workout', minutes: 45, sets: 1, startHour: 7 };
            allData._sessions = { ...(allData._sessions || {}), male: [s1, s2] };
            showScreen('app');
            switchTab('progress');
            equal(document.querySelectorAll('#historyList .hist-row').length, 2, 'workouts not listed');
            assert(document.querySelector('#historyList .hist-row').textContent.includes('45 min'), 'newest first');
            // Fix a number in the older workout (an earlier session of that week)
            openHistory(workoutKey('male', s1));
            assert(document.getElementById('historyModal').classList.contains('active'), 'the workout did not open');
            document.getElementById('hs_0_1_reps').value = '12';
            document.getElementById('hs_0_0_kg').value = '35';
            saveHistoryWorkout();
            const entry = allData.male[ex.id][0];
            equal(entry.earlier[0].sets[1].reps, '12', 'the fixed reps were not saved');
            equal(entry.kg, '35', 'the week\'s best did not follow the fix');
            assert(entry.earlier[0].editedAt, 'a fix is stamped so it wins over an older copy elsewhere');
            // Saving an untouched workout changes nothing
            const snapshot = JSON.stringify(allData.male);
            openHistory(workoutKey('male', s2));
            saveHistoryWorkout();
            equal(JSON.stringify(allData.male), snapshot, 'saving an untouched workout rewrote numbers');
            // Every set at 0 reps: that lift's session goes
            openHistory(workoutKey('male', s2));
            document.getElementById('hs_0_0_reps').value = '0';
            saveHistoryWorkout();
            assert(!allData.male[ex.id][0].earlier && allData.male[ex.id][0].date === d1, 'a lift zeroed out stayed in the log');
            closeHistory();
        } finally {
            allData = savedData;
            currentProgram = savedProgram;
        }
    });

    await check('History: deleting a workout removes it here and from the other device\'s copy', () => {
        const savedData = allData, savedProgram = currentProgram;
        try {
            allData = JSON.parse(JSON.stringify(savedData));
            currentProgram = 'male';
            const ex = PROGRAMS.male.exercises.find(e => e.id === 'db-bench');
            const d1 = addDays(todayStr(), -9), d2 = addDays(todayStr(), -2);
            const week = () => addSessionToEntry(addSessionToEntry(undefined, { kg: '30', sets: [{ kg: 30, reps: 10 }], date: d1 }), { kg: '32', sets: [{ kg: 32, reps: 8 }], date: d2 });
            allData.male = { [ex.id]: { 0: week() } };
            const s1 = { date: d1, day: 0, week: 0, type: 'workout', minutes: 50, sets: 1 };
            const s2 = { date: d2, day: 0, week: 0, type: 'workout', minutes: 45, sets: 1 };
            allData._sessions = { ...(allData._sessions || {}), male: [s1, s2] };
            const remote = JSON.parse(JSON.stringify({ male: allData.male, _sessions: allData._sessions }));
            removeWorkout('male', s2);
            equal(allData._sessions.male.length, 1, 'the session was not removed');
            equal(allData.male[ex.id][0].date, d1, 'the earlier session should lead the week again');
            assert(!allData.male[ex.id][0].earlier, 'the deleted session is still inside the week');
            equal(allData.male[ex.id][0].kg, '30', 'the week\'s best still counts the deleted workout');
            const merged = mergeWorkoutData(allData, remote);
            equal(merged._sessions.male.length, 1, 'the other device brought the deleted workout back');
            equal(entrySessions(merged.male[ex.id][0]).length, 1, 'the other device brought its sets back');
            // A deleted workout from an archived cycle loses its sets there too
            const d3 = addDays(todayStr(), -120);
            const s3 = { date: d3, day: 0, week: 3, type: 'workout', minutes: 40, sets: 1, id: '123' };
            const data = { _sessions: { male: [s3] }, _deletedWorkouts: [workoutKey('male', s3)], male: {},
                _archive: { male: [{ start: addDays(d3, -21), end: addDays(d3, 60), data: { [ex.id]: { 3: { kg: '28', sets: [{ kg: 28, reps: 9 }], date: d3 } } } }] } };
            dropDeletedWorkouts(data);
            equal(data._sessions.male.length, 0, 'the archived workout\'s session stayed');
            assert(!data._archive.male[0].data[ex.id][3], 'the archived workout\'s sets stayed');
            // A redo after a delete has its own id, so the deletion never reaches it
            equal(workoutKey('male', { ...s3, id: '456' }) === workoutKey('male', s3), false, 'two workouts share a deletion key');
        } finally {
            allData = savedData;
            currentProgram = savedProgram;
        }
    });

    await check('One-tap reminders: asked after the first workout, only what was asked for, on real training days', async () => {
        const saved = { profile: userProfile, data: allData, prog: currentProgram, sb, N: window.Notification, offline: offlineMode, plan: lastNudgePlan };
        const fns = ['pushSupported', 'restAlertsOn', 'subscribeToPush', 'isIOS', 'isStandalone', 'isGuest'];
        const real = Object.fromEntries(fns.map(f => [f, window[f]]));
        try {
            localStorage.removeItem(remindNoKey());
            currentProgram = 'male';
            allData = { ...JSON.parse(JSON.stringify(saved.data)), _sessions: {} };
            userProfile = { ...saved.profile };
            delete userProfile.remindAsked; delete userProfile.nudges;
            let alerts = false;
            window.Notification = { permission: 'default' };
            window.pushSupported = () => true;
            window.restAlertsOn = () => alerts;
            window.isGuest = () => false;
            equal(remindState(), null, 'asked before the first workout');
            allData._sessions = { male: [{ date: addDays(todayStr(), -1), day: 0, week: 0, type: 'workout', minutes: 40, sets: 9 }] };
            equal(remindState(), 'ask', 'not asked after the first workout');
            equal(trainingDaysText().split(' · ').length, 3, 'Forge trains three days');
            renderRemindCards();
            assert(document.querySelector('#page-today .remind-card'), 'no card on Today');
            // Blocked: can't be asked. iPhone Safari: install steps; a guest saves first, so the login isn't lost
            window.Notification = { permission: 'denied' };
            equal(remindState(), null, 'asked although notifications are blocked');
            window.pushSupported = () => false; window.isIOS = () => true; window.isStandalone = () => false;
            equal(remindState(), 'install', 'no install steps in iPhone Safari');
            window.isGuest = () => true;
            equal(remindState(), 'save', 'a guest is sent to install without saving first');
            window.isGuest = () => false; window.pushSupported = () => true; window.Notification = { permission: 'default' };
            // Dismissing the system question keeps the card; yes turns on training days only
            window.subscribeToPush = async () => ({ state: 'dismissed' });
            await acceptReminders(null);
            equal(remindState(), 'ask', 'dismissing the question counted as an answer');
            window.subscribeToPush = async () => { alerts = true; return { state: 'on' }; };
            const real2 = window.hasPlannedReminders; window.hasPlannedReminders = async () => false;
            await acceptReminders(null);
            window.hasPlannedReminders = real2;
            clearTimeout(nudgeTimer); clearTimeout(saveTimer);
            const p = nudgePrefs();
            assert(p.workout && !p.streak && !p.steps && !p.move, 'one tap turned on more than training days');
            equal(remindState(), null, 'asked again after yes');
            // Real training days: Mon, Wed, Fri at 8, none in the past, in rotation order
            const rows = [];
            const q = { delete: () => q, eq: () => q, gt: () => q, insert: r => { rows.push(...r); return q; }, then: f => Promise.resolve({ error: null }).then(f) };
            sb = { from: () => q }; offlineMode = false; lastNudgePlan = '';
            await planNudges();
            assert(rows.length >= 2 && rows.length <= 4, `${rows.length} reminders in a week`);
            rows.forEach(r => {
                const at = new Date(r.fire_at);
                equal(r.kind, 'workout', 'kind');
                assert([1, 3, 5].includes(at.getDay()) && at.getHours() === 8 && at > new Date(), `reminder at ${at}`);
            });
            rows.forEach(r => equal(r.title, rows[0].title, 'a reminder names a session Today would not show'));
            // This week's workouts done: none left this week
            const monday = mondayOf(todayStr());
            const before = allData._sessions.male;
            allData._sessions.male = [0, 1, 2].map(i => ({ date: addDays(monday, i), day: i, week: 0, type: 'workout', sets: 9 }));
            rows.length = 0; lastNudgePlan = '';
            await planNudges();
            assert(rows.every(r => new Date(r.fire_at) >= parseDate(addDays(monday, 7))), 'a reminder after the week was done');
            allData._sessions.male = before;
            // Someone who never said yes keeps the single nudge on a program without its own weekdays
            const yes = userProfile;
            userProfile = { ...yes }; delete userProfile.remindAsked;
            rows.length = 0; lastNudgePlan = '';
            await planNudges();
            assert(rows.filter(r => r.kind === 'workout').length <= 1, 'an existing user suddenly gets more reminders');
            userProfile = yes;
            // Logged out and back in (alerts released): asked again; declining there is remembered on this phone only
            alerts = false;
            equal(remindState(), 'ask', 'never asked again after logging back in');
            declineReminders();
            equal(remindState(), null, 'asked again after Not now');
            equal(userProfile.remindAsked, 'yes', 'declining here changed the account\'s answer');
        } finally {
            clearTimeout(saveTimer); clearTimeout(nudgeTimer);
            fns.forEach(f => { window[f] = real[f]; });
            window.Notification = saved.N;
            localStorage.removeItem(remindNoKey());
            userProfile = saved.profile; allData = saved.data; currentProgram = saved.prog; sb = saved.sb; offlineMode = saved.offline; lastNudgePlan = saved.plan;
            showScreen('app');
            renderRemindCards();
        }
    });

    await check('Logging out releases this phone\'s rest alerts; turning them on claims the phone', async () => {
        localStorage.setItem(pushKey(), '1');
        await releasePushOnLogout();
        equal(localStorage.getItem(pushKey()), null, 'the old account still looks subscribed on this phone');
        const src = subscribeToPush.toString();
        assert(src.includes("rpc('claim_push_subscription'"), 'alerts don\'t claim the phone\'s push address');
    });

    await check('Logging out cancels a save queued for the old account', () => {
        const saved = { user: currentUser, prog: currentProgram, profile: userProfile, data: allData, steps: stepData, loaded: stepsLoaded, crew, crewState, cloudAt };
        let fired = false;
        saveTimer = setTimeout(() => { fired = true; }, 5);
        resetAccountState();
        return new Promise(resolve => setTimeout(resolve, 30)).then(() => {
            currentUser = saved.user; currentProgram = saved.prog; userProfile = saved.profile; allData = saved.data;
            stepData = saved.steps; stepsLoaded = saved.loaded; crew = saved.crew; crewState = saved.crewState; cloudAt = saved.cloudAt;
            assert(!fired, 'the old account\'s save still fired');
        });
    });

    await check('Instant start: opens from the phone, then the cloud catches up without losing anything', async () => {
        const saved = { sb, cloudAt, pending: savePending, steps: stepData };
        const mine = { date: todayStr(), day: 0, week: 0, type: 'workout', minutes: 30, sets: 8 };
        const theirs = { date: addDays(todayStr(), -1), day: 1, week: 0, type: 'workout', minutes: 40, sets: 10 };
        let row = { updated_at: 'cloud-2', selected_program: currentProgram, profile: userProfile, workout_data: { _sessions: { [currentProgram]: [theirs] } } };
        const q = { select: () => q, eq: () => q, maybeSingle: async () => ({ data: row, error: null }) };
        try {
            sb = { from: () => q };
            // Nothing changed on the phone: the newer cloud copy simply replaces it
            cloudAt = 'cloud-1';
            savePending = false;
            await refreshFromCloud();
            equal(cloudAt, 'cloud-2', 'cloud version');
            equal(programSessions().length, 1, 'cloud copy not applied');
            // A workout logged on the phone meanwhile survives
            allData = { _sessions: { [currentProgram]: [mine] } };
            cloudAt = 'cloud-1';
            savePending = true;
            clearTimeout(saveTimer);
            await refreshFromCloud();
            clearTimeout(saveTimer);
            equal(programSessions().length, 2, 'a workout was lost in the background refresh');
            // A save already on its way (not "pending" any more) or a change made while the refresh waited: merge, never replace
            allData = { _sessions: { [currentProgram]: [mine] } };
            cloudAt = 'cloud-1';
            savePending = false;
            savesInFlight = 1;
            await refreshFromCloud();
            clearTimeout(saveTimer);
            savesInFlight = 0;
            equal(programSessions().length, 2, 'a save in flight was wiped by the refresh');
            allData = { _sessions: { [currentProgram]: [mine] } };
            cloudAt = 'cloud-1';
            const slowQ = { select: () => slowQ, eq: () => slowQ, maybeSingle: async () => { localEdits++; return { data: row, error: null }; } };
            sb = { from: () => slowQ };
            await refreshFromCloud();
            clearTimeout(saveTimer);
            sb = { from: () => q };
            equal(programSessions().length, 2, 'a change made during the refresh was wiped');
            // Same version: nothing to do
            const before = allData;
            cloudAt = 'cloud-2';
            savePending = false;
            await refreshFromCloud();
            assert(allData === before, 'data replaced although nothing changed');
            // Steps are remembered per account
            localStorage.setItem('wt_steps_restore-test', JSON.stringify({ [todayStr()]: { steps: 4321 } }));
            stepData = {};
            restoreSteps('restore-test');
            equal(stepsOn(todayStr()), 4321, 'steps not restored');
            localStorage.removeItem('wt_steps_restore-test');
        } finally {
            sb = saved.sb;
            cloudAt = saved.cloudAt;
            savePending = saved.pending;
            stepData = saved.steps;
        }
    });

    await check('Your ghost: you four weeks ago, beaten once per workout', () => {
        const ex = PROGRAMS[currentProgram].exercises.find(e => e.thresholds && !isRepsBased(e));
        const old = addDays(todayStr(), -40);
        allData._archive = { [currentProgram]: [{ start: old, end: addDays(old, 7), data: { [ex.id]: { 0: { kg: '20', sets: [{ kg: '20', reps: 8 }], date: old } } } }] };
        const ghost = ghostOf(ex);
        assert(ghost && ghost.date === old, 'ghost should be the workout from 4+ weeks ago');
        activeWorkout = { rows: { [ex.id]: [{ kg: kgToDisplay(30), reps: '8', done: true }] }, week: 0, day: ex.day, startedAt: Date.now() };
        assert(/Your ghost, 4 weeks ago/.test(ghostChipHtml(ex, ex.id)), 'ghost chip');
        checkGhost(ex.id, 0);
        assert(activeWorkout.ghosts && activeWorkout.ghosts[ex.id], 'a heavier set should beat the ghost');
        assert(/You beat your ghost/.test(ghostChipHtml(ex, ex.id)), 'beaten chip');
        activeWorkout = null;
        try { localStorage.removeItem(activeWorkoutKey()); } catch (e) { /* private mode */ }
    });

    await check('Weekly quests: three from your log and goal, progress, completion with XP', () => {
        const monday = mondayOf(todayStr());
        delete metaFor('_quests')[monday];
        const week = questWeek(monday);
        equal(week.list.length, 3, 'three quests');
        assert(week.list.some(q => q.kind === 'train'), 'a training quest');
        assert(week.list.every(q => q.target >= 1 && questLabel(q).length > 5), 'every quest has a target and a label');
        equal(questWeek(monday), week, 'quests stay put for the week');
        // Finish the training quest by lowering its target to what's done
        const train = week.list.find(q => q.kind === 'train');
        train.target = Math.max(1, questProgress(train, monday));
        if (questProgress(train, monday) >= 1) {
            const xpBefore = questXp();
            momentQueue.length = 0;
            checkQuests();
            assert(week.done.train, 'training quest not completed');
            equal(questXp(), xpBefore + QUEST_XP, 'quest XP');
            assert(playerXp(playerStats()).sources.some(([name, v]) => name === 'Quests' && v >= QUEST_XP), 'quests in the XP breakdown');
            momentQueue.length = 0;
        }
        showScreen('app');
        switchTab('today');
        equal(document.querySelectorAll('#questsCard .quest-row').length, 3, 'quests on Today');
    });

    await check('Crews: start one, crewmates, the ship this week, horns (pretend database)', async () => {
        const realFrom = sb.from, realRpc = sb.rpc;
        const db = { crews: [], crew_members: [], crew_horns: [] };
        sb.from = table => {
            const filters = [];
            let op = 'select', payload = null, single = false;
            const q = {
                select: () => q, order: () => q, limit: () => q,
                eq: (k, v) => { filters.push(r => r[k] === v); return q; },
                gt: (k, v) => { filters.push(r => r[k] > v); return q; },
                maybeSingle: () => { single = true; return q; },
                update: p => { op = 'update'; payload = p; return q; },
                delete: () => { op = 'delete'; return q; },
                insert: p => { op = 'insert'; payload = p; return q; },
                then(resolve, reject) {
                    const match = r => filters.every(f => f(r));
                    let data = null;
                    if (op === 'select') { const rows = db[table].filter(match); data = single ? rows[0] || null : rows; }
                    if (op === 'update') db[table].filter(match).forEach(r => Object.assign(r, payload));
                    if (op === 'delete') db[table] = db[table].filter(r => !match(r));
                    if (op === 'insert') db[table].push({ ...payload, at: new Date().toISOString() });
                    return Promise.resolve({ data, error: null }).then(resolve, reject);
                },
            };
            return q;
        };
        sb.rpc = async (name, args) => {
            if (name !== 'create_crew') return { data: null, error: { message: 'no crew with that code' } };
            db.crews.push({ id: 'c1', name: args.crew_name, code: 'A7F3K9' });
            db.crew_members.push({ crew_id: 'c1', user_id: currentUser.id, display_name: args.display, week_start: null, week_leagues: 0, week_workouts: 0 });
            return { data: 'A7F3K9', error: null };
        };
        try {
            crew = null; crewState = 'idle'; crewForm = null;
            await loadCrew();
            openOdyssey();
            assert(document.querySelector('#crewCard .crew-pitch'), 'no invitation to start a crew');
            crewForm = 'create';
            renderCrew();
            document.getElementById('crewName').value = 'Morning Wolves';
            document.getElementById('crewDisplay').value = 'Kev';
            await submitCrew('create');
            assert(crew && crew.code === 'A7F3K9', 'crew not loaded after starting it');
            const monday = mondayOf(todayStr());
            const me = db.crew_members[0];
            equal(me.week_start, monday, 'my week pushed');
            equal(me.week_leagues, leaguesBetween(monday, addDays(monday, 6)), 'my leagues this week');
            // A crewmate whose numbers are from last week: they count as zero this week
            db.crew_members.push({ crew_id: 'c1', user_id: 'u2', display_name: 'Sam', week_start: addDays(monday, -7), week_leagues: 300, week_workouts: 3 });
            crewState = 'idle';
            await loadCrew();
            renderCrew();
            equal(document.querySelectorAll('#crewCard .crew-member').length, 2, 'two members');
            equal(crewShip().goal, 200, 'one landmark per member');
            equal(crewShip().sailed, me.week_leagues, 'last week does not count');
            try { localStorage.removeItem(hornKey('u2')); } catch (e) { /* private mode */ }
            await soundHorn('u2');
            equal(db.crew_horns.length, 1, 'horn sent');
            await soundHorn('u2');
            equal(db.crew_horns.length, 1, 'one horn a day per crewmate');
            assert(/Morning Wolves/.test(crewLineHtml()), 'crew line on the saga card');
            closeOdyssey();
        } finally {
            sb.from = realFrom;
            sb.rpc = realRpc;
            crew = null;
            crewState = 'idle';
        }
    });

    await check('Cardio follows your setting: Off, Light, Standard, High (default from the goal)', () => {
        const saved = userProfile;
        try {
            userProfile = { ...saved, goal: 'muscle', cardio: undefined };
            equal(cardioTarget(), 60, 'muscle goal starts light');
            userProfile = { ...saved, goal: 'fatloss', cardio: undefined };
            equal(cardioTarget(), 150, 'fat loss starts at the WHO 150');
            userProfile = { ...saved, goal: 'fatloss', cardio: 'high' };
            showScreen('app');
            switchTab('today');
            assert(/\/300 min/.test(document.getElementById('todayHero').textContent), 'high target not on the ring');
            userProfile = { ...saved, goal: 'general', cardio: 'off' };
            switchTab('today');
            equal(document.querySelectorAll('#todayHero .rt-fg').length, 2, 'cardio Off: two rings');
            assert(!consistencyScore().parts.some(p => p.key === 'cardio'), 'cardio Off still in the score');
            const monday = mondayOf(todayStr());
            delete metaFor('_quests')[monday];
            assert(!questWeek(monday).list.some(q => q.kind === 'cardio'), 'cardio Off still gets a cardio quest');
            delete metaFor('_quests')[monday];
            todayMode = 'lift';   // on a weekend or off day Today opens on the rest-day card instead
            switchTab('today');
            assert(document.querySelector('#cardioEntry .cardio-entry'), 'cardio stays available when Off');
            todayMode = null;
        } finally {
            userProfile = saved;
        }
    });

    await check('Cardio programs: sessions for every day and week, guided mode, logged as workout and cardio', () => {
        ['horizon', 'tempest', 'firstStride'].forEach(id => {
            const prog = PROGRAMS[id];
            for (let w = 0; w < WEEKS; w++) prog.days.forEach((_, d) => {
                const s = cardioSessionFor(prog, d, w);
                assert(s.blocks.length && s.blocks.every(b => b.sec > 0 && b.zone >= 1 && b.zone <= 5), `${id} day ${d} week ${w + 1}: bad blocks`);
                assert(s.rows.length && s.minutes >= 15 && s.minutes <= 110, `${id} day ${d} week ${w + 1}: ${s.minutes} min`);
            });
        });
        const last = cardioSessionFor(PROGRAMS.firstStride, 0, 11);
        assert(last.blocks.some(b => b.label === 'Run' && b.sec === 30 * 60), 'First Stride should end with a 30-minute run');
        const saved = currentProgram;
        try {
            selectProgram('tempest');
            switchTab('today');
            assert(/Start session/.test(document.getElementById('startWorkoutBtn').textContent), 'start button should start a session');
            equal(document.querySelectorAll('#todayList .today-item').length, cardioSessionFor(PROGRAMS.tempest, todayDay, getCurrentWeek()).rows.length, 'session plan on Today');
            const leagues = journey().total;
            const workouts = workoutSessions().length;
            startCardioSession();
            assert(document.getElementById('cardioScreen').classList.contains('active'), 'guided session did not open');
            assert(document.querySelector('#cardioBody .cr-clock'), 'no countdown');
            toggleCardioPause();
            assert(cardioRun.pausedAt, 'pause');
            toggleCardioPause();
            skipCardioBlock();
            equal(cardioPosition().index, 1, 'skip moves to the next block');
            finishCardioSession(true);
            closeRecord();
            equal(workoutSessions().length, workouts + 1, 'logged as a workout');
            assert(programSessions().some(s => s.type === 'cardio' && s.planned && s.date === todayStr()), 'logged as cardio minutes');
            assert(journey().total >= leagues + LEAGUES.workout, 'leagues for the session');
            assert(!loadCardioRun(), 'session not cleared');
            switchTab('progress');
            equal(document.getElementById('progressList').style.display, 'none', 'no lifts section for a cardio program');
        } finally {
            selectProgram(saved);
        }
    });

    await check('Program menu: Lifting and Cardio tabs, each numbered from 01', () => {
        const saved = currentProgram;
        try {
            programKind = null;
            showScreen('selector');
            equal(programKind, isCardioProgram() ? 'cardio' : 'lifting', 'opens on the kind of program you are on');
            const ids = sel => [...document.querySelectorAll(sel)].map(c => cardProgramId(c));
            const cardioIds = ids('#cardioProgramGrid .program-card');
            assert(cardioIds.length === 3 && cardioIds.every(id => isCardioProgram(PROGRAMS[id])), `cardio tab holds ${cardioIds.join(', ')}`);
            assert(ids('#liftingPrograms .program-card').every(id => !isCardioProgram(PROGRAMS[id])), 'a cardio program under Lifting');
            equal(document.querySelector('#cardioProgramGrid .program-index').textContent, '01', 'cardio numbered from 01');
            document.querySelector('#programKinds [data-kind="cardio"]').click();
            assert(document.getElementById('liftingPrograms').hidden && !document.getElementById('cardioPrograms').hidden, 'cardio tab did not show');
            document.querySelector('#programKinds [data-kind="lifting"]').click();
            assert(!document.getElementById('liftingPrograms').hidden, 'lifting tab did not come back');
        } finally {
            programKind = null;
            currentProgram = saved;
            showScreen('app');
        }
    });

    await check('Skadi: four days of at most five lifts, never to failure on the main glute lifts', () => {
        const prog = PROGRAMS.skadi;
        equal(prog.days.length, 4, 'four days');
        prog.days.forEach((_, d) => assert(prog.exercises.filter(e => e.day === d).length <= 5, `day ${d + 1} has more than 5 exercises`));
        equal(weeklyLiftTarget(prog), 4, 'four lifting days in the week plan');
        const guarded = prog.exercises.filter(e => e.noFailure).map(e => e.name);
        ['Barbell Hip Thrust', 'Romanian Deadlift', 'Bulgarian Split Squat'].forEach(n => assert(guarded.includes(n), `${n} should never go to failure`));
        const saved = currentProgram;
        try {
            selectProgram('skadi');
            const ex = prog.exercises.find(e => e.id === 'sk-thrust-a');
            activeWorkout = { rows: { [ex.id]: [{ kg: '60', reps: '8', done: true }] }, week: 0, day: 0, startedAt: Date.now() };
            document.getElementById('toast').textContent = '';
            rateSet(ex.id, 0, 0);
            assert(/reps in reserve|répétitions en réserve/.test(document.getElementById('toast').textContent), 'no warning for an all-out hip thrust set');
        } finally {
            activeWorkout = null;
            try { localStorage.removeItem(activeWorkoutKey()); } catch (e) { /* private mode */ }
            selectProgram(saved);
        }
    });

    await check('Every lifting program has a week strip; off days are optional cardio or rest, never Walk', () => {
        const saved = { program: currentProgram, profile: userProfile };
        try {
            ['male', 'female', 'maleTotalBody', 'femaleTotalBody', 'fullBody3', 'skadi'].forEach(id => {
                selectProgram(id);
                const plan = weekPlanOf(PROGRAMS[id]);
                assert(plan, `${id}: no week plan`);
                equal(Object.values(plan).filter(p => typeof p === 'number').length, weeklyLiftTarget(PROGRAMS[id]), `${id}: lifting days`);
                renderWeekPlan();
                const strip = document.getElementById('weekPlan').textContent;
                equal(document.querySelectorAll('#weekPlan .wp-day').length, 7, `${id}: seven days`);
                assert(!/Walk/.test(strip), `${id}: still says Walk`);
            });
            assert(!weekPlanOf(PROGRAMS.horizon), 'cardio programs have no lifting week');
            // The rest-day card: cardio offered only when cardio is on
            userProfile = { ...saved.profile, cardio: 'standard' };
            renderRestDay('cardio', false);
            assert(/Optional cardio|Cardio facultatif/.test(document.getElementById('restDay').textContent), 'no optional cardio on a cardio day');
            document.querySelector('#restDay .rest-actions .btn').click();
            equal(todayMode, 'cardio', 'optional cardio did not open the zones');
            todayMode = null;
            userProfile = { ...saved.profile, cardio: 'off' };
            renderRestDay('cardio', false);
            assert(!/Optional cardio|Cardio facultatif/.test(document.getElementById('restDay').textContent), 'cardio Off still offers cardio');
            renderWeekPlan();
            assert(!document.querySelector('#weekPlan .wp-day.optional'), 'cardio Off still shows optional cardio days');
        } finally {
            todayMode = null;
            userProfile = saved.profile;
            selectProgram(saved.program);
        }
    });

    await check('Rewards step by step: quests after 3 workouts, badges after 2 weeks, earlier accounts keep everything', () => {
        const saved = { data: allData };
        const session = (daysAgo) => ({ date: addDays(todayStr(), -daysAgo), day: 0, week: 0, type: 'workout', minutes: 40, sets: 12 });
        try {
            // A brand-new account: nothing yet
            allData = { _tourDone: true };
            showScreen('app');
            switchTab('today');
            equal(document.getElementById('questsCard').innerHTML, '', 'quests before any workout');
            assert(!document.querySelector('#todayHero .hero-score'), 'score still on Today');
            assert(!document.querySelector('.hero-level'), 'level tile still on Today');
            // Two workouts: still no quests; third: quests open and stay open
            allData._sessions = { [currentProgram]: [session(3), session(1)] };
            equal(revealed('quests'), false, 'quests open after 2 workouts');
            allData._sessions[currentProgram].push(session(0));
            equal(revealed('quests'), true, 'quests closed after 3 workouts');
            allData._sessions[currentProgram].pop();
            equal(revealed('quests'), true, 'quests should stay open');
            renderToday();
            assert(document.querySelector('#questsCard .quests-card, #questsCard button, #questsCard div'), 'no quests card once open');
            // Badges: earned quietly, no moment, trophy room says when they open
            momentQueue.length = 0;
            equal(revealed('badges'), false, 'badges open after 3 days');
            assert(nearestBadgeText() === null, 'badge nudge before badges open');
            checkAchievements();
            equal(momentQueue.length, 0, 'badge moment before badges open');
            renderTrophyRoom();
            assert(document.querySelector('#trophyBody .reveal-lock'), 'no lock in the trophy room');
            assert(!document.querySelector('#trophyBody .badge-grid'), 'badge grid before badges open');
            allData._sessions[currentProgram].push(session(15));
            equal(revealed('badges'), true, 'badges closed after 15 days');
            renderTrophyRoom();
            assert(document.querySelector('#trophyBody .badge-grid'), 'no badge grid once open');
            // Someone who trained before v2.3: everything stays
            allData = { _sessions: { [currentProgram]: [session(1)] } };
            assert(revealed('quests') && revealed('badges'), 'an existing account lost quests or badges');
        } finally {
            momentQueue.length = 0;
            allData = saved.data;
            showScreen('app');
            renderToday();
        }
    });

    await check('Two devices: saves merge instead of overwriting a workout logged elsewhere', async () => {
        // The merge rules
        const a = { date: '2026-11-10', type: 'workout', day: 0 };
        const b = { date: '2026-11-09', type: 'workout', day: 1 };
        const merged = mergeWorkoutData(
            { _sessions: { p: [a] }, _bodyweight: [{ date: '2026-11-10', kg: 80 }], _habits: { d: [0, 2] }, _showcase: ['x'],
              p: { lift: { 0: { kg: 50, sets: [{ kg: 50, reps: 8 }], date: '2026-11-03' } } } },
            { _sessions: { p: [b, a] }, _bodyweight: [{ date: '2026-11-10', kg: 81 }, { date: '2026-11-01', kg: 82 }], _habits: { d: [1] }, _showcase: ['y'],
              p: { lift: { 0: { kg: 55, sets: [{ kg: 55, reps: 8 }], date: '2026-11-05' }, 1: '60' } }, _tips: { t: 1 } });
        equal(JSON.stringify(merged._sessions.p), JSON.stringify([b, a]), 'sessions from both devices, by date, no duplicate');
        equal(merged._bodyweight.length, 2, 'one weigh-in per day');
        equal(merged._bodyweight.find(e => e.date === '2026-11-10').kg, 80, 'this device wins the same day');
        equal(JSON.stringify(merged._habits.d), '[0,1,2]', 'habit ticks from both');
        equal(JSON.stringify(merged._showcase), '["x"]', 'other lists: this device wins');
        equal(merged.p.lift[0].date, '2026-11-05', 'the more recent session of a week leads');
        equal(merged.p.lift[0].sets.length, 1, 'sets of two devices never mixed');
        equal(merged.p.lift[0].earlier.length, 1, 'the other device\'s session of that week is kept as an earlier one (v3.7)');
        equal(+merged.p.lift[0].kg, 55, 'the week\'s best');
        equal(merged.p.lift[1], '60', 'weeks only the other device logged are kept');
        equal(merged._tips.t, 1, 'keys only the other device has are kept');

        // A save when another device saved in between: read, merge, then write
        const saved = { sb, data: allData, cloudAt, user: currentUser };
        const remoteSession = { date: addDays(todayStr(), -2), type: 'workout', day: 1, week: 0, minutes: 30, sets: 9 };
        const calls = [];
        const fake = table => {
            const q = { _cols: '' };
            ['eq', 'order', 'limit'].forEach(n => { q[n] = () => q; });
            q.select = cols => { q._cols = cols; return q; };
            q.upsert = row => { calls.push(row); q._upsert = true; return q; };
            q.maybeSingle = async () => q._upsert ? { data: { updated_at: 'after' }, error: null }
                : q._cols === 'updated_at' ? { data: { updated_at: 'other-device' }, error: null }
                : { data: { updated_at: 'other-device', workout_data: { _sessions: { [currentProgram]: [remoteSession] } } }, error: null };
            return q;
        };
        try {
            sb = { from: fake };
            currentUser = currentUser || { id: 'u1' };
            cloudAt = 'mine';
            allData = JSON.parse(JSON.stringify(saved.data));
            const before = programSessions().length;
            assert(await writeToCloud(), 'save failed');
            equal(programSessions().length, before + 1, 'the other device\'s workout was lost');
            assert(calls[0].workout_data._sessions[currentProgram].some(s => s.date === remoteSession.date && s.sets === 9), 'merged log not saved');
            equal(cloudAt, 'after', 'cloud version not remembered');
            // Nobody else saved: no merge read, plain save
            calls.length = 0;
            const head = fake; let reads = 0;
            sb = { from: t => { const q = head(t); const ms = q.maybeSingle; q.maybeSingle = async () => { if (!q._upsert) reads++; const r = await ms(); if (!q._upsert && q._cols === 'updated_at') r.data.updated_at = 'after'; return r; }; return q; } };
            assert(await writeToCloud(), 'second save failed');
            equal(reads, 1, 'read the whole log although nothing changed');
        } finally {
            sb = saved.sb;
            allData = saved.data;
            cloudAt = saved.cloudAt;
            currentUser = saved.user;
        }
    });

    await check('Rest days: the rest card only after recent training, no lift advice on it, charts load on demand', () => {
        const saved = { data: allData, plan: weekPlanOf, mode: todayMode };
        const day = new Date().getDay();
        try {
            weekPlanOf = () => ({ [day]: 'rest' });
            todayMode = null;
            const prog = PROGRAMS[currentProgram];
            allData = JSON.parse(JSON.stringify(saved.data));
            allData._sessions = { [currentProgram]: [{ date: addDays(todayStr(), -1), day: 0, week: 0, type: 'workout', minutes: 40, sets: 12 }] };
            equal(todayOffDay(prog), 'rest', 'trained yesterday: rest card');
            const insight = coachInsight();
            assert(!insight || !/stuck/.test(insight.text), 'lift advice on a rest day');
            allData._sessions[currentProgram][0].date = addDays(todayStr(), -6);
            equal(todayOffDay(prog), null, '6 days off should open on the workout');
            allData._sessions = {};
            equal(todayOffDay(prog), null, 'no rest card before the first workout');
            equal(whenChartReady(() => {}), typeof Chart !== 'undefined', 'whenChartReady with Chart.js loaded');
        } finally {
            weekPlanOf = saved.plan;
            todayMode = saved.mode;
            allData = saved.data;
            renderToday();
        }
    });

    await check('Faster first workout: days in the profile pick the program, no rest day before the first workout, guests', async () => {
        const saved = { program: currentProgram, profile: userProfile, data: allData, user: currentUser };
        try {
            allData = {};
            currentProgram = null;
            userProfile = null;
            currentUser = { id: 'guest-test', is_anonymous: true, email: '' };
            showScreen('profile');
            document.getElementById('profileGender').value = 'female';
            document.getElementById('profileGoal').value = 'recomp';
            document.getElementById('profileAge').value = '29';
            document.getElementById('profileWeight').value = '62';
            document.getElementById('profileHeight').value = '';
            profileDays = null;
            await handleProfileSave(new Event('submit'));
            equal(currentProgram, null, 'saved without days a week');
            setProfileDays('4');
            await handleProfileSave(new Event('submit'));
            equal(currentProgram, 'skadi', 'profile did not start the picked program');
            equal(userProfile.height, null, 'height should be optional');
            assert(document.getElementById('mainApp').classList.contains('active'), 'did not land on Today');
            // Every day is a training day before the first workout, and the pick explains itself
            assert(document.getElementById('liftView').style.display !== 'none', 'workout hidden before the first workout');
            assert(/4/.test(document.getElementById('todayPick').textContent), 'no "picked for" line');
            const near = nearestBadge();
            assert(!near || near.p.value > 0, `${near && near.track.id} is "close" with nothing done`);
            // Guests: no save card before training, one after; Settings offers saving, not a password reset
            equal(document.getElementById('guestCard').innerHTML, '', 'guest card before any workout');
            allData._sessions = { skadi: [{ date: todayStr(), day: 0, week: 0, type: 'workout', minutes: 40, sets: 12 }] };
            renderToday();
            assert(document.querySelector('#guestCard .guest-card'), 'no save card for a guest who trained');
            equal(document.getElementById('todayPick').innerHTML, '', 'pick line after the first workout');
            loadSettingsForm();
            assert(!document.getElementById('guestSaveBtn').hidden, 'Settings hides Save your progress for a guest');
            assert(document.getElementById('resetPasswordBtn').hidden, 'guest sees Reset password');
            currentUser = { id: 'real', email: 'a@b.c' };
            renderGuestCard();
            equal(document.getElementById('guestCard').innerHTML, '', 'save card for a real account');
        } finally {
            currentUser = saved.user;
            allData = saved.data;
            userProfile = saved.profile;
            selectProgram(saved.program);
            showScreen('app');
        }
    });

    await check('First five minutes: our pick, the first quest, the install card, crew invite links', () => {
        const saved = { program: currentProgram, profile: userProfile, data: allData };
        try {
            // Our pick: days a week, sex and goal choose a program
            equal(recommendedProgram('12', 'female'), 'femaleTotalBody', 'woman, 1–2 days');
            equal(recommendedProgram('4', 'female'), 'skadi', 'woman, 4+ days');
            equal(recommendedProgram('3', 'male', 'muscle'), 'male', 'man, 3 days, muscle');
            equal(recommendedProgram('3', 'male', 'general'), 'fullBody3', 'man, 3 days, stay fit');
            // A brand-new account: no program, no workouts
            allData = {};
            currentProgram = null;
            userProfile = { ...saved.profile, gender: 'female', daysPerWeek: undefined };
            showScreen('selector');
            assert(document.querySelector('#programPick .pp-q'), 'no pick for a new account');
            setPickDays('4');
            assert(/Skadi/.test(document.querySelector('#programPick .pp-result').textContent), 'pick not shown after answering');
            document.querySelector('#programPick .pp-result .btn').click();
            equal(currentProgram, 'skadi', 'start button did not choose the pick');
            showScreen('selector');
            equal(document.getElementById('programPick').innerHTML, '', 'pick should go once a program is chosen');
            // The first quest
            const week = questWeek(mondayOf(todayStr()));
            assert(week.list.some(q => q.kind === 'first'), 'no first-workout quest for a new account');
            // Install card: shown when the phone can install, gone once dismissed
            installEvent = { prompt() {}, userChoice: Promise.resolve() };
            try { localStorage.removeItem('odyr_install_dismissed'); } catch (e) { /* private mode */ }
            renderInstallCard();
            assert(document.querySelector('#installCard .install-card'), 'no install card');
            dismissInstall();
            equal(document.getElementById('installCard').innerHTML, '', 'install card not dismissed');
            installEvent = null;
            // Crew invite link: opens the join form with the code
            try { localStorage.setItem('odyr_crew_invite', 'A7F3K9'); } catch (e) { /* private mode */ }
            crew = null; crewState = 'ready';
            openCrewInvite();
            assert(document.getElementById('odysseyScreen').classList.contains('active'), 'invite did not open the journey');
            equal(document.getElementById('crewCode').value, 'A7F3K9', 'invite code not filled in');
            equal(crewInvite(), null, 'invite not cleared');
            closeOdyssey();
        } finally {
            crewState = 'idle'; crewForm = null;
            try { localStorage.removeItem('odyr_install_dismissed'); } catch (e) { /* private mode */ }
            allData = saved.data;
            userProfile = saved.profile;
            selectProgram(saved.program);
        }
    });

    await check('Trust: delete my account calls the server, falls back honestly; export holds everything', async () => {
        const real = { invoke: sb.functions.invoke, prompt: window.prompt, alert: window.alert, confirm: window.confirm, signOut: sb.auth.signOut };
        const calls = [];
        try {
            window.prompt = () => 'DELETE';
            window.alert = () => {};
            sb.auth.signOut = async () => ({ error: null });
            sb.functions.invoke = async (name) => { calls.push(name); return { data: { deleted: true }, error: null }; };
            await handleDeleteAccount();
            equal(calls[0], 'delete-account', 'server function not called');
            equal(currentUser, null, 'not signed out after deleting');
            // Function not deployed: offer to delete the data only, and say the login stays
            loadFixture();
            let asked = '';
            window.confirm = msg => { asked = msg; return false; };
            sb.functions.invoke = async () => ({ data: null, error: { message: 'not found' } });
            await handleDeleteAccount();
            assert(/login would stay|connexion resterait/i.test(asked), 'fallback should say the login stays');
            assert(currentUser, 'cancelling the fallback should keep you signed in');
            // Export: one file with profile, programs, activity and steps
            let blob = null;
            const realCreate = URL.createObjectURL;
            URL.createObjectURL = b => { blob = b; return 'blob:test'; };
            try { exportAllData(); } finally { URL.createObjectURL = realCreate; }
            const file = JSON.parse(await blob.text());
            assert(file.profile && file.programs && file.activity && 'steps' in file && file.account.email, 'export is missing parts');
            assert(Object.keys(file.programs).length, 'export has no program logs');
        } finally {
            sb.functions.invoke = real.invoke; window.prompt = real.prompt; window.alert = real.alert; window.confirm = real.confirm; sb.auth.signOut = real.signOut;
            loadFixture();
            showScreen('app');
        }
    });

    await check("Odyr's journal: a page per landmark reached, read line by line, marked as read", () => {
        equal(JOURNAL.length, LANDMARKS.length, 'one page per landmark');
        JOURNAL.forEach((t, i) => assert(t.split(/\s+/).length <= 95, `page ${i + 1} is too long`));
        delete allData._journalRead;
        const unlocked = journalUnlocked();
        equal(unlocked, Math.min(JOURNAL.length, journey().stop + 1), 'pages unlocked by landmarks');
        showScreen('app');
        switchTab('today');
        assert(/journal/i.test(document.getElementById('sagaCard').textContent), 'no new-page note on the saga card');
        openOdyssey();
        equal(document.querySelectorAll('#odysseyBody .journal-page:not(.sealed)').length, unlocked, 'unlocked pages listed');
        equal(document.querySelectorAll('#odysseyBody .journal-page.sealed').length, JOURNAL.length - unlocked, 'sealed pages listed');
        document.querySelector('#odysseyBody .journal-page:not(.sealed)').click();
        assert(document.getElementById('journalModal').classList.contains('active'), 'page did not open');
        assert(document.querySelectorAll('#journalBody .journal-text span').length > 2, 'text not split into lines');
        closeJournal();
        assert(journalRead().has(0), 'page not marked as read');
        equal(journalUnreadCount(), unlocked - 1, 'unread count');
        closeOdyssey();
    });

    await check('Stall ladder: +1 rep, +1 set, tempo, drop set on isolation only, then a reset', () => {
        const prog = PROGRAMS[currentProgram];
        const iso = prog.exercises.find(e => e.thresholds && !isRepsBased(e) && !isCompound(e) && !e.noFailure && getPrescription(e).repMax);
        const big = prog.exercises.find(e => e.thresholds && !isRepsBased(e) && isCompound(e) && getPrescription(e).repMax);
        assert(iso && big, 'need an isolation and a compound lift');
        const stall = (ex, n) => {
            const p = getPrescription(ex);
            const weeks = {};
            for (let w = 0; w < n; w++) weeks[w] = { kg: '20', sets: Array.from({ length: p.sets }, () => ({ kg: '20', reps: String(p.repMin) })), date: addDays(todayStr(), -7 * (n - w)) };
            progData()[ex.id] = weeks;
            return getProgression(ex);
        };
        equal(stall(iso, 1).label, 'reps', 'one session is not a stall');
        equal(stall(iso, 2).label, '+1 rep', 'second session at the same weight and reps');
        const addSet = stall(iso, 3);
        equal(addSet.label, '+1 set', 'third: add a set');
        assert(addSet.extraSet, 'add-a-set step not flagged');
        equal(stall(iso, 4).label, 'tempo', 'fourth: slower tempo');
        equal(stall(iso, 5).label, 'drop set', 'fifth: drop set on an isolation lift');
        equal(stall(big, 5).label, 'reset', 'a compound lift never gets a drop set');
        const reset = stall(iso, 6);
        equal(reset.label, 'reset', 'then a reset');
        assert(reset.kg < 20 && reset.kg >= 17, `reset weight ${reset.kg}`);
        // "+1 set" really adds a row to the workout
        stall(iso, 3);
        todayDay = iso.day;
        activeWorkout = null;
        beginWorkout(null);
        equal(activeWorkout.rows[iso.id].length, getPrescription(iso).sets + 1, 'extra set not added');
        activeWorkout = null;
        try { localStorage.removeItem(activeWorkoutKey()); } catch (e) { /* private mode */ }
        showScreen('app');
    });

    await check('Coach weights: more reps is progress, breaks follow your usual gap, one cut at a time, light days skipped', () => {
        const savedData = allData, savedProgram = currentProgram, savedDay = todayDay;
        try {
            allData = JSON.parse(JSON.stringify(savedData));
            currentProgram = 'male';
            const ex = PROGRAMS.male.exercises.find(e => e.id === 'db-bench');
            const entry = (kg, reps, daysAgo, extra = {}) => ({ kg: String(kg), sets: [1, 2, 3, 4].map(() => ({ kg, reps })), date: addDays(todayStr(), -daysAgo), ...extra });
            // Double progression (same weight, more reps) is not a stall and triggers no deload
            allData.male = { [ex.id]: { 0: entry(30, 8, 21), 1: entry(30, 9, 14), 2: entry(30, 10, 7) } };
            assert(!isStalled(ex.id), 'more reps at the same weight counted as a stall');
            allData.male = { [ex.id]: { 0: entry(30, 8, 21), 1: entry(30, 8, 14), 2: entry(30, 8, 7) } };
            assert(isStalled(ex.id), 'same weight and reps three times is a stall');
            // A low check-in day is skipped: the next workout builds from the last normal session
            allData.male = { [ex.id]: { 0: entry(30, 10, 14), 1: entry(28, 8, 7, { light: true }) } };
            equal(getLastSetsEntry(ex.id).week, 0, 'a light day became the base for progression');
            // Breaks: a week beyond the usual gap. Forge (3 days) → 9 days; a one-day program (Anvil) → 11
            const sessions = allData._sessions = { ...(allData._sessions || {}) };
            sessions.male = [{ date: addDays(todayStr(), -8), day: 0, week: 0, type: 'workout', sets: 16 }];
            equal(layoffDays(), 0, '8 days off on a 3-day program is not yet a break');
            sessions.male = [{ date: addDays(todayStr(), -9), day: 0, week: 0, type: 'workout', sets: 16 }];
            equal(layoffDays(), 9, '9 days off on a 3-day program is a break');
            currentProgram = 'maleTotalBody';
            sessions.maleTotalBody = [{ date: addDays(todayStr(), -7), day: 0, week: 0, type: 'workout', sets: 16 }];
            equal(layoffDays(), 0, 'training once a week is not a break every week');
            // Cuts never stack: layoff + deload + low check-in = one 15% cut, not 0.9 × 0.85
            currentProgram = 'male';
            sessions.male = [{ date: addDays(todayStr(), -20), day: 0, week: 0, type: 'workout', sets: 16 }];
            allData.male = { [ex.id]: { 0: entry(40, 10, 20) } };
            allData._deload = { male: { start: addDays(todayStr(), -1), until: addDays(todayStr(), 6), reason: 'test' } };
            todayDay = 0;
            todayWeek = null;
            activeWorkout = null;
            beginWorkout({ level: 'low' });
            const kg = parseFloat(activeWorkout.rows[ex.id][0].kg);
            const planned = parseFloat(kgToDisplay(getProgression(ex).kg));
            assert(kg >= Math.floor(planned * 0.85) - 2 && kg < planned, `stacked cuts: ${planned} → ${kg}`);
            activeWorkout = null;
            delete allData._deload;
            // Lighter is always at least one step lighter
            equal(lighterKg(ex, '10', 0.9), '8', 'rounding gave back the same weight');
            equal(lighterKg(ex, '4', 0.9), '4', 'light dumbbells were halved for a "10% lighter" day');
            // A low check-in only marks a lift light when its weight was really cut and lifted below normal
            const low = { readiness: { level: 'low' } };
            assert(lightDay(low, ex, [{ base: '40', kg: '36' }], 36), 'a cut lift lifted lighter is a light day');
            assert(!lightDay(low, ex, [{ base: '40', kg: '36' }], 40), 'typed back up to normal: not light');
            assert(!lightDay(low, PROGRAMS.male.exercises.find(e => isRepsBased(e)), [{}], 10), 'pull-ups are never light');
            assert(!lightDay({ readiness: { level: 'ok' } }, ex, [{ base: '40' }], 36), 'only after a low check-in');
        } finally {
            allData = savedData;
            currentProgram = savedProgram;
            todayDay = savedDay;
            activeWorkout = null;
            try { localStorage.removeItem(activeWorkoutKey()); } catch (e) { /* private mode */ }
            showScreen('app');
        }
    });

    await check('Totals never go backwards: a new cycle keeps XP, all steps load, pop-ups stay calm', async () => {
        const savedData = allData, savedProgram = currentProgram, savedSb = sb, savedSteps = stepData;
        try {
            allData = JSON.parse(JSON.stringify(savedData));
            currentProgram = 'male';
            const ex = PROGRAMS.male.exercises.find(e => e.id === 'db-bench');
            const e = (kg, d) => ({ kg: String(kg), sets: [{ kg, reps: 10 }], date: addDays(todayStr(), -d) });
            allData.male = { [ex.id]: { 0: e(20, 60), 1: e(22, 53), 2: e(24, 46) } };
            allData._archive = { ...(allData._archive || {}), male: [] };
            const before = playerStats();
            archiveCycle('male');
            const after = playerStats();
            equal(after.records, before.records, 'records lost with a new cycle');
            equal(after.tierPoints, before.tierPoints, 'tiers lost with a new cycle');
            equal(Math.round(after.volume), Math.round(before.volume), 'volume lost with a new cycle');
            // A first lift in the new cycle below the old best is not a record
            allData.male[ex.id] = { 0: e(21, 1) };
            equal(playerStats().records, before.records, 'a lift below the old best counted as a record');
            // The week's records match the level's way of counting
            allData.male[ex.id] = { 0: e(26, 0) };
            equal(weekRecords(mondayOf(todayStr())).length, 1, 'a record this week, counted across cycles');
            // Steps load in pages, so history beyond 1,000 days is all there
            const rows = Array.from({ length: 1500 }, (_, i) => ({ date: addDays(todayStr(), -i), steps: 5000 }));
            const pageQ = { _from: 0, select() { return pageQ; }, order() { return pageQ; },
                range(a, b) { pageQ._from = a; pageQ._to = b; return pageQ; },
                then(res) { return Promise.resolve({ data: rows.slice(pageQ._from, pageQ._to + 1), error: null }).then(res); } };
            sb = { from: () => pageQ };
            const { data: all } = await fetchStepPages('date, steps');   // loadSteps itself is stubbed in test mode
            equal(all.length, 1500, 'steps older than 1,000 rows were cut off');
            // One moment at a time; the rest are summed up
            momentQueue.length = 0;
            momentsHidden = 0;
            momentsInRow = 0;
            document.querySelectorAll('.modal-overlay.active').forEach(m => m.classList.remove('active'));
            ['recordMoment', 'celebrate'].forEach(id => document.getElementById(id).classList.remove('show'));
            let shown = 0;
            const fake = () => { shown++; };
            const savedOpen = summaryOpen;
            summaryOpen = true;
            let level = 0;
            for (let i = 0; i < 5; i++) queueMoment(() => fake());
            queueMoment(() => { level++; }, true);   // a level-up or the recap, queued last
            summaryOpen = savedOpen;
            for (let i = 0; i < 5; i++) nextMoment();
            equal(shown, 1, 'more than one pop-up in a row');
            equal(level, 1, 'the level-up (or recap) was dropped by the cap');
            equal(momentsHidden, 0, 'the rest were not summed up');
        } finally {
            allData = savedData;
            currentProgram = savedProgram;
            sb = savedSb;
            stepData = savedSteps;
            momentQueue.length = 0;
        }
    });

    await check('Period check-in: women only, optional, lightens the session and is never saved', () => {
        const saved = userProfile;
        try {
            userProfile = { ...saved, gender: 'female', cycleCheck: false };
            equal(readinessQuestions().length, 3, 'off by default');
            userProfile = { ...saved, gender: 'male', cycleCheck: true };
            equal(readinessQuestions().length, 3, 'never for men');
            userProfile = { ...saved, gender: 'female', cycleCheck: true };
            equal(readinessQuestions().length, 4, 'question missing when on');
            equal(readinessLevel({ sleep: 2, soreness: 2, energy: 2, period: 0 }), 'low', 'strong symptoms lighten the session');
            equal(readinessLevel({ sleep: 2, soreness: 2, energy: 2, period: 1 }), 'normal', 'mild symptoms: no push day');
            equal(readinessLevel({ sleep: 2, soreness: 2, energy: 2, period: 2 }), 'high', 'no symptoms: unchanged');
            assert(scienceSections().some(sec => sec.title === 'Period symptoms'), 'no science section for women');
            activeWorkout = null;
            showScreen('app');
            startWorkout();
            assert(document.getElementById('readinessBody').textContent.includes('Period symptoms'), 'question not in the check-in');
            setReadiness('period', 0);
            confirmReadiness(false);
            equal(activeWorkout.readiness.level, 'low', 'session not lighter');
            assert(!('period' in activeWorkout.readiness), 'period answer was kept with the workout');
            userProfile = { ...saved, gender: 'male' };
            assert(!scienceSections().some(sec => sec.title === 'Period symptoms'), 'period science shown to men');
        } finally {
            userProfile = saved;
            activeWorkout = null;
            try { localStorage.removeItem(activeWorkoutKey()); } catch (e) { /* private mode */ }
            showScreen('app');
        }
    });

    await check('Warm-ups fit each day: every region the day loads is prepared, ramp-up on the first big lift, real plate steps', () => {
        const lifting = Object.entries(PROGRAMS).filter(([, prog]) => !isCardioProgram(prog) && prog.exercises.length);
        lifting.forEach(([id, prog]) => {
            prog.days.forEach((dayName, day) => {
                const exercises = prog.exercises.filter(ex => ex.day === day);
                if (!exercises.length) return;
                const wu = warmupFor(prog, day, exercises);
                wu.regions.forEach(r => assert(wu.drills.some(([, , tag]) => warmupCovers(tag, r)), `${id} ${dayName}: nothing prepares ${r}`));
                assert(wu.drills.length <= 7, `${id} ${dayName}: warm-up too long (${wu.drills.length} drills)`);
                const target = rampTarget(exercises);
                if (exercises.some(ex => isCompound(ex) && !isRepsBased(ex) && !ex.assist)) {
                    assert(isCompound(target), `${id} ${dayName}: ramp-up on ${target.name}, not the first big lift`);
                }
            });
        });
        // Skadi: knee-control items only on leg days, shoulder prep on the arms and shoulders day
        const skadi = PROGRAMS.skadi;
        const names = day => warmupFor(skadi, day).drills.map(([n]) => n);
        assert(!names(1).includes('Banded lateral walk'), 'no glute warm-up before Back & abs');
        assert(names(0).includes('Banded lateral walk'), 'knee control stays on leg days');
        assert(warmupFor(skadi, 3).drills.some(([, , tag]) => warmupCovers(tag, 'push')), 'shoulder prep before Arms & shoulders');
        assert(rampTarget(skadi.exercises.filter(ex => ex.day === 0)).name !== 'Leg Extension', 'the ramp-up is not on leg extensions');
        // Ramp-up sets: lighter than the working weight, rising, on the lift's step, never under the empty bar
        const squat = PROGRAMS.male.exercises.find(ex => ex.id === 'back-squat');
        const ramp = rampSets(squat, 100);
        equal(ramp.map(r => r.kg).join(), '50,70,85', '50 / 70 / 85% of 100 kg');
        ramp.forEach(r => assert(Math.abs(r.kg / 2.5 - Math.round(r.kg / 2.5)) < 1e-9, `${r.kg} is not on a 2.5 kg step`));
        assert(rampSets(squat, 30).every(r => r.kg >= 20 && r.kg < 30), 'a light barbell day starts at the empty bar');
        equal(rampSets(squat, '').length, 0, 'no working weight yet: no numbers made up');
        // A program built by hand or generated gets a warm-up too
        const custom = { days: ['A'], exercises: [{ id: 'x', day: 0, name: 'Barbell Bench Press', unit: 'kg' }] };
        assert(warmupFor(custom, 0).drills.some(([, , tag]) => tag === 'push'), 'custom programs get push prep');
        // Workout mode shows it at the top until Done
        const savedProgram = currentProgram;
        currentProgram = 'male';
        todayDay = 2;
        activeWorkout = null;
        beginWorkout(null);
        assert(document.querySelector('#workoutBody .wo-warmup'), 'the warm-up is at the top of workout mode');
        finishWarmup();
        assert(!document.querySelector('#workoutBody .wo-warmup'), 'Done puts it away');
        activeWorkout = null;
        currentProgram = savedProgram;
        showScreen('app');
        assert(COACH_SCIENCE.some(sec => sec.title === 'Warm-up'), 'How the coach works explains it');
    });

    await check('The rest ring follows the rest, the workout warms set by set, and the horizon follows hour and landmark', () => {
        activeWorkout = null;
        beginWorkout(null);
        const rows = Object.values(activeWorkout.rows).flat();
        rows[0].done = true;
        updateWorkoutClock();
        equal(document.getElementById('workoutScreen').style.getPropertyValue('--ember'), (1 / rows.length).toFixed(3), 'ember');
        startRest(100);
        rest.endAt = Date.now() + 50000;
        tickRest();
        const arc = () => Number(document.getElementById('restRing').style.getPropertyValue('--arc'));
        assert(Math.abs(arc() - 50) < 1, `half way the ring shows ${arc()}`);
        rest.endAt = Date.now() - 10;
        rest.beeped = true;
        tickRest();
        equal(arc(), 100, 'the ring is whole at the end');
        stopRest();
        equal([3, 6, 12, 19, 23].map(h => skyOfHour(h)).join(' '), 'night dawn day dusk night', 'sky');
        assert(horizonSvg(1, 1, 'day') !== horizonSvg(2, 1, 'day'), 'each landmark has its own ridge');
        activeWorkout = null;
        try { localStorage.removeItem(activeWorkoutKey()); } catch (e) { /* private mode */ }
        showScreen('app');
    });

    await check('Program cards rest folded with an emblem; a tap opens one and only Select program chooses it', () => {
        const saved = currentProgram, original = window.selectProgram, chosen = [];
        window.selectProgram = id => chosen.push(id);
        try {
            showScreen('selector');
            const cards = [...document.querySelectorAll('#programSelector .program-card:not(.custom-card):not(.build-card)')];
            cards.forEach(c => assert(c.querySelector('.program-emblem'), `${c.querySelector('.program-title').textContent} has no emblem`));
            const [a, b] = document.querySelectorAll('#forYouGrid .program-card');
            assert(getComputedStyle(a.querySelector('.program-cta')).display === 'none', 'folded card shows its button');
            a.querySelector('.program-head').click();
            assert(a.classList.contains('open') && !chosen.length, 'the header should open, not choose');
            equal(a.querySelector('.program-head').getAttribute('aria-expanded'), 'true', 'says it is open');
            b.querySelector('.program-head').click();
            assert(b.classList.contains('open') && !a.classList.contains('open'), 'one open at a time');
            b.querySelector('.program-cta').click();
            equal(chosen.join(), b.dataset.program, 'Select program chooses its own program');
            b.querySelector('.program-head').click();
            assert(!b.classList.contains('open') && chosen.length === 1, 'the header folds it again');
        } finally {
            window.selectProgram = original;
            currentProgram = saved;
            showScreen('app');
        }
    });

    await check('Small buttons have a finger-sized target (40px or more) beyond what is drawn', () => {
        const target = el => { const r = el.getBoundingClientRect(), c = getComputedStyle(el, '::after');
            return c.content === 'none' || c.position !== 'absolute' ? r.height : r.height - parseFloat(c.top) - parseFloat(c.bottom); };
        activeWorkout = null;
        showScreen('app');
        const small = new Set();
        ['today', 'steps'].forEach(tab => {
            switchTab(tab);
            document.querySelectorAll('.page.active .mw-link, .page.active .bl-step, .page.active .insight-close, .page.active .swap-btn, .page.active .sub-back, .topbar .btn-switch').forEach(el => {
                if (el.offsetWidth && target(el) < 40) small.add(`${el.className} ${Math.round(target(el))}`);
            });
        });
        beginWorkout(null);
        document.querySelectorAll('#workoutBody .wo-card.current .swap-btn').forEach(el => { if (target(el) < 40) small.add(`${el.className} ${Math.round(target(el))}`); });
        activeWorkout = null;
        try { localStorage.removeItem(activeWorkoutKey()); } catch (e) { /* private mode */ }
        showScreen('app');
        switchTab('today');
        equal([...small].join(', '), '', 'too small');
        // A bigger target must not reach into its neighbour: each weigh-in's cross stays in its own row, the library link below the rows
        switchTab('settings');
        renderBodyweight();
        document.querySelectorAll('.bw-row button').forEach(b => {
            const row = b.parentElement.getBoundingClientRect(), r = b.getBoundingClientRect(), c = getComputedStyle(b, '::after');
            assert(r.top + parseFloat(c.top) >= row.top - 0.5 && r.bottom - parseFloat(c.bottom) <= row.bottom + 0.5, 'a delete target leaves its row');
        });
        switchTab('today');
    });

    await check('Calm Settings: five folded rows, each saying what it holds; one opens at a time and every setting is inside', () => {
        switchTab('settings');
        const rows = [...document.querySelectorAll('#page-settings .st-row')];
        equal(rows.length, 5, 'rows');
        rows.forEach(r => { r.open = false; });
        assert(!document.getElementById('settingsGoal').checkVisibility(), 'the goal field shows before its row opens');
        assert(document.getElementById('setSub_you').textContent.includes(tr(GOAL_NAMES[userGoal()])), 'the You row does not name the goal');
        assert(document.getElementById('setSub_exp').textContent.trim(), 'the Experience row says nothing');
        assert(document.getElementById('setSub_account').textContent.trim(), 'the Account row says nothing');
        // Every setting still lives on the page, inside a row
        ['settingsProfileForm', 'bwInput', 'cycleInfo', 'pushActions', 'nudgeSettings', 'soundToggle', 'settingsLang', 'settingsBody', 'resetPasswordBtn'].forEach(id => {
            assert(document.getElementById(id).closest('.st-row'), id + ' is outside the rows');
        });
        assert(document.querySelector('#page-settings .danger-zone').closest('#setRow_account'), 'delete account left Account & data');
        rows[0].open = true;
        assert(document.getElementById('settingsGoal').checkVisibility(), 'the goal field stays hidden in an open row');
        rows.forEach(r => { r.open = false; });
    });

    await check('A guest in a browser tab is told their training can be lost; in the Home Screen app the card stays calm', () => {
        const savedUser = currentUser, mm = window.matchMedia;
        try {
            currentUser = { ...(currentUser || {}), id: currentUser ? currentUser.id : 'guest-test', is_anonymous: true, email: null };
            window.matchMedia = q => ({ matches: false, media: q, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
            renderGuestCard();
            const card = document.querySelector('#guestCard .guest-card');
            assert(card && card.classList.contains('at-risk'), 'no warning in a browser tab');
            assert(/workouts? so far/.test(document.querySelector('#guestCard .guest-count').textContent), 'no workout count');
            window.matchMedia = q => ({ matches: /standalone/.test(q), media: q, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
            renderGuestCard();
            assert(!document.querySelector('#guestCard .at-risk') && document.querySelector('#guestCard .guest-card'), 'the Home Screen app should keep the calm card');
        } finally {
            window.matchMedia = mm;
            currentUser = savedUser;
            renderGuestCard();
        }
    });

    await check('Labels share one style, and big numbers one typeface', () => {
        activeWorkout = null;
        showScreen('app');
        const labels = {}, fonts = new Set();
        ['today', 'progress'].forEach(tab => {
            switchTab(tab);
            document.querySelectorAll('.focus-kicker, .ring-kicker, .rt-label, .saga-kicker, .ce-kicker, .quests-kicker, .ov-kicker').forEach(el => {
                if (!el.offsetWidth) return;
                const c = getComputedStyle(el);
                labels[`${c.fontSize} ${c.letterSpacing} ${c.fontWeight}`] = el.className || el.tagName;
            });
            document.querySelectorAll('.ov-value strong, .sc-value, .ce-text strong, .habits-count').forEach(el => {
                if (el.offsetWidth) fonts.add(getComputedStyle(el).fontFamily + getComputedStyle(el).fontWeight);
            });
        });
        equal(Object.keys(labels).length, 1, JSON.stringify(labels));
        equal(fonts.size, 1, [...fonts].join(' / '));
    });

    await check('Workout mode: gold on the next set to tick, on Finish only when every set is done (full list)', () => {
        localStorage.setItem('odyr_wo_view', 'list');
        activeWorkout = null;
        beginWorkout(null);
        const finish = document.getElementById('woFinish');
        assert(!finish.classList.contains('btn-primary'), 'Finish is gold before any set');
        const card = document.querySelector('.wo-card.current');
        const gold = () => [...card.querySelectorAll('.set-row')].filter(r => r.matches('.wo-card.current .set-row:not(.done):not(.set-row:not(.done) ~ .set-row)'));
        equal(gold().length, 1, 'exactly one next set');
        equal(gold()[0], card.querySelector('.set-row'), 'the first set comes first');
        Object.values(activeWorkout.rows).flat().forEach(r => { r.done = true; r.reps = '8'; });
        updateWorkoutFocus();
        assert(finish.classList.contains('btn-primary'), 'Finish is not gold when every set is done');
        activeWorkout = null;
        try { localStorage.removeItem(activeWorkoutKey()); } catch (e) { /* private mode */ }
        showScreen('app');
        localStorage.removeItem('odyr_wo_view');
    });

    await check('Workout mode: remove a set, skip the rest, or one set of each when short on time (full list)', () => {
        localStorage.setItem('odyr_wo_view', 'list');
        activeWorkout = null;
        beginWorkout(null);
        const exId = Object.keys(activeWorkout.rows)[0];
        const rows = () => activeWorkout.rows[exId];
        const start = rows().length;
        addSet(exId);
        equal(rows().length, start + 1, 'set not added');
        assert(document.querySelector(`#wo_${exId} .wo-remove`), 'no Remove set button');
        removeSet(exId);
        equal(rows().length, start, 'set not removed');
        rows()[rows().length - 1].done = true;
        renderWorkoutCard(exId);
        assert(!document.querySelector(`#wo_${exId} .wo-remove`), 'Remove set shown for a ticked set');
        removeSet(exId);
        equal(rows().length, start, 'a ticked set was removed');
        activeWorkout.rows[exId] = [{ kg: '', reps: '', target: '', done: false }];
        removeSet(exId);
        equal(rows().length, 1, 'the last set was removed');
        // Skip the rest: started exercise keeps only its done sets and counts as finished
        activeWorkout.rows[exId] = [0, 1, 2].map(i => ({ kg: '50', reps: '8', target: '8', done: i === 0 }));
        renderWorkout();
        assert(document.querySelector(`#wo_${exId} .wo-skip`), 'no Skip the rest button');
        skipRestOfSets(exId);
        equal(rows().length, 1, 'skip the rest');
        assert(document.getElementById(`wo_${exId}`).classList.contains('complete'), 'skipped exercise not finished');
        // Short on time: one set of each unfinished exercise
        const ids = Object.keys(activeWorkout.rows);
        ids.slice(1).forEach(id => { while (activeWorkout.rows[id].length < 3) addSet(id); });
        renderWorkout();
        assert(document.querySelector('.wo-short'), 'no Short on time button');
        shortOnTime();
        ids.forEach(id => equal(activeWorkout.rows[id].length, 1, `short on time: ${id}`));
        assert(!document.querySelector('.wo-short'), 'Short on time still offered after trimming');
        activeWorkout = null;
        try { localStorage.removeItem(activeWorkoutKey()); } catch (e) { /* private mode */ }
        showScreen('app');
        localStorage.removeItem('odyr_wo_view');
    });

    await check('Calm workout: one set at a time, Done ticks it and rests, the last set leads to Finish', () => {
        localStorage.removeItem('odyr_wo_view');
        activeWorkout = null;
        beginWorkout(null);
        assert(document.getElementById('workoutScreen').classList.contains('wo-focus'), 'the calm view is the default');
        assert(!document.querySelector('.wo-card'), 'the full list is not drawn');
        const slots = Object.keys(activeWorkout.rows);
        const first = slots[0];
        assert(document.querySelector('.fs-name') && document.getElementById('fsGo'), 'one set with a Done button');
        equal(document.querySelectorAll('.fs-dot').length, activeWorkout.rows[first].length, 'a dot per set');
        // Change the reps with the steppers, then Done
        toggleFocusEdit('reps');
        assert(document.querySelectorAll('.fs-stepbtn').length === 2, 'tapping a number shows − and +');
        const before = parseInt(activeWorkout.rows[first][0].reps || activeWorkout.rows[first][0].target) || 0;
        bumpFocus(1);
        equal(parseInt(activeWorkout.rows[first][0].reps), before + 1, '+ adds a rep');
        focusDone();
        assert(activeWorkout.rows[first][0].done, 'Done ticks the set');
        assert(rest.interval, 'rest starts');
        assert(document.getElementById('fsRestArc') && document.querySelector('.fs-chips'), 'rest fills the screen and asks how it felt');
        rateSet(first, 0, 2);
        equal(activeWorkout.rows[first][0].rir, 2, 'the effort is saved');
        assert(document.querySelector('.fs-chips .on'), 'the chosen effort shows');
        stopRest();
        assert(document.querySelector('.fs-dot.done') && !/Save change|Enregistrer/.test(document.getElementById('fsGo').textContent), 'back to the next set after rest');
        equal(focusTarget().i, 1, 'the second set is next');
        // A finished set can be picked and changed without being ticked again
        focusPick(first, 0);
        assert(/Save change|Enregistrer/.test(document.getElementById('fsGo').textContent), 'a done set offers Save change');
        focusDone();
        equal(focusTarget().i, 1, 'back to the next set');
        // Jump to another exercise from the list
        openFocusList();
        assert(document.querySelectorAll('#focusSheet .fs-item').length === slots.length + 1, 'every exercise is listed, plus the full list');
        focusJump(slots[slots.length - 1]);
        equal(focusTarget().slot, slots[slots.length - 1], 'jumped to the last exercise');
        // The menu: add a set, then everything done leads to Finish
        openFocusMore();
        assert(/Add a set|Ajouter une série/.test(document.getElementById('focusSheet').textContent), 'the menu offers Add a set');
        closeFocusSheet();
        Object.values(activeWorkout.rows).flat().forEach(r => { r.done = true; r.reps = r.reps || '8'; });
        const last = Object.keys(activeWorkout.rows).pop();
        activeWorkout.rows[last][activeWorkout.rows[last].length - 1].done = false;
        activeWorkout.focus = { slot: last, pick: null };
        renderFocus();
        // No reps yet: Done asks for them instead of saving a set that won't count
        const lastRow = activeWorkout.rows[last][activeWorkout.rows[last].length - 1];
        const savedReps = [lastRow.reps, lastRow.target];
        lastRow.reps = ''; lastRow.target = '';
        renderFocus();
        focusDone();
        assert(!lastRow.done && focusEdit === 'reps', 'a set with no reps was ticked');
        [lastRow.reps, lastRow.target] = savedReps;
        lastRow.reps = lastRow.reps || '8';
        let restPushes = 0;
        const realStart = startRest;
        window.startRest = (...args) => { restPushes++; return realStart(...args); };
        focusDone();
        window.startRest = realStart;
        equal(restPushes, 0, 'a rest (and its push) started after the last set');
        assert(!rest.interval, 'no rest after the last set');
        assert(document.querySelector('.fs-end') && document.getElementById('woFinish').classList.contains('btn-primary'), 'Finish comes next');
        assert(document.querySelector('.fs-end .fs-chips'), 'the last set can be rated on the end screen');
        document.querySelector('.fs-end .fs-chips button').click();
        assert(lastRow.rir !== undefined, 'rating the last set saved');
        // Every control in the calm view is finger-sized
        const smallFs = [...document.querySelectorAll('.fs button, .fs-go')].filter(el => el.offsetWidth && el.getBoundingClientRect().height < 40 && getComputedStyle(el, '::after').position !== 'absolute');
        equal(smallFs.map(el => el.className || el.textContent).join(','), '', 'small buttons in the calm workout');
        // Show every set brings back the list, and remembers it
        setWoView('list');
        assert(document.querySelector('.wo-card') && document.querySelector('.wo-view-switch'), 'the full list, with a way back');
        setWoView('focus');
        assert(document.querySelector('.fs'), 'back to one set');
        activeWorkout = null;
        try { localStorage.removeItem(activeWorkoutKey()); } catch (e) { /* private mode */ }
        localStorage.removeItem('odyr_wo_view');
        showScreen('app');
    });

    await check('Big moments can be shared: a record, a level-up and a landmark open a share card', () => {
        const opened = [];
        const real = window.openShareCard;
        window.openShareCard = card => opened.push(card);
        try {
            const ex = PROGRAMS[currentProgram].exercises.find(e => e.thresholds && !isRepsBased(e));
            momentQueue.length = 0;
            showRecord(ex, 60, 50);
            nextMoment();
            assert(!document.getElementById('recordShare').hidden, 'no Share button on a record');
            shareMoment();
            equal(opened[0].file, 'odyr-record', 'record card');
            assert(opened[0].stats.length === 4 && opened[0].title, 'record card content');
            showLevelMoment(playerXp(playerStats()));
            shareMoment();
            equal(opened[1].file, 'odyr-level', 'level card');
            delete allData._landmark;
            checkLandmarks();
            allData._landmark -= 1;
            momentQueue.length = 0;
            checkLandmarks();
            nextMoment();
            shareMoment();
            assert(opened.some(c => c.file === 'odyr-landmark' || c.file === 'odyr-level'), 'landmark card');
            // Every card really draws (the share sheet stand-in above doesn't)
            opened.forEach(card => {
                const canvas = drawShareCard(card);
                assert(canvas && canvas.width === 1080 && canvas.height === 1920, `${card.file} did not draw`);
            });
            // A moment without a card has no Share button
            showMoment({ kicker: 'Quest complete', valueHtml: '+75', unit: 'XP', name: 'Test', sub: '' });
            assert(document.getElementById('recordShare').hidden, 'Share shown without a card');
            closeRecord();
        } finally {
            window.openShareCard = real;
            momentQueue.length = 0;
        }
    });

    await check('One reaction per tap: a record shows on the rest screen only, no pop-up, no XP float', () => {
        momentQueue.length = 0;
        closeRecord();
        localStorage.setItem('odyr_wo_view', 'focus');
        try {
            beginWorkout(null);
            const slot = Object.keys(activeWorkout.rows).find(k => { const e = workoutExercise(k); return e && !e.assist && !isRepsBased(e) && getBestKg(e.id) !== null; });
            assert(slot, 'the fixture needs a lift with a best in today\'s workout');
            const best = getBestKg(workoutExercise(slot).id);
            const rows = activeWorkout.rows[slot];
            rows[0].kg = kgToDisplay(best + 10); rows[0].reps = '8';
            activeWorkout.focus = { slot, pick: null };
            activeWorkout.lastSet = { slot, i: 0 };
            toggleSetDone(slot, 0);
            equal(momentQueue.length, 0, 'a record queued a pop-up mid-workout');
            assert(!document.getElementById('recordMoment').classList.contains('show'), 'the record pop-up showed mid-workout');
            assert(!document.querySelector('.xp-float'), 'an XP float rose');
            const news = document.querySelector('#workoutBody .fs-news.is-record');
            assert(news && /New record|Nouveau record/.test(news.textContent), 'the rest screen does not name the record');
            assert(activeWorkout.records && activeWorkout.records[slot], 'the record was not kept for the summary');
        } finally {
            stopRest();
            activeWorkout = null;
            try { localStorage.removeItem(activeWorkoutKey()); } catch (e) { /* private mode */ }
            localStorage.removeItem('odyr_wo_view');
            showScreen('app');
        }
    });

    // ── Pro waitlist ──
    await check('Joining the Pro waitlist saves one row per user', async () => {
        window.__sbCalls.length = 0;
        userProfile.pro = undefined;
        startPro();
        toggleProInterest('coach');
        setProPrice('8');
        await joinPro();
        const call = window.__sbCalls.find(c => c.table === 'pro_waitlist');
        assert(call, 'pro_waitlist was written');
        equal(call.options && call.options.onConflict, 'user_id', 'conflict column');
        equal(call.row.price, '8', 'price answer');
        assert(call.row.interests.includes('coach'), 'interest answer');
        assert(userProfile.pro && userProfile.pro.joined, 'joined date kept in the profile');
    });

    // ── Opening quotes ──
    await check('Opening quotes: every language has all of them, none too long', () => {
        Object.entries(window.I18N_PACKS || {}).forEach(([code, pack]) => equal(pack.quotes.length, QUOTES.length, `${code} quote count`));
        const words = q => (Array.isArray(q) ? q[0] : q).split(/\s+/).length;
        QUOTES.forEach((q, i) => assert(words(q) <= 15, `English quote ${i} has ${words(q)} words`));
        Object.entries(window.I18N_PACKS || {}).forEach(([code, pack]) =>
            pack.quotes.forEach((q, i) => assert(words(q) <= 15, `${code} quote ${i} has ${words(q)} words`)));
    });

    // ── Language (only when opened with &lang=fr) ──
    if (PACK) {
        await check('Tier pop-ups show the translated tier name', () => {
            const ex = PROGRAMS[currentProgram].exercises.find(e => e.thresholds);
            celebrateTier(ex, 6);
            const title = document.getElementById('celebrateTitle').textContent;
            equal(title, tr(tierName(6)).toUpperCase(), 'tier title');
            assert(!/^GOD(DESS)?$/.test(title), `still English: ${title}`);
            document.getElementById('celebrate').classList.remove('show');
        });

        await check('Lift chart: axis title and tooltip are in French', () => {
            if (typeof Chart === 'undefined') return;
            showScreen('app');
            switchTab('progress');
            const ex = dayLifts().find(e => !isRepsBased(e) && strengthHistory(e).some(p => p.kg));
            assert(ex, 'no weighted lift with history in the fixture');
            selectProgressExercise(ex.id);
            progressChart.update();
            const title = progressChart.options.scales.y.title.text;
            assert(/^1RM estimé/.test(title), `axis title still English: ${title}`);
            const point = strengthHistory(ex).findIndex(p => p.kg);
            const item = { parsed: { y: 60 }, dataIndex: point, dataset: progressChart.data.datasets[0] };
            const callbacks = progressChart.options.plugins.tooltip.callbacks;
            const label = callbacks.label(item), after = callbacks.afterLabel(item);
            assert(/1RM estimé/.test(label), `tooltip still English: ${label}`);
            assert(/^Soulevé/.test(after), `tooltip still English: ${after}`);
        });

        await check('Translation: plain text, patterns and values', () => {
            equal(tr('Settings'), 'Réglages', 'exact text');
            equal(tr('3 sets · 47 min'), '3 séries · 47 min', 'pattern with numbers');
            equal(tr('Top 50%'), 'Top 50 %', 'French spacing before %');
        });

        await check('Translation never changes its own output (no loops)', () => {
            Object.keys(PACK.strings).forEach(key => {
                const sample = key.replace(/\{#?\}/g, '7');
                const once = tr(sample);
                equal(tr(once), once, `"${sample}"`);
            });
        });

        await check('Every screen is fully translated', () => {
            I18N.missing.clear();
            ['today', 'steps', 'progress', 'settings'].forEach(t => switchTab(t));
            document.getElementById('liftLogWrap').open = true;
            renderStepsSetup(true);
            openTrophyRoom(); openBadge(badgeTracks()[0].id); closeBadge(); closeTrophyRoom();
            openRecap(); closeRecap(); openScience(); closeScience(); openGenerator(); closeGenerator();
            PROGRAMS.fullBody3.exercises.forEach(e => openGuide(e.id)); closeGuide();
            switchTab('settings'); startPro(); cancelPro();
            openExerciseLibrary('ch'); setPickerEquipment('db'); closePicker(); openLibraryGuide('Hammer Curl'); closeGuide();
            LIBRARY.forEach(([name]) => tr(name));
            return new Promise(resolve => setTimeout(resolve, 50)).then(() => {
                const keep = new Set(['Workout Steps', 'XP', 'bpm', 'Odyr', 'ODYR', 'test@example.com']);
                Object.values(PROGRAMS).forEach(p => keep.add(p.name));
                COACH_SCIENCE.forEach(s => s.refs.forEach(([cite, title]) => { keep.add(cite); keep.add(title); }));
                const left = [...I18N.missing].filter(t => !keep.has(t) && !/\d/.test(t) && !/^([A-Z]|[IVX]+|kg\+?|\+kg|.+:)$/.test(t));
                assert(!left.length, `untranslated: ${left.slice(0, 8).join(' | ')}`);
            });
        });
    }

    // ── Report ──
    const failed = results.filter(r => !r.ok);
    window.__testResults = { passed: results.length - failed.length, failed: failed.length, results };
    document.title = failed.length ? `TESTS FAILED (${failed.length})` : `TESTS PASSED (${results.length})`;
    const panel = document.createElement('div');
    panel.setAttribute('data-no-i18n', '');
    panel.style.cssText = 'position:fixed;left:8px;right:8px;bottom:8px;z-index:9999;max-height:45vh;overflow:auto;padding:12px 14px;border-radius:12px;background:#000;color:#f0e8d8;font:12px/1.5 ui-monospace,monospace;box-shadow:0 10px 40px rgba(0,0,0,.6)';
    panel.innerHTML = `<strong style="color:${failed.length ? '#e8734a' : '#7fd9a8'}">${document.title}</strong>` +
        results.map(r => `<div>${r.ok ? '✓' : '✗'} ${r.name}${r.ok ? '' : `<br><span style="color:#e8734a">${r.error.replace(/</g, '&lt;')}</span>`}</div>`).join('');
    document.body.appendChild(panel);
    console.log(document.title, JSON.stringify(failed));
})();
