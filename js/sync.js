// ════════════════════════════════════════════
//  CLOUD DATA SYNC (+ offline copy on the phone)
// ════════════════════════════════════════════

const isIndexKey = key => /^\d+$/.test(key);

// Old format kept one flat object keyed by exercise *index*: { "0": { "0": "52.5" } }.
// Move it under the program it was entered in, keyed by exercise id.
function migrateWorkoutData(raw, programId) {
    const keys = Object.keys(raw);
    if (!keys.some(isIndexKey)) return { data: raw, migrated: false };

    const result = {};
    keys.filter(k => !isIndexKey(k)).forEach(k => { result[k] = raw[k]; });

    const legacy = {};
    keys.filter(isIndexKey).forEach(k => { legacy[k] = raw[k]; });
    if (programId) {
        result[programId] = Object.assign(indexDataToIds(legacy, programId), result[programId]);
    } else {
        // Can't tell which program it came from; keep it rather than lose it
        result._legacy = legacy;
    }
    return { data: result, migrated: true };
}

function indexDataToIds(indexData, programId) {
    const byId = {};
    PROGRAMS[programId].exercises.forEach((ex, i) => {
        if (indexData[i]) byId[ex.id] = indexData[i];
    });
    return byId;
}

// ── Two devices, one log: if the cloud changed since this device last saw it (another phone, a tablet,
// a second tab), the two copies are merged before saving instead of one overwriting the other.
// Lists of things that happened are combined (workouts, weigh-ins, finished cycles, badge history, habit
// ticks); a logged lift for a week is kept whole, the more recent one winning; anything else: this device wins.
// cloudAt = the cloud's updated_at this device last read or wrote; equal means nobody else saved in between.
let cloudAt = null;
const UNION_LISTS = new Set(['_sessions', '_bodyweight', '_archive', '_badgeLog', '_habits', '_deletedWorkouts']);
const isPlainObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);

// A workout's identity, for deletions that must hold across devices (v4.1): its own id (from v4.1 on), else
// program, date, day and start hour for older workouts
function workoutKey(program, s) {
    return s.id ? `${program}|${s.id}` : `${program}|${s.date}|${s.day}|${s.startHour !== undefined ? s.startHour : ''}`;
}

// Workouts deleted on either device stay deleted: their sessions, and their sets in every cycle (current and
// archived) under that day's exercises. When another kept workout shares the date and day, the sets are left alone
// (they can't be told apart). A cardio program's planned zone minutes of that date go with it.
function dropDeletedWorkouts(data) {
    const gone = new Set(Array.isArray(data._deletedWorkouts) ? data._deletedWorkouts : []);
    if (!gone.size || !isPlainObject(data._sessions)) return data;
    Object.keys(data._sessions).forEach(program => {
        const list = data._sessions[program];
        if (!Array.isArray(list)) return;
        const removed = list.filter(s => s && s.type === 'workout' && gone.has(workoutKey(program, s)));
        if (!removed.length) return;
        const kept = list.filter(s => !removed.includes(s));
        const prog = PROGRAMS[program];
        const cardioProgram = prog && prog.type === 'cardio';
        const clear = removed.filter(r => !kept.some(k => k && k.type === 'workout' && k.date === r.date && k.day === r.day));
        data._sessions[program] = kept.filter(s => !(cardioProgram && s && s.type === 'cardio' && s.planned && clear.some(r => r.date === s.date)));
        if (!prog || !clear.length) return;
        const logs = [data[program], ...((isPlainObject(data._archive) && data._archive[program]) || []).map(c => c && c.data)].filter(isPlainObject);
        clear.forEach(r => logs.forEach(log => Object.keys(log).forEach(exId => {
            const ex = prog.exercises.find(e => e.id === exId.split('~')[0]);
            if (!ex || ex.day !== r.day || !isPlainObject(log[exId])) return;
            Object.keys(log[exId]).forEach(week => {
                const entry = log[exId][week];
                if (!isPlainObject(entry)) return;
                [entry, ...(entry.earlier || [])].filter(e => e && e.date === r.date).forEach(e => removeSessionFromLog(log, exId, week, e, ex));
            });
        })));
    });
    return data;
}

function mergeWorkoutData(local, remote) {
    const merged = mergeValues(local, remote, []);
    if (!isPlainObject(local) || !isPlainObject(remote) || !isPlainObject(merged)) return merged;
    // A new cycle on one side: that side's log of the program is the truth, taken whole (the other side's copy of
    // the old weeks, typed values included, must not come back). Both sides started one on different days: the
    // earlier one holds more of the new cycle.
    const lr = local._cycleReset || {}, rr = remote._cycleReset || {};
    new Set([...Object.keys(lr), ...Object.keys(rr)]).forEach(prog => {
        if (lr[prog] === rr[prog]) return;
        const side = !rr[prog] ? local : !lr[prog] ? remote : lr[prog] <= rr[prog] ? local : remote;
        merged[prog] = side[prog] || {};
        merged._cycleStart = { ...(merged._cycleStart || {}) };
        if ((side._cycleStart || {})[prog]) merged._cycleStart[prog] = side._cycleStart[prog];
        merged._cycleReset = { ...(merged._cycleReset || {}), [prog]: side._cycleReset[prog] };
    });
    dropDeletedWorkouts(merged);
    // The same finished cycle archived on both devices is kept once
    if (isPlainObject(merged._archive)) Object.keys(merged._archive).forEach(prog => {
        const list = merged._archive[prog];
        if (!Array.isArray(list)) return;
        const seen = new Set();
        merged._archive[prog] = list.filter(c => { const key = c && c.start; if (!key) return true; if (seen.has(key)) return false; seen.add(key); return true; });
    });
    return merged;
}

function mergeValues(local, remote, path) {
    if (local === undefined) return remote;
    if (remote === undefined) return local;
    if (Array.isArray(local) && Array.isArray(remote)) {
        if (!UNION_LISTS.has(path[0])) return local;
        // Weigh-ins: one per day (this device's wins); everything else: same content = same entry
        const id = path[0] === '_bodyweight' ? (e => e && e.date) : (e => JSON.stringify(e));
        const seen = new Set(local.map(id));
        const extra = remote.filter(e => !seen.has(id(e)));
        if (!extra.length) return local;
        const all = local.concat(extra);
        if (all.every(e => isPlainObject(e) && typeof e.date === 'string')) all.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
        else if (all.every(e => typeof e === 'number')) all.sort((a, b) => a - b);
        return all;
    }
    if (isPlainObject(local) && isPlainObject(remote)) {
        // One week's entry of a lift ({ kg, sets, date }) is one thing: never mix the sets of two devices
        if ('sets' in local || 'kg' in local || 'sets' in remote || 'kg' in remote) {
            // The later session leads; the same day on both sides: the copy fixed in History more recently (`editedAt`)
            const stamp = e => (e && e.editedAt) || 0;
            const newer = remote.date && local.date && (remote.date > local.date || (remote.date === local.date && stamp(remote) > stamp(local))) ? remote : local;
            const older = newer === local ? remote : local;
            // Two sessions of the same week logged on two devices: keep both (the older one goes into `earlier`)
            const known = new Set(entrySessions(newer).map(e => e && e.date));
            const missing = entrySessions(older).filter(e => e && typeof e === 'object' && e.date && !known.has(e.date) && entrySets(e));
            const otherByDate = new Map(entrySessions(older).filter(e => e && e.date).map(e => [e.date, e]));
            const fresher = (newer.earlier || []).map(e => {
                const o = e && otherByDate.get(e.date);
                if (!o || stamp(o) <= stamp(e)) return e;
                const { earlier: _, ...copy } = o;
                return copy;
            });
            if (!missing.length && fresher.every((e, i) => e === newer.earlier[i])) return newer;
            const earlier = [...fresher, ...missing.map(({ earlier: _, ...e }) => e)]
                .sort((a, b) => (a.date < b.date ? -1 : 1)).slice(-6);
            // The week's best covers the other device's session too
            const kgs = [newer, ...earlier].map(e => parseFloat(entryKg(e))).filter(n => !isNaN(n));
            return { ...newer, ...(earlier.length ? { earlier } : {}), ...(kgs.length ? { kg: String(Math.max(...kgs)) } : {}) };
        }
        const out = { ...remote };
        Object.keys(local).forEach(key => { out[key] = mergeValues(local[key], remote[key], path.concat(key)); });
        return out;
    }
    return local;
}

// The phone keeps its own copy so the app opens and saves at the gym without signal.
// `dirty` means it holds changes the cloud hasn't received yet.
const CACHE_PREFIX = 'wt_cache_';

function writeLocalCache(dirty) {
    if (!currentUser) return;
    try {
        const { id, email, created_at, is_anonymous } = currentUser;
        localStorage.setItem(CACHE_PREFIX + id, JSON.stringify({
            user: { id, email, created_at, is_anonymous }, allData, userProfile, currentProgram, dirty, savedAt: Date.now(), cloudAt
        }));
        localStorage.setItem('wt_last_user', id);
    } catch (e) { /* storage full or blocked: the cloud copy still works */ }
}

function readLocalCache(userId) {
    try {
        return JSON.parse(localStorage.getItem(CACHE_PREFIX + userId));
    } catch (e) {
        return null;
    }
}

function clearLocalCache(userId) {
    try {
        localStorage.removeItem(CACHE_PREFIX + userId);
        localStorage.removeItem(`wt_steps_${userId}`);
        localStorage.removeItem('wt_last_user');
    } catch (e) { /* ignore */ }
}

function applyCache(cache) {
    allData = cache.allData || {};
    userProfile = cache.userProfile || null;
    registerCustomPrograms();
    currentProgram = PROGRAMS[cache.currentProgram] ? cache.currentProgram : null;
}

function enterOfflineFromCache() {
    let cache = null;
    try { cache = readLocalCache(localStorage.getItem('wt_last_user')); } catch (e) { /* ignore */ }
    if (!cache || !cache.user) return false;
    currentUser = cache.user;
    applyCache(cache);
    savePending = !!cache.dirty;
    offlineMode = true;
    routeAfterLogin();
    setSaveStatus('offline');
    return true;
}

// ── Instant start: a returning user sees Today from this phone's copy, without waiting for the network ──
function quickStartFromCache() {
    // A password-reset link and the automated checks take the normal route
    if (/[?&]test\b/.test(location.search) || /access_token|type=recovery/.test(location.hash) || recoveryMode) return false;
    let cache = null;
    try { cache = readLocalCache(localStorage.getItem('wt_last_user')); } catch (e) { /* private mode */ }
    if (!cache || !cache.user || !cache.userProfile || !cache.userProfile.age || !cache.userProfile.weight) return false;
    currentUser = cache.user;
    applyCache(cache);
    if (!currentProgram) {
        resetAccountState();
        return false;
    }
    cloudAt = cache.cloudAt || null;
    savePending = !!cache.dirty;
    restoreSteps(currentUser.id);
    routeAfterLogin();
    return true;
}

// Bring in what changed in the cloud, without interrupting whatever is on screen
async function refreshFromCloud() {
    const editsAtStart = localEdits;
    let row, error;
    try {
        ({ data: row, error } = await sb.from('user_data').select('*').eq('user_id', currentUser.id).maybeSingle());
    } catch (e) {
        error = e;
    }
    if (error) {
        console.warn('Background refresh failed:', error);
        offlineMode = true;
        setSaveStatus('offline');
        return;
    }
    offlineMode = false;
    if (!row) {
        scheduleSave();
        return;
    }
    if (row.updated_at === cloudAt) {
        if (savePending) scheduleSave();
        else setSaveStatus('saved');
        return;
    }
    const remote = migrateWorkoutData(row.workout_data || {}, currentProgram).data;
    // Changes on this phone not yet in the cloud: waiting, being sent right now, or made while this refresh was out.
    // Replacing them with the older cloud copy would lose them (and the next save would write that loss to the cloud).
    if (savePending || activeWorkout || savesInFlight || localEdits !== editsAtStart) {
        // Changes on this phone since the last save: keep both sides
        allData = mergeWorkoutData(allData, remote);
        cloudAt = row.updated_at;
        // Reminder choices made on another device hold when this phone's copy has none (its save would drop them)
        ['nudges', 'remindAsked'].forEach(key => {
            if (userProfile && row.profile && row.profile[key] !== undefined && userProfile[key] === undefined) userProfile = { ...userProfile, [key]: row.profile[key] };
        });
        registerCustomPrograms();
        scheduleSave();
    } else {
        allData = remote;
        cloudAt = row.updated_at;
        registerCustomPrograms(remote._customPrograms);
        if (row.profile && Object.keys(row.profile).length) userProfile = row.profile;
        if (PROGRAMS[row.selected_program]) currentProgram = row.selected_program;
        writeLocalCache(false);
        setSaveStatus('saved');
    }
    if (!activeWorkout && !(document.activeElement && document.activeElement.matches('input, textarea, select'))
        && document.getElementById('mainApp').classList.contains('active')) refreshAllViews();
}

async function loadUserData() {
    if (!currentUser) return false;
    const cache = readLocalCache(currentUser.id);

    let row, error;
    try {
        ({ data: row, error } = await sb
            .from('user_data')
            .select('*')
            .eq('user_id', currentUser.id)
            .maybeSingle());
    } catch (e) {
        error = e;
    }

    if (error) {
        console.error('Load error:', error);
        if (!cache) return false;
        // No signal: carry on with the copy on this phone, sync later
        applyCache(cache);
        savePending = !!cache.dirty;
        offlineMode = true;
        return true;
    }
    offlineMode = false;

    // Changes made offline on this phone that never reached the cloud: keep them. If the cloud also moved on
    // meanwhile (trained on another device), merge both rather than dropping either side's workouts.
    if (cache && cache.dirty) {
        applyCache(cache);
        if (row && row.updated_at !== cache.cloudAt) {
            registerCustomPrograms(row.workout_data && row.workout_data._customPrograms);
            allData = mergeWorkoutData(allData, migrateWorkoutData(row.workout_data || {}, currentProgram).data);
            registerCustomPrograms();
        }
        cloudAt = row ? row.updated_at : null;
        scheduleSave();
        return true;
    }
    cloudAt = row ? row.updated_at : null;

    // First login: no row yet
    if (!row) {
        currentProgram = null;
        userProfile = null;
        allData = {};
        return true;
    }

    registerCustomPrograms(row.workout_data && row.workout_data._customPrograms);
    currentProgram = PROGRAMS[row.selected_program] ? row.selected_program : null;
    userProfile = row.profile && Object.keys(row.profile).length ? row.profile : null;
    if (userProfile && userProfile.lang !== LANG) {
        userProfile = { ...userProfile, lang: LANG };
        scheduleSave();
    }

    const { data, migrated } = migrateWorkoutData(row.workout_data || {}, currentProgram);
    allData = data;
    if (migrated) scheduleSave();
    else writeLocalCache(false);
    return true;
}

// Saves are debounced while typing and run one at a time, so the newest data always lands last
const SAVE_DELAY_MS = 800;
let saveTimer = null;
let savePending = false;
let saveChain = Promise.resolve(true);
let savesInFlight = 0;   // saves started and not finished
let localEdits = 0;      // counts every local change, so a refresh can tell if anything changed while it waited

function scheduleSave() {
    localEdits++;
    savePending = true;
    writeLocalCache(true);
    setSaveStatus('pending');
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveToCloud, SAVE_DELAY_MS);
}

// Save now if anything is waiting; resolves to false if the save failed
async function flushSave() {
    if (!savePending) return saveChain;
    return saveToCloud();
}

function saveToCloud() {
    clearTimeout(saveTimer);
    savePending = false;
    localEdits++;
    savesInFlight++;
    writeLocalCache(true);
    const done = result => { savesInFlight = Math.max(0, savesInFlight - 1); return result; };
    const uid = currentUser && currentUser.id;   // the account this save belongs to, fixed when it is queued
    const write = () => writeToCloud(uid);
    saveChain = saveChain.then(write, write).then(done, () => done(false));
    return saveChain;
}

function isNetworkError(error) {
    return !navigator.onLine || /fetch|network|load failed/i.test(String(error && (error.message || error)));
}

async function writeToCloud(forUser) {
    if (!currentUser || (forUser && currentUser.id !== forUser)) return false;
    setSaveStatus('saving');

    let error, saved;
    try {
        // Did another device save since we last synced? Then fold its changes in first (a tiny read when not)
        const uid = currentUser.id;
        // The account changed while this save waited (log out, another login): never write one account's data to another
        const sameAccount = () => !!currentUser && currentUser.id === uid;
        const { data: head, error: headError } = await sb.from('user_data').select('updated_at').eq('user_id', uid).maybeSingle();
        if (!sameAccount()) return false;
        if (headError) throw headError;
        if (head && head.updated_at && head.updated_at !== cloudAt) {
            const { data: remote, error: remoteError } = await sb.from('user_data').select('workout_data, updated_at').eq('user_id', currentUser.id).maybeSingle();
            if (remoteError) throw remoteError;
            if (!sameAccount()) return false;
            if (remote && remote.workout_data) {
                allData = mergeWorkoutData(allData, remote.workout_data);
                registerCustomPrograms();
                if (!activeWorkout && !(document.activeElement && document.activeElement.matches('input, textarea, select'))) refreshAllViews();
            }
        }
        if (!sameAccount()) return false;
        ({ data: saved, error } = await sb
            .from('user_data')
            .upsert({
                user_id: uid,
                selected_program: currentProgram,
                workout_data: allData,
                profile: userProfile,
                updated_at: new Date().toISOString()
            }, { onConflict: 'user_id' })
            .select('updated_at')
            .maybeSingle());
    } catch (e) {
        error = e; // network failure
    }
    if (!error && saved && saved.updated_at) cloudAt = saved.updated_at;

    if (error) {
        console.error('Save error:', error);
        savePending = true;
        if (isNetworkError(error)) {
            // Safe on the phone; retried when the connection comes back
            setSaveStatus('offline');
        } else {
            setSaveStatus('error');
            showToast('Cloud save failed — tap Save to retry');
        }
        return false;
    }
    offlineMode = false;
    writeLocalCache(savePending);
    setSaveStatus(savePending ? 'pending' : 'saved');
    return true;
}

function setSaveStatus(state) {
    const s = document.getElementById('saveStatus');
    const labels = { pending: 'Editing', saving: 'Saving', saved: 'Saved', error: 'Not saved', offline: 'Offline · on phone' };
    s.textContent = labels[state];
    s.className = `save-status ${state}`;
}

// Back online: refresh the login if it expired while offline, then push what was saved on the phone
window.addEventListener('online', async () => {
    if (!sb || !currentUser) return;
    if (offlineMode) {
        const { data: { session } } = await sb.auth.getSession();
        if (!session) {
            showToast('Back online — log in again to sync your workouts');
            return;
        }
    }
    flushSave();
});
