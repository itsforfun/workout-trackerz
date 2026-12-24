# CLAUDE.md — Odyr (formerly "Workout Tracker", briefly "Odyra") — handoff for Claude Code

> Claude Code reads this file automatically. It is the single source of truth for this project.
> Read it fully before changing code. Older long-form docs live in `docs/` (some details there are outdated — this file wins).

---

## 1. The goal

Build a **real multi-user workout-tracking app** that:

1. Lets anyone **sign up / log in** (email + password).
2. Asks for **body metrics** (gender, age, weight kg, height cm) on first login.
3. Shows a **program selection menu** with 4 programs (2 male, 2 female).
4. Gives each user a **12-week tracker per program**, with data stored **per user AND per program** in the cloud.
   - Data from one program must **never** appear in another program, even if an exercise has the same name.
5. Ranks each lift into **strength tiers** personalized to the user's bodyweight (gamification).
6. Works on phone and desktop, from any device, via a public URL.
7. Long term: become an installable app (PWA first, maybe native later). Visual direction for that is in `reference/design-inspiration/` (clean dark iOS workout app: "Today's workout", exercise list with sets×reps, progression badges like "+2kg / reps / sets", big "Start workout" button).

**Owner constraints:** wants $0 hosting. Netlify was rejected (credits ran out). Target host is **GitHub Pages** (Vercel / Cloudflare Pages are acceptable alternatives). Owner works mostly from an iPhone, is not a professional developer — explain steps plainly.

---

## 2. Current state (Oct 2026)

- **App files (since v1.38):** `index.html` holds the markup only; styles are in `css/app.css` and code in `js/*.js` (see section 27). No build step: GitHub Pages serves the files as they are.
- **Backend:** Supabase (auth + Postgres). Table created with `supabase-setup.sql`.
- **Deployed (2026-10-27):** https://itsforfun.github.io/workout-trackerz/ — GitHub Pages from `main` / root of the public repo `itsforfun/workout-trackerz`. Pushing to `main` redeploys in ~1 min. GitHub CLI is at `~/.local/bin/gh` (signed in as itsforfun). `reference/` is git-ignored (private screenshots / paid program photos).
- Previously (before Oct 27 2026): It was only ever tested inside the Claude mobile app's file preview, which showed `Uncaught Error: Script error.` (see `reference/debug-screenshots/`). It has never been confirmed working in a real browser.
- **Libraries via CDN:** `@supabase/supabase-js@2.118.0` (jsDelivr, pinned since v2.1), Chart.js 4.4.1 (cdnjs, loaded on demand since v2.1), Google Fonts (Bebas Neue, DM Mono, Playfair Display).

### Supabase config
- Project URL: `https://hcwbcxhblfjpdlkwykez.supabase.co` (project "kevinwandji55@gmail.com's Project", org "kind", free plan)
- Publishable key (safe in frontend, already in `index.html`): `sb_publishable_mEe_5g2UITyp5O-F9YRhRg_wTQWuOtf`
- The original project (`nwmquradhhvfnanfmyjd`) no longer exists (DNS NXDOMAIN on 2026-10-27); the app was switched to the project above.
- Auth → URL Configuration: Site URL and Redirect URL set to `https://itsforfun.github.io/workout-trackerz/`. Email confirmation is OFF since 2026-11-02 (verified: `mailer_autoconfirm: true`), because the built-in sender allows only a few emails an hour; sign-up logs straight in. Password-reset emails still use the built-in sender (same limit) until custom SMTP (e.g. Brevo) is set up.
- The secret key the owner pasted in the old chat belonged to the deleted project, so it is dead. Never put a secret key in this repo.
- `user_data` table + RLS created in the new project via `supabase-setup.sql` (verified 2026-10-27: anon read returns `[]`).
- Unknown: whether the owner re-ran the SQL after the `profile` column was added. If the table is missing the column run:
  `ALTER TABLE user_data ADD COLUMN IF NOT EXISTS profile JSONB DEFAULT '{}'::jsonb;`

---

## 3. KNOWN BUGS — fix these first (in this order)

> **Status (2026-10-27):** Bugs 1-5 and the cleanup items below are fixed in `index.html`, except the Progress tab (roadmap step 3).
> Verified locally against a stubbed Supabase client (no script errors, per-program data, legacy migration, debounced upsert with `onConflict`, Switch Program, escaping, phone-width layout). Not yet verified against the real Supabase project or on GitHub Pages.
> Decisions made: tier scaling uses the **program's** reference lifter (95 kg male programs / 65 kg female programs), converted to the user's sex since v1.58 (section 43); units `reps/+kg` and `kg+` are not scaled. Legacy flat data with no selected program is kept under `workout_data._legacy`.

### Bug 1 — Probable real cause of "Script error": global name collision
The CDN build of supabase-js defines a global `supabase`. `index.html` then declares `let supabase;` at the top level of a classic script (line ~588). A top-level `let` that collides with an existing global binding throws `SyntaxError: Identifier 'supabase' has already been declared`, which kills the whole script. Cross-origin previews report it only as "Script error."
**Fix:** rename the client variable everywhere, e.g. `let sb = window.supabase.createClient(URL, KEY);` and replace all `supabase.auth…` / `supabase.from…` calls with `sb.…`. Remove the 100 ms `setTimeout` hack — scripts load in order, so the library is ready.

### Bug 2 — Workout data is NOT separated per program (violates the core requirement)
`loadUserData()` loads one `workout_data` object, and exercises are keyed by **array index** (`data[ei][week]`). Switching from Beast Mode to Hourglass Goddess shows Beast Mode numbers under Goddess exercises.
**Fix:** store `workout_data` as `{ [programId]: { [exerciseId]: { [week]: value } } }`. Give every exercise a stable string `id` (e.g. `"db-bench"`) instead of using array indices. Migrate any existing flat data into the user's current program.

### Bug 3 — "Switch Program" sends you straight back to the same program
`switchProgram()` reloads the page, then `loadUserData()` sees `selected_program` and auto-calls `selectProgram()` again. This was reported as broken 4+ times in the chat.
**Fix:** no reload. Set `currentProgram = null`, save `selected_program: null`, hide main app, show selector. Navigation should be driven by one `showScreen(name)` function instead of the mix of classes and inline styles now in the file.

### Bug 4 — Upsert may create duplicate-key errors
`id` is the primary key; `user_id` is UNIQUE. `.upsert({...})` must pass `{ onConflict: 'user_id' }`.

### Bug 5 — Saves on every keystroke + toast spam
`onInput` calls `saveToCloud()` on every key and shows "Saved to cloud!" each time. **Fix:** debounce (~800 ms), show a quiet status indicator, toast only on error.

### Other cleanup
- First-login flow: after signup, if `user_data` row doesn't exist, `loadUserData` errors silently (`.single()` on 0 rows). Use `.maybeSingle()`.
- Profile is saved before program choice, so `saveToCloud` writes `selected_program: null` — fine, but make it explicit.
- `handleDeleteAccount` only deletes the row; real auth-user deletion needs a Supabase Edge Function. Keep the message honest.
- "Progress" tab is a placeholder. Chart.js is loaded but unused in this file (an earlier standalone version had full per-exercise charts with start/best/progress stats and tier bars — rebuild that here).
- Password reset `redirectTo: window.location.origin` drops the GitHub Pages sub-path; use `location.origin + location.pathname`. Also add the deployed URL to Supabase → Auth → URL Configuration.
- Add a visible "Forgot password?" link on the login form.
- Escape any user-entered text inserted with `innerHTML`.

---

## 4. The four programs (source of truth)

Sets×reps, rest. Base tier thresholds (kg) are listed as `[Beginner, Novice, Intermediate, Advanced, Elite, God/Goddess]` for the reference bodyweight (95 kg male, 65 kg female).

### 4.1 "9-5 Beast Mode" — Male, Push/Pull/Legs, 3 days (from `reference/program-photos/IMG_1803-1804`)
| Day | Exercise | Prescription | Unit | Thresholds |
|---|---|---|---|---|
| Push (~60 min) | DB Bench Press | 4×8-10, 2-3 min | kg/DB | 20,28,36,46,56,66 |
| | Seated DB Shoulder Press (superset w/ #5) | 4×8-10, 2 min | kg/DB | 18,26,34,44,54,66 |
| | DB Incline Press | 3×10-12, 2 min | kg/DB | 18,26,34,44,54,64 |
| | Lying Cable Lateral Raise | 3×12-15, 1.5 min | kg/side | 5,8,12,16,22,30 |
| | Cable Overhead Tri Ext | 3×12, 1.5 min | kg | 18,25,34,44,56,70 |
| Pull (~55 min) | Pull-Ups | 4×8-10, 2-3 min | reps/+kg | 5,8,12,20,30,45 |
| | DB Incline Row (superset w/ #4) | 4×10-12, 2 min | kg/DB | 20,28,36,44,54,64 |
| | Cable Straight-Arm Pulldown | 3×12-15, 1.5 min | kg | 15,22,30,40,52,65 |
| | Seated DB Incline Curl | 3×10-12, 1.5 min | kg/DB | 8,12,16,20,26,32 |
| | Leg Extension | 3×10, 2 min | kg | 40,60,80,100,125,150 |
| Legs (~65 min) | Barbell Back Squat / Leg Press | 4×8-10, 3 min | kg | 80,115,155,195,240,285 |
| | Barbell RDL | 4×8-12, 2-3 min | kg | 60,90,120,155,195,235 |
| | Lying Leg Curl | 4×10-12, 2 min | kg | 30,45,60,78,96,115 |
| | Barbell Hip Thrust | 4×10, 2 min | kg | 60,100,140,180,220,260 |
| | Single-Leg Calf Raise | 3×12-15, 1.5 min | kg/DB | 16,24,32,42,54,70 |
| | Cable Crunch | 3×12, 1 min | kg | 15,22,30,40,52,65 |

Optional mobility (IMG_1801-1802), 20 min on off-days, 2-3 rounds, 30-45 s each:
- Post-Push: Shoulder CARs (3/arm), Lying Cable Lateral Raise hold (30 s light), Pec doorway stretch (30 s/side), Child's pose flow (8 breaths)
- Post-Pull: Thread-the-needle (30 s/side), 90/90 hip switch (5/side), Seated spinal twist (30 s/side), Wall angels (10)
- Post-Legs: Cossack squats (6/side), Ankle dorsiflexion rocks (10/side), Pigeon pose (30 s/side), Hip flexor lunge stretch (30 s/side)

### 4.2 "Hourglass Goddess" — Female, A/B/C rolling split (from "The Hourglass Aspect 3.0: 12-Week…", IMG_1511-1516)
Rolling schedule: do A → B → C → A… in order, regardless of weekday.

| Workout | Exercise | Prescription | Form note | Thresholds |
|---|---|---|---|---|
| A — Glute Max & Quads | KAS Glute Bridge | 3×8-12, 2-4 min | Full hip extension, pause at top | 30,50,70,95,120,145 |
| | RDLs | 2×8-12, 3-4 min | Push hips back, slight knee bend | 35,55,75,100,130,160 |
| | Hack Squat | 3×8-10, 3-4 min | Feet low, shoulder width | 50,75,105,140,180,220 |
| | Leg Extension | 3×8-10, 2-4 min | Pause at top | 25,40,55,72,90,110 |
| | Hyperextensions | 3×8-10, 2-3 min | Tuck chin, hips into pad (added kg) | 0,5,12,20,30,42 |
| | Standing Calf Raises | 3×8-10, 2-3 min | Pause top & bottom | 40,60,85,115,145,180 |
| B — Upper (Width & Shape) | Lat Pulldown – wide | 3×8-10, 2-3 min | Full stretch, hands over bar | 25,38,52,68,86,105 |
| | Barbell Row | 3×8-10, 2-4 min | Elbows flare, pull to lower chest | 25,38,52,68,88,108 |
| | Cable Lateral Raise | 3×8-12, 2-3 min | Pause at top (kg/side) | 3,5,8,12,16,22 |
| | Seated Shoulder Press | 2×8-12, 2-3 min | Slight elbow flare (kg/DB) | 8,12,18,24,32,40 |
| | Chest Press Machine | 3×8-10, 2-3 min | Stretch at bottom (kg/side) | 15,22,32,42,54,68 |
| | Arm Isolation* | 3×10-12, 2-3 min | *Alternate weekly: Cable Curls / Tricep Pressdown | 10,15,22,30,38,48 |
| C — Glute Med, Hams & Stability | Reverse Lunge | 3×8-12, 2-3 min | Slight forward lean, slow (kg/DB) | 8,14,20,28,38,48 |
| | Quad Biased Leg Press | 3×8-12, 2-3 min | Feet low, shoulder width | 60,95,135,180,230,285 |
| | Seated Leg Curl | 3×8-10, 2-3 min | Pause at bottom | 20,32,45,60,76,94 |
| | Glute Medius Kickback | 3×10-12, 2-3 min | Kick out at 45° | 8,14,20,28,36,46 |
| | Seated Cable High Row | 2×8-12, 2-3 min | Straight bar, wide grip, elbows flare | 25,38,52,68,86,105 |
| | Standing Calf Raises | 3×10-12, 2-3 min | Pause top & bottom | 40,60,85,115,145,180 |

### 4.3 "Beast Mode Total Body" — Male, 1 full-body day, for 1-2×/week
Built from 4.1 for a basic gym (barbell, dumbbells, cable/pulley, lat pulldown, leg extension, bench). 6 exercises, ~50-55 min.
Barbell Back Squat 3×6-8 3 min [80,115,155,195,240,285] · Barbell Bench Press 3×6-8 3 min [60,85,110,140,170,200] · Barbell Row (bent-over) 3×8-10 2-3 min [50,70,95,120,150,180] · Barbell RDL 3×8-10 2-3 min [60,90,120,155,195,235] · Barbell Overhead Press 3×6-8 2 min [40,55,72,92,112,132] · Pull-Ups 3×AMRAP 2 min [5,8,12,20,30,45]

### 4.4 "Goddess Total Body" — Female, 1 full-body day, for 1-2×/week
Built from 4.2, same basic-gym constraint. 6 exercises, ~50-55 min.
Barbell Hip Thrust 3×8-10 3 min [60,100,140,180,220,260] · Barbell RDL 3×10-12 2-3 min [35,55,75,100,130,160] · DB Goblet Squat 3×10-12 2 min [16,24,32,42,54,68] · Lat Pulldown (wide) 3×10-12 2 min [25,38,52,68,86,105] · DB Shoulder Press 3×10-12 2 min [8,12,18,24,32,40] · Barbell Row 3×10-12 2 min [25,38,52,68,88,108]

### 4.5 "3-Day Full Body" — id `fullBody3` (added 2026-10-27)
Source spec: `reference/3-day-full-body-spec.md` — **local only, git-ignored** (it holds personal health details; never commit it). Joint-friendly fat-loss full body: Mon A / Wed B / Fri C lifting, Tue/Thu easy cardio, weekend walks. Male thresholds (approximate, chosen to match the other programs).
Program-level fields only this program uses: `coachRules` (stall → hold weight +1 rep; ≥7 days off → prefill 10% lighter; effort banner), `weekPlan`, `warmup`, `habits` (saved in `workout_data._habits[date]`), `powerUnlockKg` (240 lb). Exercise fields: `per` ('side'/'leg'), `repLabel` ('m' for the carry), `upgrade` ({week, to}), `depthRule` (rack pull). Swaps marked `assist` (assisted pull-up) treat less weight as progress. The spec's supplement/medication notes are deliberately not in the app.

Design principles agreed in the chat: compounds first, 6-12 reps, 2-4 min rest on compounds, ~4-6 exercises per full-body session (the owner rejected a 9-exercise version as too long).

---

## 5. Tier system

| Tier | Name | Color | Icon | ~% of lifters |
|---|---|---|---|---|
| 0 | Untested | #6d5e4d | ◌ | — |
| 1 | Beginner | #7ab3d4 | ◎ | ~50% |
| 2 | Novice | #5fbc7a | ● | ~30% |
| 3 | Intermediate | #d4a843 | ◈ | ~15% |
| 4 | Advanced | #e8734a | ★ | ~7% |
| 5 | Elite | #c45fc4 | ⬡ | ~2% |
| 6 | God (male) / Goddess (female) | #e8d44a | 👑 | <0.5% |

A user's tier for an exercise = highest threshold met by their **best** logged value across the 12 weeks.

**Personalization (allometric scaling):** `threshold_user = threshold_base × (bodyweight / baseWeight)^0.67`, baseWeight 95 kg male / 65 kg female, rounded to 0.1 kg. Thresholds and baselines are approximations from Symmetric Strength / ExRx / NSCA-style data — not scientifically validated per exercise; keep them in one config object so they're easy to tune. Don't scale "reps" units (pull-ups) or "added kg" units the same way — decide a rule.

---

## 6. Data model

```sql
user_data (
  id uuid pk default gen_random_uuid(),
  user_id uuid unique not null references auth.users on delete cascade,
  selected_program text,            -- 'male' | 'female' | 'maleTotalBody' | 'femaleTotalBody' | null
  workout_data jsonb default '{}',  -- TARGET: { programId: { exerciseId: { "0".."11": "52.5" } } }
  profile jsonb default '{}',       -- { gender, age, weight, height }
  created_at, updated_at timestamptz
)
-- RLS on; select/insert/update/delete policies: auth.uid() = user_id
```
Future: if the JSON blob gets large, move to normalized tables (`workout_logs`, `bodyweight_logs`).

**Current `workout_data` shape (Oct 27 2026, documented at the top of the `<script>` in `index.html`):**
- `[programId][exerciseId][week]` = a string (weight only, older data) **or** `{ kg, sets:[{kg,reps}], date }` from workout mode. Pull-ups (`reps/+kg`) track **reps** as the value; `set.kg` is added weight.
- `_sessions[programId]` = `[{ date, day, week, type:'workout'|'mobility', minutes, sets }]` (rotation, streaks)
- `_cycleStart[programId]` = date week 1 began; `_archive[programId]` = finished cycles `[{start,end,data}]`
- `_bodyweight` = `[{date, kg}]`; latest entry becomes `profile.weight`. `profile.units` = `'kg'|'lb'` (display only; storage is always kg).
- The phone keeps an offline copy in `localStorage` (`wt_cache_<userId>`, plus `wt_active_workout_<userId>` for an in-progress workout). `sw.js` caches the app shell + CDN libs.

## 7b. Design system (Oct 27 2026 — owner asked for a "premium" feel, no emoji)
- Inter for UI text, DM Mono only for numbers, Bebas Neue for display headings. **No emoji anywhere**; icons are inline SVG.
- Tiers are shown as coloured hexagons (`tierIcon`) and roman-numeral medals (`tierMedal`); the old glyph icons are gone.
- Rounded layered surfaces, gold gradient for primary actions, bottom tab bar under 900px. All of this lives in the "PREMIUM DESIGN LAYER" CSS block, which overrides the older base rules above it.
- **SYSTEM LAYER (v1.11, last CSS block, wins over everything above):** tokens `--s1..--s7` spacing, `--r-card` 20px / `--r-inner` 14px, `--raised` + `--lift` surfaces (depth, no outlines), `--ease` motion curve, one uppercase label style, big light Inter numbers (DM Mono retired via `--font-num`). Gold only for the main action, PRs, tiers, goals reached and unlocks. Main screens are number-first: explanations live in workout mode, log sheets and expandable cards. Add new styles there, using the tokens.

---

## 7. UX / style decisions already made

- Dark warm palette: bg `#1a1612`, surface `#25201c` / `#302a24`, border `#3d342c`, text `#f0e8d8`, dim `#a89578`, accent gold `#e6b84a`, success `#7fd9a8`, error `#e8734a`. (Female standalone version used `#1a1414` base with Playfair Display.)
- Fonts: Bebas Neue (headings), DM Mono (body), Playfair Display (Goddess hero).
- Hero slogans: "WORK HARD / STAY HARD" — "Track · Progress · Dominate" (male); "HOURGLASS GODDESS" — "Sculpt · Shape · Slay" (female).
- Screens: Auth → Profile setup (first login only) → Program selector → App with tabs **Tracker / Progress / Settings**, top-bar buttons Switch Program, Logout, Save (also downloads JSON backup), Load (paste JSON).
- 12 week columns per exercise (collapse to 6 / 4 columns on narrow screens).
- Settings: edit metrics (re-ranks tiers live), BMI + multiplier display, email & signup date, reset password, delete data (type "DELETE").

---

## 8. Roadmap (do in order)

1. **Fix bugs 1-5** above. Test locally: `python3 -m http.server 8000` → open `http://localhost:8000`. Use `tools/supabase-test.html` to confirm the connection.
2. **Deploy to GitHub Pages:** create repo, push `index.html` at repo root, Settings → Pages → Deploy from branch `main` / root. Add the Pages URL to Supabase Auth → URL Configuration (Site URL + redirect URLs). Test on iPhone Safari (not inside the Claude app).
3. **Progress tab:** Chart.js line chart per exercise, start / best / change stats, tier progress bar with milestones.
4. **"Today's workout" flow** like `reference/design-inspiration/`: show next workout in the rotation, sets×reps list, "Start workout" mode with rest timer, progression hints (+2 kg / +reps / +sets) when the top of the rep range is hit.
5. **PWA:** manifest + service worker so it installs to the iPhone home screen and works offline (queue saves, sync later).
6. Bodyweight log over time; mobility sessions for Beast Mode; per-set logging & RPE; form notes per exercise.
7. Later: consider splitting the single file into a small Vite project once it passes ~2,000 lines; native app via Capacitor if needed.

---

## 9. History of the build (short)

1. Converted owner's 4-day routine → 3-day PPL; built a 12-week strength tracker (`strength-tracker.html`) with charts, tiers, JSON save/load, brown/khaki theme.
2. Added a female program from the "Hourglass Aspect 3.0" doc; briefly made a separate `hourglass-goddess-tracker.html`, then the owner asked for **one app with a program menu**, and said it will become a real app with per-user data.
3. Unified tracker with selector (localStorage). "Switch Program" never worked reliably (Bug 3).
4. Added two total-body programs for 1-2×/week training, rewritten for a basic gym and trimmed to 6 exercises.
5. Chose Supabase (free tier) over Firebase; added auth, cloud sync, RLS SQL.
6. Added profile/body metrics, personalized thresholds, Settings tab.
7. Hit "Script error" in the Claude app preview; tried init delays; discovered the first key given was wrong and swapped to the anon JWT. Error remained (Bug 1 is the likely reason, plus the preview sandbox).
8. Netlify rejected (paid after credits) → GitHub Pages chosen; owner had just created repo `workout-trackerz` when the chat ended.

Other leftovers in the old outputs folder (not included, superseded): `strength-tracker.html`, `workout-tracker.jsx`, `workout_tracker.xlsx`.

---

## 10. Folder map

```
CLAUDE.md                     ← this file
index.html                    ← the app (needs Bugs 1-5 fixed)
supabase-setup.sql            ← DB schema + RLS
tools/supabase-test.html      ← connection smoke test
docs/PROJECT-DOCUMENTATION.md ← older long-form docs
docs/DEPLOYMENT-GUIDE.md      ← step-by-step GitHub Pages guide for the owner
reference/program-photos/     ← owner's original program screenshots (source of 4.1, 4.2)
reference/design-inspiration/ ← target look for a future "Today's workout" UI
reference/debug-screenshots/  ← Supabase key page, "Script error" console, GitHub setup page
```

## 11. How to work with the owner

- Explain in plain language; give exact click-paths for Supabase/GitHub.
- After each fix, tell them exactly how to test it on their phone.
- Never ask them to paste secret keys. The anon key is fine.
- Keep everything free-tier.

## 12. Lock-screen rest alerts (Web Push) — added 2026-10-27
- App writes `rest_timers` (one row per user: `fire_at`, title, body) when rest starts; deletes it on skip / when seen on screen.
- `pg_cron` job `rest-push` runs every 5 s and calls the Edge Function `supabase/functions/rest-push` (deployed via the dashboard editor, **JWT verification off**, authenticated by `x-cron-secret`) only when a timer is due. The function deletes due timers and sends Web Push with `npm:web-push` to `push_subscriptions`.
- Keys: VAPID public key is in `index.html` (`VAPID_PUBLIC_KEY`); the VAPID private key and cron secret live only in the DB table `push_config` (RLS, no policies). `supabase-push-setup.sql` in the repo has placeholders; the filled-in copy was given to the owner via clipboard and is not in git.
- **Run log cleanup (2026-11-25):** pg_cron logs every run in `cron.job_run_details` and never deletes it. At 5 s that reached 431,000 rows / 1.6 GB of a 1.7 GB database, put the free org over quota and took the database down (PGRST002, Nov 2026). Fix: the project moved to the owner's Pro org "Kevin Inc" on Micro compute, and `supabase-cron-cleanup.sql` empties the log and schedules `cron-log-cleanup` (hourly, keeps one day). Any new frequent cron job needs the same care. `tools/db-health-check.sql` is a read-only check of sizes, connections and jobs.
- `push_log` (anon-readable status codes + push host) is for troubleshooting: `GET /rest/v1/push_log?order=at.desc`.
- iPhone: only works when the app is installed to the Home Screen (iOS 16.4+), then Settings → Rest Alerts → Turn on.

- `APP_VERSION` (top of the script in index.html) is shown at the bottom of Settings; bump it on every deploy so the owner can confirm their phone updated.

## 13. Cardio zones, Steps tab, program builder (added 2026-10-27, v1.7)
- **Cardio days** (programs with `weekPlan`): Today shows `CARDIO_ZONES` (5 zones, % of max HR via Tanaka 208 − 0.7×age, RPE + talk test, cited evidence in `CARDIO_EVIDENCE`) instead of the lifting days, limited to the program's `cardioZones` ({cardio:[2], rest:[1]} for fullBody3; other zones sit under a collapsed "Other zones"); "Lift today instead" sets `todayMode = 'lift'`. Cardio sessions: `_sessions[program]` entries `{type:'cardio', zone, name, minutes, avgHr?}`; weekly WHO moderate-equivalent shown (Z4–5 count double, Z1 not counted).
- **Steps tab**: web apps can't read Apple Health, so an iPhone Shortcut "Workout Steps" posts `{token, steps, date}` to Edge Function `steps-ingest` (JWT verification OFF). Tables `step_counts` (user/date) and `step_tokens` (per-user private key) from `supabase-steps-setup.sql`. Users install the shared shortcut from `STEPS_SHORTCUT_LINK` (iCloud link, owner's copy, v1.24 version sends steps + exercise; its first Text action holds the key and is an Import Question, so the shared file has no key — re-share and update the constant if the shortcut changes). The tab refreshes every 60 s while open; manual entry upserts `step_counts` directly. `userProfile.stepGoal` (default 10,000). The steps habit auto-ticks at 8,000.
- **Program builder**: `workout_data._customPrograms[id]` (ids `custom-…`) → `registerCustomPrograms()` adds them to `PROGRAMS` (called in `loadUserData` and `applyCache`). Exercises from the library keep `thresholds`, `standardGender` and `swapKey`; custom ones have `thresholds: null`, so tiers are optional everywhere (`getThresholds` returns null).

## 14. Signature moments (v1.12, 2026-10-28)
- **Today hero** (`renderTodayHero`): three rings — lift workouts this week vs `weeklyLiftTarget` (week-plan lift days, else days per rotation, 2 for one-day programs), WHO-moderate cardio minutes vs 150, today's steps vs goal. A closed ring turns gold. Streak and total sit in the footer. Planned: the future consistency score lives here.
- **Workout focus** (`updateWorkoutFocus`): first unfinished exercise is `.current`, finished ones fold to a summary line (tap to reopen), later ones are dimmed; the view glides to the next exercise. Header shows a live clock and a thin progress line; the rest bar shows what is next.
- **New record** (`checkRecord` → `showRecord`): when a checked set beats the best ever logged (not assisted; needs earlier history), a gold ring draws around the number with a soft two-note `chime()` and haptic; auto-closes after 3.4 s. Shown again in the same workout only if a later set goes higher.
- **iOS top-of-screen blur (fixed v1.16, confirmed on the owner's iPhone):** the home-screen app uses `black-translucent`, and iOS blurs the status bar plus a ~44px band below it. Nothing may rest there: pinned bars must not use `backdrop-filter` (sticky + blur renders blurred on iOS), and `.topbar`, `.workout-top` (also the builder) and the selector/auth/profile screens add `--ios-blur-band` (44px in `display-mode: standalone`) to their top padding. Scrolled content fades out via `body.scrolled::before` on every screen except workout/builder. New screens and pinned headers need the same top padding.

## 15. Consistency score + achievements (v1.18, 2026-10-28)
- `consistencyScore()`: last 7 days, lift vs `weeklyLiftTarget` (40), WHO-moderate cardio vs 150 (20), average steps vs goal (20, only once steps were ever synced), share of daily habits ticked (20, programs with habits). Missing parts drop out and the rest re-weight. Shown in the centre of the Today rings and as a breakdown card at the top of Progress; best ever kept in `workout_data._bestScore`.
- Achievements (`achievementList()`, 24): workouts, full 12-week cycle, week streaks, personal records, tiers (Novice→God/Goddess), cardio, steps, perfect habit days, score 80/100. Earned ones are stored in `workout_data._achievements` ({id: date}) so they stay earned. The first run stores the existing ones silently; later ones get the gold moment (`showMoment`, shared with new records, queued via `queueMoment` so only one shows at a time). `checkAchievements()` runs in `renderToday`, `toggleHabit` and after steps load.
- Grid lives at the bottom of Progress; the Today hero footer links to it (`openAchievements`).

## 16. Polish (v1.19, 2026-10-28)
- **Bottom sheets:** under 600px every `.modal-overlay` is a bottom sheet (grabber, slide-up). `initSheets()` adds drag-to-close and tap-outside; `SHEET_CLOSE` maps each overlay id to its close function, so a new modal must be added there.
- **Rolling numbers:** mark a number `data-count="…" data-key="…"` (optional `data-format="compact|locale"`) and call `rollNumbers(container)` after rendering; it counts from the last value shown under that key.
- **Placeholders:** `.sk` shimmer blocks (loading screen, steps ring until `stepsLoaded`). **Empty states:** `.empty-state` (Progress with nothing logged, steps chart with no steps).
- **Pull to refresh** on Steps (`initPullToRefresh`, reloads synced steps). **Tab icons:** shapes with class `f` fill and `cut` knock out when the tab is active; Progress uses an `area` path.

## 17. Levels + tiered badges (v1.20, 2026-10-28) — replaces the flat achievements of v1.18
- `playerStats()` measures everything from the saved log (all programs); steps history now loads 730 days.
- **XP / levels** (`playerXp`): workout 100, set 5, record 50, strength tier 40 per lift, cardio 1/min (Zone 4–5 ×2, Zone 1 ×0.5), steps 1 per 100 (max 150/day), habit 10 (+30 perfect day), weigh-in 10, badge tiers 50/100/200/400/800, specials 250. Level n needs `180·(n−1)^1.875` XP, max 150 (since v1.53, see section 38); ranks Rookie → Apprentice (5) → Contender (10) → Athlete (20) → Competitor (30) → Veteran (45) → Elite (60) → Master (75) → Grandmaster (90) → Legend (110) → Titan (130) → Mythic (150). XP is recomputed from data (retroactive), not a ledger.
- **Badges:** 17 tracks (`badgeTracks()`), five tiers each (Bronze, Silver, Gold, Platinum, Diamond), plus 7 specials (`specialBadges()`). Stored in `workout_data._badges` ({track: tier}), `_specials` ({id: date}) and `_level`, so they never go down. The first run stores the existing ones quietly (and drops the old `_achievements`); later tier-ups, specials and level-ups each get a moment (badge moments are tinted in the tier colour).
- UI: level strip at the top of the Today hero (gold bar), level card at the top of Progress (ring, rank, XP breakdown), badge grid + specials at the bottom of Progress.

## 18. Coaching (v1.21, 2026-10-28)
- **Insight** (`coachInsight`, card under the Today hero): first match of stalled lift → 5+ days off → streak at risk (Fri–Sun) → a badge tier within reach (since v1.78 nothing else: cardio and steps are covered by the weekly quests, gains by the Progress strength card). Dismiss hides it for the day (localStorage).
- **Walkthrough** (`startTour`): spotlight tour of Today, once per account (`workout_data._tourDone`); Settings → Help → Replay.
- **Weekly recap** (`openRecap`, `recapModal` sheet): last Monday–Sunday — score vs week before, workouts, cardio, steps, records, XP (`weekXp`), badges (`_badgeLog` [{track, tier, date}] from v1.21 on), and a focus line from the weakest score part. Shown once a week (`_recapSeen`) when Today opens and last week had activity; also Progress → "Last week's recap" and Settings → Help.
- **Reminders** (`planNudges`, Settings → Reminders, `profile.nudges`): app rewrites the next 7 days of rows in `scheduled_pushes` (workout days 08:00, streak at risk Sat 10:00, steps 18:30). `rest-push` sends them; the steps text is written at send time and skipped once the goal is met. Needs `supabase-v2-setup.sql` + redeploying `rest-push`.
- **Cardio from Apple Health:** the Shortcut may send `exercise` (Apple exercise minutes) → `step_counts.exercise_minutes` via `steps-ingest`. Per day, cardio counts the larger of logged cardio and `healthCardio(date)` (exercise minutes minus logged workout minutes), at moderate (Zone 2–3) intensity. Needs the SQL, redeploying `steps-ingest`, and the Shortcut field.

## 19. Adaptive coach (v1.22, 2026-10-28)
- **Effort per set** (`EFFORTS`: Easy 4 / Good 2 / Hard 1 / Max 0 reps in reserve): chips appear under each ticked set; saved as `set.rir`. `rateSet` adjusts the next set live (easy at top of range → +1 step; max effort and short of the range → −1 step). Sessions keep `efforts` [rir…].
- **Progression** (`getProgression`, uses `averageRir`): top of range + easy → double jump; top of range + all max → "own it" (repeat); in range + easy → +1 step; missed reps at max → −1 step; stall rule now applies to every program. Deload entries (`entry.deload`) are ignored by progression and stall checks.
- **Deloads** (`checkDeload` after each workout; `workout_data._deload[program]` = {start, until, reason, skipped?}): triggered by ≥2 stalled lifts, two all-out sessions in a row, or ~7 weeks of training with a 6-week streak. Next 7 days: ~10% lighter, ~60% of sets. Card on Today with "Skip".
- **Readiness** (`startWorkout` → `readinessModal` → `beginWorkout(readiness)`): sleep/soreness/energy 0–2 each; low (≤2) → ~10% lighter and one set fewer; high (≥5) → push note. Layoff rule (7+ days off → 10% lighter) now applies to every program.
- **Catch-up:** on a week-plan cardio/rest day, a missed lifting day this week is offered (`missedLiftDay`).
- **Program generator** ("Build it for me" on the program menu, `generateProgram`): goal × days (2–5 split templates `GEN_SPLITS`) × equipment × session length × joints to protect, picking from `GEN_PATTERNS` (library names, so standards carry over). Opens in the builder for review before saving.
- **How the coach works** (v1.23, `COACH_SCIENCE`, `scienceModal`): one section per coach rule (rule, why, honest note on what is a judgement call, references). Opened from Settings → Help, the readiness sheet, the deload card and the generator. References were checked against PubMed on 2026-10-28 (Coleman 2024, Bell 2022, Helms 2018, Bosquet 2013, Refalo 2023, Zourdos 2016, Greig 2020, Paluch 2022 confirmed, with DOIs where known; others link to a PubMed title search). When a coach rule changes, update its section here too.

## 20. Opening quote (v1.25, 2026-10-28)
- `#splash` at the very top of `<body>` with a small inline script: picks the next line from `QUOTES` (50 lines written for the app, no attributed quotes) from a shuffled deck in `localStorage` (`wt_quote_deck`), so nothing repeats until all are seen; the weekday above it. Dissolves into the app once loading finishes (min 2.4 s, max 5 s; tap skips). After 15+ min in the background it plays again with a new line (not during a workout). Settings → Experience → Opening quote (per device, `wt_splash_off`). Quote font: Instrument Serif (tall and narrow like the Bebas headings); no wordmark. v1.27: words rise one by one out of a blur (`renderSplash` wraps each word in `.w` with `--i`), a gold hairline draws under the weekday, and on exit the quote drifts up and blurs while the page underneath rises into place (`body.app-enter`, pages only so fixed bars stay put). v1.28: slowed down (words 1.5 s each, 140 ms apart; hairline 1.7 s; exit 1.3 s); display time = 700 + 1500 + 140 × words + 1600 ms (`window.__splashMin`), max 7 s or that, tap skips.

## 21. Eight-tier badges + trophy room (v1.29, 2026-10-28) — supersedes the badge part of section 17
- `BADGE_TIERS`: Iron, Bronze, Silver, Gold, Platinum, Ruby (was Sapphire until v1.42), Diamond, Obsidian (XP 25 → 3,000; estimated rarity per tier). Each tier has its own medal silhouette (`medalSvg(tier, icon, size)`; tier 0 = locked outline). 17 tracks (`badgeTracks()`, groups in `BADGE_GROUPS`), all paced the same way (Iron first try → Obsidian 3+ years); Strength Standard maps Beginner→Iron … God/Goddess→Obsidian.
- Old five-tier saves convert once via `OLD_TIER_MAP` (`_badgeVersion` 2), quietly. `_badgeDates[track][tier]` records when each tier was earned (from v1.29 on).
- 15 one-off badges in `specialBadges()`: signature (Perfect Week, Listened to Your Body, Deload Done Right, Honest Effort, Dawn Patrol, plus the earlier seven) at 250 XP, and 3 `secret` ones (Night Owl, The Full Cycle, All In) shown as "?" until earned, 500 XP. Workout sessions now store `startHour`.
- **Trophy room** (`trophyScreen`, `openTrophyRoom`; from the Today level strip, the badges link and Progress): level hero, 3-slot showcase (`_showcase`), badges grouped, closest-to-next first. **Badge sheet** (`badgeModal`): tiltable medal, progress to next tier with a tip, tier ladder with dates/rarity, pin to showcase.
- **Minting moment** (`showBadgeMoment`): blank coin stamped into the new medal, light sweep, ring tinted in the tier colour. Diamond/Obsidian medals gleam now and then.
- **Nudges:** Today insight when a tier is within ~10% (`nearestBadgeText`), a toast one set before a Set Machine tier, and the 8 AM workout reminder mentions a tier the next workout earns.

## 22. Brand: Odyra (v1.30, 2026-10-28)
- Name **Odyra** (oh-DEER-ah), coined from the Greek *odysseia*: the endless journey. Tagline "Your odyssey, every day." Chosen after checking App Store / fitness-brand / trademark clashes (Aurum, Kintsu, Kalon, Elyra, Viora, Iduna were taken or crowded). Do a formal trademark search before charging money.
- Icon: an open gold ring (the path never closes) with a small gold point at the opening (the traveller), on the app's dark warm background — generated to `icons/icon-{180,192,512}.png` with Pillow. Service-worker cache renamed `odyra-v5`.
- Name appears in `<title>`, `apple-mobile-web-app-title`, the manifest, the sign-in card, the program picker kicker and the default top-bar title. The Apple Health shortcut keeps its name "Workout Steps".
- Opening quotes (`QUOTES`, 50 lines written for the app) follow the brand themes: the endless journey, constant change, listening to the body, endurance, never yielding.
- Sign-in screen (v1.31): no card; the Odyra mark as inline SVG (`.auth-mark`, ring draws itself, the traveller point pops in), wide-spaced ODYRA wordmark, Instrument Serif tagline, text tabs with a gold dot, line-style fields. Copy in sentence case ("Log in", "Create account").

## 23. Final name: Odyr (v1.32, 2026-10-28) — supersedes "Odyra" in section 22
- **Odyr** (OH-deer), two syllables, from the Norse Óðr: the far-travelling husband of Freyja, whose name means "mind, soul, inspiration". Tagline **"The path to greatness."** The owner wanted a two-syllable, unique name around the journey, attunement, endurance and the path to greatness. "Odyssey"-named fitness apps exist, so the tagline avoids the word "odyssey". Same icon/mark; cache `odyr-v6`. Still do a formal trademark search before charging money.
- v1.33: the sign-in look carried across the app. Shared mark symbol `#odyrMark` (use with `<svg><use href="#odyrMark"/></svg>`; `.screen-mark`, `.topbar-mark`). Profile setup has no card, the "ABOUT YOU" airy title and a serif line. `.line-fields` gives forms underline-style fields (profile, settings). The program menu has the mark, a serif line and cards rising in turn. Settings section names are small uppercase labels with a gold dot. The tab bar has a gold dot under the active tab; the top bar shows the mark and a quieter "Programs ›" button.
- v1.34: `QUOTES` now holds 81 entries: 50 lines written for the app, plus 31 `[quote, author]` pairs from public-domain writers and classic translations (Tennyson, Homer/Butler, Hesiod, Seneca, Marcus Aurelius/Long, Epictetus, Lao Tzu, Heraclitus, Aristotle, Ovid, Virgil, Nietzsche, Emerson, Thoreau, Whitman, Gibran 1923, T. Roosevelt 1903, Kipling). Only use documented, correctly attributed lines; avoid common misattributions ("We are what we repeatedly do" is Will Durant, not Aristotle) and modern authors/translations under copyright. The author shows under the quote (`#splashBy`); quotes over 14 words get the smaller `.long` size; the deck reshuffles when the collection size changes (`wt_quote_count`).


## 24. Languages (v1.35, 2026-10-28)
- The app is written in English. Other languages live in `lang/<code>.js` (`I18N_PACKS[code] = { name, locale, quotes, strings }`); French (`lang/fr.js`) is the first, using "vous" and gender-neutral wording where it can.
- `LANG` = Settings → Experience → Language (`localStorage.odyr_lang`), else the phone's language (`navigator.languages`), else English. `LOCALE` drives dates and numbers. Changing language reloads the page. `profile.lang` tells the server which language to write reminders in (`rest-push` → `STEPS_TEXT`).
- How it works (top of `<body>`): a MutationObserver translates every text node and `placeholder` / `title` / `aria-label` as it appears, via `tr(text)`. Keys are the exact English text with whitespace collapsed; `{}` in a key matches any value (values are translated too), `{#}` only a number, and `{0}` `{1}` in the French reorder values. When several patterns fit, the one with more fixed text wins. Text `tr` produced is never translated again (no loops). `confirm`/`alert`/`prompt`, Chart.js labels and push titles go through `tr` too. Elements with `data-no-i18n` are skipped (the opening quote, language names).
- Opening quotes: `PACK.quotes` has the same order as `QUOTES` (`quoteAt(index)`). Thinker quotes in French are faithful renderings of the public-domain originals; scientific reference titles stay in English.
- **When adding or changing English text:** add the matching entry to every `lang/*.js` pack (same key text). To check coverage, open the app in that language, visit the screens and run `I18N.missing` in the console: it lists text seen without a translation (program names, "Workout Steps", units and citations are meant to stay as they are).
- Adding a language: copy `lang/fr.js`, translate, add it to `LANGUAGES`, a `<script src>` and `sw.js` `APP_SHELL`, and add its reminder text to `STEPS_TEXT` in `rest-push`.
- v1.36 French review pass: typographic apostrophes (’), gender-neutral slogans and goal names, clearer terms ("Données corporelles", "Retour en force", "Couche-tard"), iPhone wording in the steps setup. Decimal commas typed on European number keypads are turned into dots as you type (capture-phase `input` listener for `inputmode="decimal"` fields), so "62,5" saves as 62.5. Compact numbers use the locale (8,7k). Still shown with a dot: decimals like "62.5 kg" in text (formatNum also feeds inputs).

## 25. Design carry-over II + shorter quotes (v1.37, 2026-10-28)
- **Trophy room** without boxes: soft gold glow behind, the level shown in an **open ring that echoes the Odyr mark** (`levelRingSvg(xp)`: track is the mark's 334° arc with the gap at the top right, gold fill = progress to the next level, the traveller dot sits at the tip), wide-spaced rank, Instrument Serif "XP to level" line, uppercase stats line. Pinned medals stand on a gold hairline (no slot boxes). Hero and showcase rise in on open. The Progress level card uses the same ring.
- Every `.section-head` (trophy room groups, Signature, Progress) and the danger zone title are now quiet uppercase labels with a gold dot, like Settings. Screen titles (`.workout-title`) and sheet/card display headings are a touch airier.
- Opening quotes: max ~14 words in either language. Dropped the 9 longest attributed lines (Hesiod, Seneca "not because things are difficult", Marcus Aurelius "good man", Epictetus, Nietzsche "dancing star", Thoreau, Gibran, T. Roosevelt, Kipling); 72 entries now (50 written for the app, 22 attributed). Never shorten a real quote into a misquote; drop it instead. `QUOTES` and `lang/*.js` `quotes` must stay the same length and order.

## 26. Ideas backlog
- `docs/BACKLOG.md` lists every idea raised so far: Check (built, needs a look or a follow-up), Next, Dropped (with the reason) and Done by version. Update it in the same commit whenever something is built, dropped or newly suggested.
- **The team (2026-11-28):** `docs/VISION.md` is the shared brief every helper reads first (what the owner wants, look, words, how we work, what was rejected). Helpers in `.claude/agents/`: `idea-coach` (judges and refines proposals), `reviewer` (checks a change for bugs and house-rule breaks before the owner is asked to deploy), `researcher` (verified sources, models, licences). The main session builds, briefs the helpers, passes results between them and talks to the owner. Update VISION.md when the owner sets a new direction.
- **Idea coach** (`.claude/agents/idea-coach.md`, 2026-11-25): when the owner proposes a feature or asks to brainstorm, run it through the `idea-coach` agent first. It reads this file and the backlog, judges value and friction, gives a verdict (Build / Smaller / Change / Park / Drop), a refined version and ideas built on the proposal. Build only what the owner approves.

## 27. Summary, share cards, file layout, checks, error reports (v1.38, 2026-10-28)
- **Post-workout summary** (`summaryScreen`, `openSummary(summary)`, built in `finishWorkout`): XP gained inside the open level ring, day name, date + week (serif), Time / Sets / Volume (display units, weight × reps of weighted sets) / Records, new records with the gain, new tiers, and each exercise's sets. Replaces the old PR/tier pop-ups at the end of a workout. Badge, level-up and recap moments wait until it is closed (`summaryOpen`, checked in `nextMoment`).
- **Share cards** (`openShareCard(card)` → `drawShareCard` on a 1080×1920 canvas → `shareModal` preview → `navigator.share` with the PNG, or a download on desktop): Odyr mark, kicker, airy title, serif line, 2×2 stats, gold records, "ODYR · The path to greatness." From the summary (`shareSummary`) and the weekly recap (`shareRecap`, data from `recapData(monday)`). Text goes through `tr()`.
- **File layout** (classic scripts, one shared global scope, loaded in this order by `index.html`): `js/i18n.js` (language engine, top of body) and `js/splash.js` (opening quote), then `core` (Supabase, state, standards, navigation, error reports) → `sound` → `auth` → `sync` → `programs` (definitions, progression, tracker, tiers) → `today` (Today, cardio) → `steps` → `builder` → `workout` (workout mode, rest timer, swaps, plates, rest alerts) → `cardio` (cardio programs + guided sessions, v1.68) → `guide` → `library` → `anatomy-data` → `anatomy` → `body3d` (v1.93) → `summary` → `rewards` (celebrations, score, XP, badges, trophy room) → `odyssey` (the journey map, v1.64) → `journal` (Odyr's journal, v1.80) → `prologue` (v1.95) → `quests` (weekly quests, v1.65) → `crews` (v1.66) → `progress` (Progress, bodyweight, cycles, data, UI helpers) → `coach` (adaptive coach, science, insights, tour, recap, reminders) → `pro` → `diagnostics` → `tabbar` → `polish` → `main` (start-up). Top-level code may only call functions from its own file or earlier files. New files must also go in `sw.js` `APP_SHELL`.
- **Automated checks:** open `index.html?test` (and `?test&lang=fr`) and the results show at the bottom of the page. `tests/setup.js` replaces Supabase with a pretend client (records upserts in `window.__sbCalls`), `tests/fixture.js` (`loadFixture()`) loads sample data before each check, `tests/tests.js` holds the checks: units, standards scaling, progression rules, stall, per-program data, migration, upsert with `onConflict`, decimal comma, finishing a workout (save + session + summary + record + XP), levels, score, every screen renders, quote counts/lengths, and in French: translations, no translation loops, every screen fully translated. GitHub runs both pages in headless Chrome on every push (`.github/workflows/tests.yml` → `tests/ci.mjs`). Add a check whenever you add a rule the coach, scoring or saving depends on.
- **Error reports:** `reportError` (in `core.js`) sends uncaught errors and unhandled promise rejections (not network drops, not cross-site "Script error.") to the `error_log` table: message, file:line, stack, version, screen, user id, browser. Max 5 per page load, no repeats, never in test mode. Table + insert-only RLS + 90-day cleanup in `supabase-errors-setup.sql`; read it in Supabase → Table Editor → error_log.
- `?lang=fr` in the address overrides the language setting (`storedLang`).

## 28. Exercise guide + Odyr Pro waitlist (v1.39, 2026-10-28)
- **Guide** (`js/guide.js`, `guideModal`): opened from the **Form** button next to Swap in workout mode (`openGuide(slot, true)`, follows swaps) and by tapping an exercise on Today (`openGuide(id)`). Shows an animated line-figure demo, the name, sets × reps, muscles (primary in gold), the exercise's own `note` as "Coach's note", 3 "How to" cues and 2 "Avoid" points.
- Each exercise maps to one of 31 movements via `GUIDE_RULES` (regex on the displayed name, first match wins: e.g. leg curl before curl, goblet before squat). Movement text lives in `GUIDE_TEXT`, demos in `GUIDE_DEMOS`: two poses of a side-view (or `view: 'front'`) figure on a 200×200 canvas; joints `h s e w p k a t` (+ `k2 a2 t2` back leg with `legs: 2`; front view `s1/s2 e1/e2 w1/w2 p1/p2 k1/k2 a1/a2`), merged over `SIDE_BASE` / `FRONT_BASE`; props: `plate`, `db`, `line` (gold, or `faint` for cables/benches), `rect`. SVG `<animate>` glides A → B → A every 3.4 s; Reduce Motion shows pose A. A new exercise name needs a rule (the automated check fails otherwise); custom exercises show "no guide yet".
- **Odyr Pro waitlist** (`js/pro.js`, cards with `data-pro-card` at the top of Settings and the bottom of Progress): "Notify me" → what matters most (AI coach chat, adaptive nutrition, readiness from sleep, programs built for me) + fair monthly price ($/€ 5, 8, 12, or wouldn't pay) → "Join the waitlist". Saved in `profile.pro` {joined, interests, price} and upserted into `pro_waitlist` (one row per user, own-row RLS; `supabase-pro-waitlist-setup.sql`). No payment, no feature change. Count interest in Supabase → Table Editor → pro_waitlist.

## 29. Smooth first launch (v1.40, 2026-10-28)
- A phone opening Odyr for the first time saw a jumpy opening quote: the fonts came through a slow chain (page → css/app.css → @import Google CSS → font files), so the quote appeared in a fallback font and jumped when Instrument Serif arrived; the Chart.js and Supabase libraries in `<head>` also delayed the first paint.
- Now: Instrument Serif ships with the app (`fonts/*.woff2`, SIL OFL in `fonts/OFL.txt`, `@font-face` at the top of css/app.css, preloaded in `<head>`, cached by sw.js); the other Google fonts load with a `<link>` (preconnected), not `@import`; the two CDN libraries load at the end of `<body>` just before `js/core.js`. The splash waits up to 1 s for the font (`holdSplashForFont`, `.splash.waiting` pauses the animations; the wait is added to `__splashMin`).
- Words now rise with opacity + transform only; the blur is one `quoteFocus` animation on the whole quote (per-word blur was heavy on 60 Hz / older phones, worse in French where quotes have more words). Chart label translation moved to `js/core.js` (Chart.js now loads after `js/i18n.js`). Pattern lookups in `tr` check the fixed start/end before running the regex.
- Rule: never put blocking `<script>` tags or CSS `@import` in front of the opening quote.

## 30. Reduce Motion done right + diagnostics (v1.41, 2026-10-29)
- Found while comparing the owner's iPhone 16 Pro with an iPhone 17 Pro that felt flat: a blanket CSS rule cut **every** animation and transition to 0.01 ms whenever the iPhone's Reduce Motion setting was on (fades included), and several entrances were set to `animation:none`. Removed. Now, under `prefers-reduced-motion: reduce`, the same keyframe names are redefined as opacity-only fades at the end of css/app.css (rise, sheetUp, sheetRise, popIn, splashIn, wordIn, appRise, authRise, recordRise, …), tab changes cross-fade without moving (`switchTab`, `still`), and only constant motion (confetti, shimmer, medal glints) stays off. Rule: never switch animations off for Reduce Motion; remove movement, keep fades.
- **Check this phone** (Settings, under the version; `js/diagnostics.js`, `diagModal`): app version, iOS, Home Screen or Safari, Reduce Motion, Reduce Transparency, measured animation frame rate, screen, language, quote font, offline copy, program, workouts, errors this session. Open it on two phones and compare.
- Automated checks now run every program for a brand-new account and with data (all tabs, trophy room, walkthrough, a full workout + summary) and fail if a rule ever cuts all animations again.

## 31. One warm palette, no blue or green (v1.42, 2026-10-29)
- The owner disliked the mint greens and sky blues left from early versions (rings, cardio, done states, pop-ups). Everything is now warm metals: **ivory** `#efe6d6` (Lift ring), **copper** `#c98f66` (`--copper`: Cardio ring, cardio bar), **warm stone** `#b0a491` (`--stone`, `--blue`: Steps ring, info, offline status), **champagne** `#dcc89e` (`--success`, `--green`: ticked sets, saved, gains, joined), **gold** for closed rings, records and main actions, **terracotta** `#e07a5f` for danger only.
- Strength tiers (`TIERS`): stone → copper → silver → gold → platinum → radiant gold (the tier table in section 5 lists the old colours). Cardio zones: stone, champagne, gold, copper, terracotta. Badge tiers: Platinum is warm platinum, **Sapphire is now Ruby** (garnet shield), Diamond is a brilliant colourless gem; stored tiers are indexes, so saved badges are unaffected. Barbell plates are garnet, gunmetal, bronze-gold, bronze, ivory and iron.
- Rule: no blues, greens or purples. New colours come from this palette.

## 32. Tab bar lens (v1.43, 2026-10-29), inspired by iOS 26's Liquid Glass tab bar (owner's screen recording of Hinge)
- Under 900px the tab bar is a floating dark glass capsule (12px from the sides, near-opaque `rgba(28,24,21,0.97)` + blur; pages pad 104px + safe area at the bottom). The gold dot under the active tab is gone; a pill (`.tab-lens`, `js/tabbar.js`) marks it instead.
- Changing tab (`switchTab`/`showTab` call `tabLensTo(tab)`): the pill lifts into clear glass with a champagne rim and a specular sweep (`.lifted`, `--lift`), glides on a spring (stiffness 420, damping 32, slight overshoot), stretches with its speed (up to +22% wide, a little flatter), magnifies the icons it passes over (`.tab-lens-row`: a copy of the tab row kept aligned inside the lens and scaled 1.16 around its centre), the bar squeezes ~1%, then it settles into a quiet raised pill. Pressing a tab lifts the lens; you can also drag it along the bar and let go on a tab.
- v1.46: tab positions come from `offsetLeft`/`offsetWidth` (layout), not `getBoundingClientRect`, because the bar's squeeze is a transform and skewed the target by ~3px; only one animation loop can run (`tabLens.loop`).
- v1.44: the lens re-aims whenever the bar changes size (`ResizeObserver` → `retargetTabLens`), and `tabSlot` returns null while the bar is hidden (another screen open), which used to leave it with a negative width.
- Reduce Motion: the lens jumps to the tab (no glide). A fixed bar has no `offsetParent`, so visibility is checked with `offsetWidth`. The automated check simulates frames because the hidden test window pauses them.

## 33. Anatomy map + full exercise library (v1.47, 2026-10-29)
- **Body map** (`js/anatomy.js`, shapes in `js/anatomy-data.js` from react-native-body-highlighter, MIT, licence in `licenses/`): front and back side by side, male or female from `profile.gender`. `bodyMapSvg({ main, extra, weights, tap, selected, compact })`: main muscles in the Odyr gold gradient (`url(#odyrGold)`), supporting in soft gold (`--bm-extra`), the rest dark (`--bm-rest`, `--bm-quiet`); `weights` makes a heat map; `tap` names a function called with the muscle group. Shown on the exercise sheet (beside the muscle chips), on Today ("This workout hits", tap opens the library), on the post-workout summary ("Muscles trained") and on Progress ("This week's muscles": sets per muscle over 7 days, 10+ sets = full gold, supporting muscles count half; lists major muscles not trained; tap a muscle → library).
- **Library** (`js/library.js`): 15 muscle groups (`MUSCLE_GROUPS`, each mapped to body-map shapes), equipment (`EQUIPMENT`), 149 entries in `LIBRARY` as [name, equipment, unit, main, supporting]; `exerciseMuscles(name)` falls back to the guide text's muscles. `exerciseLibrary()` (builder) merges program exercises (keep tiers), swaps and the library: 172 exercises. The builder's "Add exercise" sheet is now the library browser (`openLibrarySheet('pick'|'browse')`, `openExerciseLibrary(group)`): tappable body map, muscle chips, equipment chips, search (English or French), main-muscle exercises first, info button opens the guide (`openLibraryGuide`). Every library name has a guide movement (7 new: dip, frontRaise, reverseFly, shrug, adduction, rollout, woodchop) and a French name; the automated checks enforce both.
- **Tab bar** (same version): tapping a tab shows the new page at once with a 260 ms fade-in (it used to wait 140 ms for the old page to fade out first); the lens spring is stiffer (640/40). `.tab-scrim` fades the page into the background under the floating bar, so nothing shows through the gap below it.
- The stick-figure demos stay until the owner decides on licensed demos (exercise.com, ExRx.net, MuscleWiki, WorkoutLabs).

## 34. Tab bar placement (v1.48, 2026-10-29)
- What felt off: the bar was 12px from the edges while the cards sit 16px in (so it was wider than the content), it hugged the bottom, it was as dark as the cards (read as another card), and it was a bit tall.
- Now (last tab bar block in css/app.css): 22px from the sides (narrower than the content, so it clearly floats), `bottom: max(14px, safe-area − 10px)` (about 24px above the edge on a modern iPhone), 55px tall, lighter dark glass `rgba(40,35,30,0.84)` + blur with a 0.5px champagne edge, a fine top highlight and a two-layer shadow; 21px icons, 0.63rem labels; the scrim under it is shorter. Keep the bar narrower than the content column and lighter than the cards.
- v1.49 (taps that sometimes did nothing): the bar allowed vertical pans (`touch-action:pan-y`), so iPhone treated a tap with a slight finger move as the start of a scroll and cancelled it. Now `touch-action:none` on the bar, and the tab switches on finger-up in `lensPointerUp` (the button under the finger at pointer-down; a drag needs 12px sideways), with the browser's following click swallowed by a capture listener (`swallowHandledClick`, 700 ms) so it never switches twice; keyboard clicks still go through `onclick`. Automated check simulates plain, wobbly and double (pointer + click) taps.

## 35. Tab bar that steps aside (v1.50, 2026-10-29)
- **Collapses while scrolling down** (iOS 26 style, `tabBarOnScroll`): after ~28px of downward scrolling the bar becomes a 60×46 glass pill centred at the bottom showing only the current tab's icon (`.tab-mini`, `.bottom-nav.collapsed`; left/right/height animate on a slight spring, the tabs and lens fade and blur out). It comes back after ~14px of upward scrolling, within 40px of the top, on any tab or screen change (`tabLensTo`, `showScreen`), or when the pill is tapped (that tap only opens the bar; it never switches tab). The bounce at the very bottom of a page is ignored. It never collapses while the lens is lifted or being dragged.
- **Gold glint**: the chosen tab's icon pops and catches a gold light (`.glint`, `tabGlint`). **Under sheets** the bar and its scrim slide away (`body:has(.modal-overlay.active)`, using the `translate` property because the lens squeeze uses `transform`). **Glass thickens** slightly while content scrolls behind it (`.scrolling`).
- Reduce Motion: collapse and expand as fades, no glint, no slide under sheets. Automated check covers collapse, expand, the pill tap and sheets.

## 36. Rest on the lock screen (v1.51, 2026-10-29)
- A ticking countdown on the lock screen is a Live Activity, which only native App Store apps can show (needs the native app, backlog). Instead, when the phone locks mid-rest (`visibilitychange` → `showRestOnLockScreen` in js/workout.js), a silent notification shows "Rest · next set at 14:32" with what's next (`rest.label`). It uses the `rest-timer` tag, the same as the "Rest over" push from `rest-push`, so that push replaces it when the time is up. Coming back to the app, skipping or stopping the rest clears it (`clearRestFromLockScreen`). Needs Rest Alerts on (notification permission, Home Screen app). Automated check fakes the notification API.

## 37. Sound (v1.52, 2026-10-29)
- Achievement pop-ups were silent: audio was only enabled by Start workout and ticking a set, and iPhone suspends web audio whenever the app goes to the background (never resumed). Now `js/sound.js` is the one sound engine: every touch (capture-phase pointerdown/touchend/keydown) creates or resumes the AudioContext; a sound requested before that is kept (`pendingSound`) and plays on the first touch if under 4 s old. `navigator.audioSession.type = 'ambient'`, so sounds mix with the user's music instead of pausing it and follow the silent switch.
- `playSound(name)` with distinct sounds in `SOUNDS`: `record` (two soft notes), `badge` (metallic three-note ring: badge tiers and signature/secret badges), `level` (rising arpeggio), `tier` (two-chord fanfare: new strength tier, which had no sound), `complete` (warm chord: post-workout summary, which had no sound), `rest` (three pips), `tick` (quiet tick in the last 3 seconds of rest). `showMoment` takes `sound`. `chime()`/`beep()` remain as aliases. Settings → Experience → Sounds (`odyr_sound_off`, per device). Never call AudioContext directly elsewhere; add a sound to `SOUNDS`.
- The French table now lives only in `lang/fr.js` (the working copy used to build it is gone): add new French lines directly there, same key text as the English.

## 38. Progress overview + harder levels (v1.53, 2026-10-29)
- **Overview at the top of Progress** (`renderOverview()` in js/progress.js, `#progressOverview`): the owner felt the level and score were buried. A hero (open level ring, rank, "XP to level", "Trophy room ›") and six tiles: Consistency (score, change vs last week, 7 bars → scrolls to the score card), This week (workouts vs target → Today), Streak, Records (+ this week → lifts), Strength (average tier in its colour), Badges (earned / total, showcase medals → trophy room). Page order: overview → this week's muscles → Lifts → "Score and level in detail" (consistency, level, badges cards) → Pro card. `scrollToCard(id)` scrolls to a card.
- **Levels are harder and go to 150** (owner: "more levels and going up a level should be harder"): `xpForLevel(n) = 180·(n−1)^1.875`. At ~2,000 XP a week (3 workouts, steps, cardio): level 10 in ~6 weeks, 30 in ~1 year, 60 in ~4 years, 100 in ~10 years, 150 a lifetime. New rank Titan (130); Mythic moved to 150. XP sources are unchanged; existing users show a lower level after the update. `LEVEL_CURVE` (stored as `_levelCurve`) resets the stored `_level` to the new level quietly, so level-ups celebrate again from there; bump it whenever the curve changes.

## 39. Three tabs: Today, Progress, Settings (v1.54, 2026-10-29)
- The owner asked for the least overlap possible. Rule: **Today is this week, Progress is all time, Settings is you**; each number has one home and other places only link to it. The level is the one deliberate exception: a glance on Today (the level line at the top of the hero, opens the trophy room), the full picture on Progress.
- **Tracker tab removed.** Its 12-week grid is now the **Weekly log** under each lift's chart on Progress (`<details id="liftLogWrap">`, `renderLiftLog()` in js/programs.js, replaces `buildTracker`; same `inp_<id>_<week>` boxes, `onInput` / `onInputDone`). Finishing a box redraws the chart and numbers above (`renderProgressDetail(false)`, the log keeps focus) and still celebrates a new tier. Program slogans (`heroTitle`/`heroSubtitle`) are no longer shown.
- **Steps tab removed from the bar.** `#page-steps` still exists and opens from the Steps row under the Today rings (`.hl-open` → `switchTab('steps')`), with a "‹ Today" back link (`.sub-back`); Today stays lit in the tab bar while it is open (`showTab` maps steps → today).
- Progress overview lost the "This week" and current-score tiles (Today has them): hero + Streak, Records, Strength, Badges. The score's history stays in "Score and level in detail".
- **+5 XP** rises from each ticked set in workout mode (`floatXp`, `SET_XP`, also used by `playerXp`).
- Tab bar and lens row are 3 columns (`repeat(3,1fr)`). Adding a tab means changing those three CSS rules too.

## 40. Progress without repeats (v1.55, 2026-10-30)
- The owner couldn't find the strength standards chart (it sat ~1,200px down, under the overview, muscle map and four summary tiles) and found Progress repetitive. Removed the repeats:
  - Level: only in the overview hero. The old level card is gone; its "Where your XP comes from" moved to the trophy room (`xpSourcesHtml`, with the next rank).
  - Badges: only the overview tile; the "Trophy room" card is gone.
  - Average/top tier: only the Strength tile; the four summary tiles (`progressSummary`) are gone.
  - Lift picking: only the list; the dropdown (`progressExercise`) is gone.
  - Consistency breakdown: now a sheet (`scoreModal`, `openScore`/`closeScore`) opened by tapping the score in the middle of the Today rings, since the score is a this-week number.
- **Order:** overview (level hero + Streak, Records, Strength, Badges) → Lifts (one list) → this week's muscles → Pro card.
- **The open lift:** `#liftPanel` (numbers, chart with the next standard as a dashed line, the I–VI strength standards bar, Weekly log) is moved right under its row (`placeLiftPanel`). Tapping a row opens it (`tapLift`); tapping the open row folds it. `selectProgressExercise(id)` always opens.
- Each Progress part renders through `renderPart(name, fn)`: one part failing on odd saved data is reported to `error_log` instead of leaving the rest blank (still throws under `?test`).

## 41. Strength over time, always in view (v1.56, 2026-10-30)
- The owner couldn't find the per-exercise strength chart (it only showed after tapping a lift, and with one workout per lift it was a single dot). Now the trend is visible without tapping:
  - **Strength card** at the top of Progress, under the level (`strengthCardHtml`, `overallStrength()`): % change since the first workout and a gold line; on each workout date, the average change of every lift trained so far. With one workout: "Your strength line starts after your next workout."
  - **Every lift row** shows its own small line (`sparkSvg`) and its change (`strengthChange`), plus best weight and tier under the name.
  - **The opened lift's chart** plots one point per workout by date across all cycles (`strengthHistory`: archived cycles + current), tooltip shows what was lifted. The "Change" tile became "Strength" (% since the first workout).
- **Strength = estimated one-rep max** (`strengthOf`, Epley: kg × (1 + reps/30), best set of the workout), so more reps at the same weight counts as progress. Entries typed in the log without sets assume the bottom of the prescribed rep range. Reps-based lifts (pull-ups) use max reps. Deload entries are skipped. Tiers still use the best weight lifted, not this estimate.
- The overview tile for tiers is now "Strength tier" ("Palier de force"), so it isn't confused with the Strength card or with Level in French.

## 42. Harder badges (v1.57, 2026-10-30)
- Owner: badges came too easily. Every track (`badgeTracks()`) is re-paced for someone training ~3 times a week: Iron after a few sessions (never the first try), Bronze ~1 month, Silver ~3 months, Gold ~6 months, Platinum ~1 year, Ruby ~2 years, Diamond ~4 years, Obsidian 6+ years (e.g. workouts 3 → 1,000, sets 20 → 18,000, streak 2 → 260 weeks). Comeback is unchanged (it shouldn't reward time off). Signature badges: Honest Effort 25 workouts, Dawn Patrol 10, Adaptable 10 swaps, Night Owl 5.
- `_badgeVersion` 3: saved badges are re-measured once against the new targets, quietly (no pop-ups). Tiers above what the new targets give are taken back with their dates and `_badgeLog` entries; the stored `_level` is cleared so a lower level (less badge XP) settles without a pop-up. Specials already earned stay earned.
- **Lifts one workout at a time** (same version): a segmented control above the list (`#liftDays`, `.ld-seg`, `setLiftDay`), one segment per program day, opening on the day of the last lifting session (`lastLiftDay`). Only that day's lifts are listed (`dayLifts`, `renderLifts`); one-day programs show no segments. `selectProgressExercise` jumps to the lift's own segment.

## 43. Made for women too (v1.58, 2026-10-30)
- The owner wants women to use Odyr: when the profile says female, the app adjusts without changing its look (same palette, fonts and mark; no pink or "for her" styling).
- **Standards follow the user's sex, not the program's** (`getThresholds` in js/core.js). Thresholds are still written for the program's reference lifter; when the user's sex differs they are converted at equal bodyweight with `SEX_FACTOR` (women ≈ 70% of men on upper-body lifts, 80% on lower-body lifts, i.e. any main muscle in `LOWER_BODY`, 40% of the reps on pull-ups; the inverse for men on women's programs). Before this a woman on 3-Day Full Body or Beast Mode was ranked on men's numbers. Settings shows "converted to women's/men's standards".
- **Top tier** is God or Goddess by the user's sex (`tierName`, `userGender()`), on any program.
- **Max heart rate** for women: 206 − 0.88 × age (Gulati et al., Circulation 2010, doi 10.1161/CIRCULATIONAHA.110.939249, checked on PubMed); Tanaka for men. Cardio evidence and "How the coach works" cite both.
- **Program menu:** programs written for your sex are listed under "For you" (`#forYouGrid`); the others are folded under "More programs" (`<details id="morePrograms">`, never hidden), all renumbered in order (`orderProgramCards`, v1.59). Without a sex in the profile, all programs are listed under one heading; the tags describe each program's focus ("Glutes & shape · 3 days", "Push · Pull · Legs · 3 days") instead of "Men"/"Women", since every program now ranks anyone fairly.
- **Opening quotes:** for women, the three classic lines in male-only language ("strong men", "He who…") are skipped (`quoteFits`, `MALE_ONLY` in js/splash.js). The sex is kept on the phone as `odyr_gender` (`rememberGender`) because the quote shows before sign-in finishes.
- Already in place before: female body map, women's programs, Goddess naming on women's programs. French was already gender-neutral.

## 44. Program names (v1.60, 2026-10-30)
- The owner renamed the five programs to fit Odyr's theme (Norse story + the journey), each name matching what the program does. Ids are unchanged, so saved data is unaffected:
  - `male` 9-5 Beast Mode → **Forge** (Push/Pull/Legs, three sessions that build size and strength)
  - `female` Hourglass Goddess → **Freyja** (Norse goddess of beauty, Odyr's wife; glutes and shape, A/B/C)
  - `maleTotalBody` Beast Mode Total Body → **Anvil** (one compact, heavy barbell session; pairs with Forge)
  - `femaleTotalBody` Goddess Total Body → **Valkyrie** (warrior women; heavy full-body compounds; pairs with Freyja)
  - `fullBody3` 3-Day Full Body → **Wayfarer** (the road back for returning lifters, with walks and easy cardio)
- Card descriptions open with why the name fits; subtitles describe the focus ("Glutes & shape · A / B / C") instead of "for Men/Women". Backups download as `odyr-<name>-data.json`. Older sections of this file still use the old names.
- v1.61: each card carries a **promise** under the name (`.program-promise`, gold Instrument Serif), so the name sells the result: Forge "Build muscle and real strength on three days a week.", Freyja "Sculpt stronger glutes and an hourglass shape.", Anvil "Get strong on just one or two sessions a week.", Valkyrie "Glutes, strength and shape in one or two sessions a week.", Wayfarer "Lose fat and get your strength back, gently on your joints." The automated check fails if a program card has no promise.

## 45. Goal-driven habits, cardio science everywhere, honest program copy (v1.62, 2026-10-30)
- Owner: programs must not be sold as "fat loss" vs "muscle"; that depends on habits, which every program should have, adapted to the user's goal. And the cardio science belongs in every program.
- **Goal** in the profile (`profile.goal`: fatloss | muscle | strength | general, default general; `userGoal()`), set in profile setup and Settings ("Your goal").
- **Daily habits for every program** (`dailyHabits()` in js/core.js; programs no longer carry `habits`). Six per goal, steps always first (auto-ticked at the step goal, not 8,000 any more), protein personalised to bodyweight (1.6–2.2 g/kg), sleep 7+ h, and by goal: a small deficit (~0.5%/week), a small surplus (~0.25–0.5%/week) or eating to recover. Ticks are stored by position, so keep six in a fixed order. The habits card shows "For your goal: … · Change". Habits join the consistency score once any habit was ever ticked.
- **"How the coach works" → Daily habits** cites Morton 2018 (doi 10.1136/bjsports-2017-097608), Watson 2015 (10.5664/jcsm.4950), Helms 2014 (10.1186/1550-2783-11-20), Iraki 2019 (10.3390/sports7070154), all checked on PubMed.
- **Cardio in every program:** a Cardio card under the habits (`renderCardioEntry`: minutes this week toward 150, "Zones and science ›") opens the cardio view (`todayMode = 'cardio'`, `renderCardioView(plan, showingLift, chosen)`) with zones, logging and "The science"; "← Back to lifting" returns. Week-plan cardio/rest days still open it by themselves.
- **Program copy:** promises and specs describe the training ("Every muscle trained hard, three days a week."), never a body result; the menu used to say "Fat loss or muscle comes from your daily habits…" (replaced in v1.71, see section 52) An automated check fails if a card mentions fat loss or building muscle.
- **French names:** Anvil = Enclume, Wayfarer = Sentier (Forge, Freyja, Valkyrie are the same in French).
- Walkthrough steps that pointed at removed tabs now point at the Steps row, the habits card and the Progress tab.

## 46. French quotes written for French readers (v1.63, 2026-10-30)
- Owner: word-for-word translations don't work for native speakers. The 50 lines written for the app were rewritten as French aphorisms (same idea, natural rhythm, "vous" or "on", gender-neutral: e.g. "On ne naît pas solide, on le devient.", "Un diamant, c'est du charbon qui a tenu bon sous la pression.").
- Attributed quotes use the wording French readers know ("Tout coule.", "Rien de grand ne se fait tout d'un coup.", "Un voyage de mille lieues commence toujours par un premier pas."); Nietzsche's walking line follows the German ("Seules les pensées qui viennent en marchant ont de la valeur.").
- **The French collection may use different authors** at the same position (owner's request): the seven English-language poets' lines were replaced by French writers and thinkers, all public domain and documented: Victor Hugo ("Ceux qui vivent, ce sont ceux qui luttent."), La Fontaine ("Patience et longueur de temps…"), Montaigne ("Je ne peins pas l'être. Je peins le passage."), Corneille ("À vaincre sans péril…"), Boileau ("Vingt fois sur le métier…"), Pascal ("Notre nature est dans le mouvement…"), Alain ("Le pessimisme est d'humeur ; l'optimisme est de volonté."). Same rules as English: correctly attributed, no misattributions, no authors still under copyright (in France, 70 years after death; Camus and Saint-Exupéry are not free yet). Counts and order must still match `QUOTES` (positions are what the deck stores); the women's skip list (`quoteFits`) works by position on the English text.
- Fixed in the same version: the tier pop-up uppercased the tier name before translation ("GOD" in French); it now translates first.

## 47. Odyssey: the journey made visible (v1.64, 2026-10-30)
- The differentiator: training becomes a literal journey in Odyr's world (js/odyssey.js). Everything moves a traveller (the gold point of the Odyr mark) along an endless road of **sagas**, 1,000 leagues each, with a landmark every 100 (`LANDMARKS`, 11 stops: The Hearth … Odyr's Gate, each with a line of lore written for the app; French names in lang/fr.js, e.g. Bois-Givre, Porte d'Odyr).
- **Leagues** (`journey()`, all programs, recomputed from the log, never stored): workout 20, 10 moderate-equivalent cardio minutes 1, 2,000 steps 1 (5 a day max), each habit ticked 1 (`LEAGUES`). Steady training with habits reaches a landmark about weekly; lifting only, about every two weeks. Missed days never send you back.
- **Today:** the saga card under the rings (`renderSagaCard`): saga and last landmark, a road with the gold trail, leagues to the next landmark. On every visit the traveller glides from where it was last seen on this phone (`odyr_leagues_<user>` in localStorage) and "+N leagues since your last visit" appears: the small delight each time the app opens.
- **Landmark moments** (`checkLandmarks`, `_landmark` = landmarks passed, first run quiet): "Landmark reached" with its line, or "Saga complete" with the level-up sound.
- **Journey screen** (`openOdyssey`, `odysseyScreen`): the saga as a winding road (Hearth at the bottom), every landmark named, the traveller, and "How you travel" (leagues by source).

## 48. Ghost of your past self + weekly quests (v1.65, 2026-10-30)
- **Ghost** (js/workout.js, `ghostOf`, `ghostChipHtml`, `checkGhost`): on each exercise card in workout mode, "Your ghost, 4 weeks ago: 60 kg × 8": the latest workout of that lift at least 28 days old (`strengthHistory`, so across cycles). A ticked set with a higher estimated 1-rep max (or more reps on reps-based lifts) beats it once per workout (`activeWorkout.ghosts`): the chip turns gold and a toast says so. Not shown for swaps or assisted lifts.
- **Weekly quests** (js/quests.js): three each Monday, stored in `workout_data._quests[monday] = { list, done }` so they stay put: beat your best on a lift trained lately (rotates weekly), train as often as the program plans (`weeklyLiftTarget`), and one goal-led quest that rotates by goal (`GOAL_QUESTS`: cardio minutes = last week + 30, 60–150; step-goal days = last week + 1, 3–7; perfect habit days = last week + 1, 2–7). Without any lift history, a second goal quest replaces the lift one. Progress is computed from the log (`questProgress`); `checkQuests` (Today, habit ticks) marks completions with a "Quest complete" moment. 75 XP each (`questXp`, in the XP breakdown as Quests and in the weekly recap). Card on Today under the saga card.

## 49. Crews (v1.66, 2026-10-30)
- Small private groups (up to 8) that travel together (js/crews.js, `supabase-crews-setup.sql`: tables `crews`, `crew_members`, `crew_horns`; RLS through the `is_crew_member` function; joining only through the `create_crew` / `join_crew` functions with a 6-character invite code; one crew per person; old horns cleared after 30 days by pg_cron). Until the SQL is run, the crew card simply doesn't show (`crewState = 'unavailable'`).
- **Fair by design:** crewmates see display names (chosen when joining, kept in `profile.displayName`) and this week's leagues and workouts only. Ranked by leagues (effort), never by weights. Each member's row holds their own numbers this week (`syncCrewStats`, pushed from Today when they change; a row from last week counts as zero).
- **The ship:** everyone's leagues this week toward one landmark (100 leagues) per member (`crewShip`). Shown on the journey screen (crew card above the map) and as one line on Today's saga card (`crewLineHtml`).
- **Horns:** encouragement to a crewmate, once a day each (`soundHorn`, localStorage `odyr_horn_<user>_<date>`); horns received since the last look show as a moment (`checkHorns`).
- Tests use an in-memory pretend database for the crew check; `tests/setup.js` stub now has `rpc`.

## 50. Cardio as a setting (v1.67, 2026-10-30)
- Cardio is optional and follows the goal: `profile.cardio` = off | light (60 min/week) | standard (150, WHO) | high (300); `userCardio()` / `cardioTarget()` in js/core.js. Until picked in Settings → Cardio it follows the goal (light for Build muscle / Get stronger, standard otherwise; `cardioFollowsGoal` keeps the form in step and saving stores it only when picked by hand).
- Everything that said 150 now uses `cardioTarget()`: the Cardio ring (hidden when Off: two rings), its part of the consistency score (dropped when Off), the coach's "cardio behind" tip, cardio quests (none when Off; target capped at the setting), Perfect Week and Full House. The Heart Healthy badge stays on the WHO 150 minutes. The Cardio card and its science stay available to everyone.
- Owner's note: steps already carry much of daily energy expenditure; a deeper look at energy expenditure (calories, balance) is for Odyr Pro (backlog).

## 51. Cardio programs + guided sessions (v1.68, 2026-10-30)
- Three programs whose days are timed sessions (js/cardio.js, added to `PROGRAMS` with `type: 'cardio'`, no `gender` = for everyone, `exercises: []`, `session(day, week)` → `{ blocks: [{ label, sec, zone }], rows }`): **Horizon** (Zone 2 base: Easy / Steady with strides / Long, each a little longer every week), **Tempest** (3–4 × 4 min Norwegian-style intervals, a tempo session, an easy Zone 2 day), **First Stride** (run-walk from 8 × 1 min to a 30-minute run over 12 weeks, `STRIDE_WEEKS`). French names: Tempête, Premières Foulées.
- **Today** for a cardio program (`renderCardioDay`): the day's plan, total minutes, the headline zone (most time at Zone 2+, so a run-walk reads Zone 3 not the walking), your bpm, "Start session". The hero's first ring is "Sessions".
- **Guided session** (`cardioScreen`, `startCardioSession`): block name, zone and bpm, a big countdown, the talk test, what's next; Pause, Skip block, Finish now. A sound and vibration at each new block, 3-2-1 ticks; the screen is kept awake (Wake Lock); progress is saved on the phone (`wt_active_cardio_<user>`) so a closed app resumes ("Resume … session").
- **Logging** (`finishCardioSession`): one `type: 'workout', cardio: true` session (streaks, XP, leagues, quests, rotation) plus one `type: 'cardio', planned: true` entry per zone with the minutes actually done there (so interval minutes count as hard only for the hard blocks). Moment "Session complete" with the leagues gained.
- Progress hides the lifts section for programs without exercises and counts their sessions as data. The program menu ranks: programs for your sex, then the ones for everyone, then the rest under "More programs" (`orderProgramCards`, definition order).

## 52. Program cards show the same key facts (v1.69, 2026-10-30)
- Owner: the tag at the top right of each program card must be consistent and show the difficulty. Every program now has `level` (1 Beginner, 2 Intermediate, 3 Advanced), `perWeek` and `equipment` in its definition (js/programs.js, js/cardio.js). `fillProgramCard` (js/core.js, run by `orderProgramCards` whenever the menu opens) writes the tag as three signal-style bars + level name + days a week, and makes the third detail "Equipment". The details row is always Split · Session · Equipment (the promise line covers the focus). index.html carries the same text so nothing jumps.
- Levels (set by the owner, v1.70): Advanced for Forge and Freyja; Intermediate for Anvil, Valkyrie, Wayfarer and Tempest; Beginner for Horizon and First Stride. A new program needs all three fields (the automated check fails otherwise).
- v1.71: the program menu opens with one line under CHOOSE YOUR PATH, "The first step on any path is choosing it." (Instrument Serif; v1.72, the earlier line repeated "Every"), and a small caption "Every program keeps its own twelve-week log" (`.selector-note`, uppercase label style). The long habits sentence was dropped there; goal-driven habits are explained in profile setup, the habits card and the walkthrough.
- v1.73: the program menu has a **Lifting | Cardio** switch under the title (`#programKinds`, `setProgramKind`, `programKind`; opens on the kind of program you're on). Lifting holds For you + More programs; Cardio (`#cardioPrograms`, `#cardioProgramGrid`) holds the cardio programs. `orderProgramCards` sorts every card into its tab and numbers each tab from 01. Your own programs and the builders stay below both tabs.

## 53. Skadi (v1.74, 2026-10-30)
- Women's 4-day glute-first program from the owner's partner spec (the spec file stays out of the repo). id `skadi`, named for the Norse goddess of the mountains (strong-legged skier and hunter; same name in French). Intermediate, 4 days a week, full gym. Days: Glutes & quads (Mon), Back & abs (Tue), Glutes & hamstrings (Thu), Arms & shoulders (Sat); easy cardio Wed/Fri (`weekPlan`, Zone 2), rest Sun. At most 5 exercises a session (the spec's hard constraint; an automated check holds it). Hip thrust twice a week (separate ids `sk-thrust-a` / `sk-thrust-b`).
- Warm-up on leg days (since v3.5, section 90: knee-control items only on knee-bending days): banded lateral walk, glute bridge, single-leg balance, ankle wall stretch. The warm-up note keeps the spec's honesty rule: training helps knees that cave in during movement (dynamic valgus); it does not change bone alignment. Hourglass copy speaks of shoulder and back width, never waist reduction.
- **`noFailure` exercise flag** (any program can use it): rating a set "Max" (0 reps in reserve) on such a lift shows "Keep 1–2 reps in reserve on …" (`rateSet`, js/coach.js). Set on Skadi's hip thrusts, Romanian deadlift and Bulgarian split squat.
- The spec's progression (double progression, stall = same weight and reps twice, 10% back after a week off) matches the existing coach rules (`coachRules: true`); its escalation order (weight → rep → set → tempo → drop set/rest-pause on isolation only) lives in the exercise notes for now.

## 54. Program descriptions that sell (v1.75, 2026-10-30)
- Every program card's description follows one pattern: a line of story behind the name (Freyja claimed half the fallen for her hall; the Valkyries chose who was worthy; Skadi chose her husband by his feet; the horizon moves as you walk toward it), then what the training actually focuses on, read from the program's exercises, never a body result. About 35–45 words. French versions are written for French readers, not translated word for word.
- When adding a program, write its description the same way.

## 55. Week strip in every lifting program; cardio optional (v1.76, 2026-10-30)
- `weekPlanOf(prog)` (js/today.js): a program's own `weekPlan`, or a suggested week from its number of days (`SUGGESTED_WEEKS`: 1–2 days Tue/Fri, 3 days Mon/Wed/Fri, 4 days Mon/Tue/Thu/Sat …; other weekdays 'cardio', Sunday 'rest'). Cardio programs have none. Used by the week strip, `weeklyLiftTarget`, off days and the catch-up offer (`missedLiftDay`). Reminders still follow only programs with their own `weekPlan`. The rotation stays flexible: the plan only shapes the strip and off days.
- **Strip:** lifting days show a short label (`dayShortLabel`: Push, A, Glutes; "Lift" for one-day programs); off days show "Cardio" in a dashed, quieter style when cardio is on, else "Rest"; "Walk" is gone (steps are a daily habit). One line under the strip: "Cardio days are optional".
- **Off days** open on a rest-day card (`renderRestDay`, `#restDay`): "Recover", recovery first, your Zone 2 bpm if cardio is on, the catch-up offer, and buttons Optional cardio (zones + science, `todayMode = 'cardio'`) and Lift anyway / Lift today. The Cardio card on lifting days still opens the same zones.
- The coach's cardio tip uses this week's cardio quest target when there is one, so the tip and the quest never disagree.

## 56. First five minutes (v1.77, 2026-10-30)
- **Our pick for you** (`renderProgramPick`, `#programPick`, js/core.js): on the program menu before any program is chosen and with no workouts, one question "How many days a week can you train?" (1–2 / 3 / 4+, saved as `profile.daysPerWeek`) and a recommendation (`recommendedProgram(days, sex, goal)`: women Valkyrie / Freyja / Skadi; men Anvil / Forge (muscle, strength) or Wayfarer / Forge) with its tag, promise and "Start with …".
- **First quest:** a brand-new account's training quest is "Log your first workout" (kind `first`, target 1).
- **Install card** on Today (`renderInstallCard`, `#installCard`): iPhone Safari shows "Tap Share, then Add to Home Screen…"; Android/Chrome uses `beforeinstallprompt` with an Install button; hidden once installed or dismissed (`odyr_install_dismissed`).
- **Crew invite links:** Share sends `…/?crew=CODE`; js/main.js keeps the code in `odyr_crew_invite` through sign-up and tidies the address; `openCrewInvite` (after the crew loads on Today) opens the journey with the join form and code filled in.

## 57. Calm Today (v1.78, 2026-10-30)
- Order on Today (index.html): level + rings → install card (until installed/dismissed) → saga card → week strip → coach tip → deload/power notes → rest day or the workout → quests → habits → Cardio card → mobility. The next workout is visible without scrolling on a phone.
- Quests fold into one line (`renderQuests`: "This week's quests", a dot per quest, "1 of 3 · 3 days left"); tap to open the list (`questsOpen` for the session).
- The coach tip (`coachInsight`) shows only what matters today: stalled lift, 5+ days off, streak at risk, a badge tier within reach. Cardio and steps nudges went (quests cover them), and "up X% this cycle" (the Progress strength card shows it).

## 58. Trust basics (v1.79, 2026-10-30)
- **Real account deletion:** Settings → Danger zone → Delete my account calls the Edge Function `supabase/functions/delete-account` (deploy via the dashboard editor, JWT verification ON). It checks the caller's own token, hands any crew they started to the longest-standing other member, removes their `error_log` rows, then deletes the login; every other table follows through `on delete cascade`. If the function isn't deployed, the app offers to delete the data only and says the login stays (`handleDeleteAccount`, js/auth.js).
- **Export all my data** (Settings → Backup, `exportAllData`): one JSON file with account (email, created), profile, every program's log, activity (sessions, quests, badges, journey, habits…) and steps.
- **Privacy page** (`privacy.html`, English + French, linked from Settings → Help → Privacy, cached by sw.js): what Odyr keeps, where it lives (Supabase, GitHub Pages, Google Fonts, jsDelivr/cdnjs), who sees it (crewmates: display name and this week's numbers only), export and deletion, health and under-13 notes. No contact address yet (owner to choose one).

## 59. Odyr's Journal (v1.80, 2026-10-30)
- A short entry in Odyr's own voice for each of the 11 landmarks (js/journal.js, `JOURNAL`, written for the app; under ~95 words each). The thread: Odyr leaves Freyja and the Hearth to walk the road; each landmark teaches something (getting up in the cold, the thousandth blow, steady pace in a storm); at Odyr's Gate he leaves a mark so Freyja, whose tears turn to gold, knows he passed. French entries are written as French prose in lang/fr.js.
- Reaching a landmark unlocks its page (`journalUnlocked`; every page once a saga is complete). The journey screen lists every page, unlocked or sealed ("Reach … to read this page"); the saga card on Today says "New page in Odyr's journal" with a gold dot while any unlocked page is unread (`_journalRead`). The landmark moment mentions the new page.
- Reading (`journalModal`): the page appears sentence by sentence (ink-drying fade, opacity-only under Reduce Motion); **Listen** reads it aloud with the phone's own voice (Web Speech API, the app's language, slower and lower), Stop ends it, closing stops it.
- Sagas II+ reuse the same pages for now; new chapters per saga are in the backlog.

## 60. Stall ladder (v1.81, 2026-10-30)
- Replaces "same weight 3 sessions → hold and chase +1 rep" for every program (`stallLength`, `stallStep`, `isCompound` in js/programs.js). A stall = same top weight and same best-set reps on consecutive sessions (deloads skipped). Rungs: 2 → +1 rep (hold weight) · 3 → +1 set (`extraSet`; `beginWorkout` really adds the row) · 4 → tempo (3 s down, 1 s pause) · 5 → drop set on the last set, isolation/machine lifts only (not compound per the guide movement, not `noFailure`, not reps-based) · then → reset ~10% lighter in whole steps. Earlier rules (missed reps, missing sets, top of range, easy sets) still come first.
- The coach tip names the next rung for a lift stuck 3+ sessions. "How the coach works" has a "When a lift stalls" section (ACSM 2009 progression models; the order is labelled a coaching convention). `isStalled` (3 equal top weights) still drives deloads.

## 61. Sets per muscle (v1.82, 2026-10-30)
- Under the weekly muscle map on Progress, a fold-out "Sets per muscle" list (`muscleSetsHtml` in js/anatomy.js, from `weeklyMuscleSets`): every muscle trained this week plus the major ones, sets over the last 7 days (supporting muscles count half), a bar to 20 with a mark at 10, and In range (10–20) / Room to add / A lot (20+). This is Skadi's glute-volume rollup, for every program.
- Source in "How the coach works" → Sets per muscle: Schoenfeld, Ogborn & Krieger 2017 (doi 10.1080/02640414.2016.1210197, checked on PubMed): graded dose-response, 10+ sets per muscle the top group. The ~20 ceiling is labelled a coaching convention.

## 62. Share big moments (v1.83, 2026-10-30)
- `showMoment` takes an optional `share` card (same shape as `openShareCard`); the moment then shows a Share button (`#recordShare`, `shareMoment`) and stays 6 s instead of 3.4 s. Cards: **new record** (exercise, date, new best, previous, gain, program), **level-up** (level, rank, total XP, workouts, streak, badges), **landmark** (name, its line, saga, leagues, workouts, landmark n/10). `momentDateLine()` gives the date line.
- `drawShareCard` now treats `rows` / `rowsTitle` as optional (moment cards have none; the first version failed with "Could not create the image"). The automated check draws every moment card for real.

## 63. Goals and their science (v1.84, 2026-10-31)
- Five goals (`userGoal()`): fatloss, muscle, **recomp** ("Lose fat and build muscle"), strength, general (now labelled **"Maintain and stay fit"**). Recomp is treated like muscle for program picks and generated programs (`GEN_GOALS.recomp`), its quests are habits + steps, and its cardio default is Standard.
- Protein habit follows goal and bodyweight (`PROTEIN_RANGE`): general 1.2–1.6 g/kg, muscle and strength 1.6–2.2, fat loss and recomp 1.8–2.4 (our pick within the ISSN 2026 ranges). The fat-loss eating habit caps the deficit at ~500 kcal (Murphy & Koehler 2022); maintain eats around maintenance.
- "How the coach works" has a section per goal (`COACH_SCIENCE` entries with `goal`); `scienceSections()` puts the user's own goal first, open, under a gold "Your goal" label.
- Sources refreshed against PubMed on 2026-10-31 (prefer reviews from the last ~5 years; keep an older paper only when nothing newer answers the question): Pelland 2025/2026 (sets and frequency; supporting muscle = half a set fits best), Held 2026 umbrella review + Lundberg 2022 + Ferraro-Farro 2026 (new "Cardio alongside lifting" section: no loss of muscle or strength, lift first), Deng 2026 (intervals vs steady cardio, replaces Wewege 2017), Aragon 2026 ISSN position stand (diets and protein), Helms 2023 (surplus size), Tagawa 2021 (protein dose), Moesgaard 2022 (periodisation).

## 64. Plain sign-in errors (v1.85, 2026-11-01)
- Supabase returns technical English errors ("email rate limit exceeded"), which showed as-is on a French sign-up screen. `authMessage(error)` (js/auth.js, `AUTH_MESSAGES`) maps them by error code, falling back to the message text: email rate limit, request rate limit, wrong email or password, email not confirmed, account already exists, weak password, same password, invalid email, no connection; anything else gets a generic line (and a console warning). All auth calls and the Settings password reset use it.
- The cause of "email rate limit exceeded": Supabase's built-in email sender allows only a few emails an hour for the whole project (confirmation is ON). Fix in the dashboard: turn off Confirm email (Authentication → Sign In / Providers → Email) or set up custom SMTP (Authentication → Emails → SMTP Settings, e.g. Brevo), then raise Authentication → Rate Limits.
- v1.86: chart axis titles and tooltip callback text were still English in French (the `i18n` Chart.js plugin only translated labels and dataset names). The plugin in js/core.js now also translates every `scales.*.title.text` and wraps each tooltip callback so its returned text goes through `tr`. New charts get this for free; just add the English text to lang/fr.js.

## 65. Walkthrough refresh (v1.87, 2026-11-01)
- `tourSteps()` (js/coach.js) now has 10 stops: level, rings (the score in the middle is explained here, no separate stop), journey card, week strip, start (lifting / cardio program / rest day), weekly quests, steps, habits, the Progress tab, the Settings tab. The rings title and text follow the program and cardio setting (Two rings when cardio is Off; "Cardio sessions" on cardio programs), and the week text drops "optional cardio" when cardio is Off. Stops whose target isn't on screen are skipped as before.
- When a Today card is added or removed, update the walkthrough too; the automated check fails if the journey, week, quests or Settings stop goes missing.

## 66. Fewer sets when time is short (v1.88, 2026-11-02)
- Under each exercise in workout mode (`setActionsHtml`, js/workout.js): **− Remove set** (the last unticked set; never a ticked one, never the last set), **Skip the rest** (once a set is done: drops the unticked sets, the exercise counts as finished and the next comes into focus) and **+ Add set**. Buttons stay on one line (`.wo-add-row`).
- Below the exercises: **Short on time? One set of each** (`shortOnTime`, `#woShort`): started exercises keep their done sets, unstarted ones keep their first set, so you can get through everything once or save time for Zone 2 at the end. Shown only while there is something to trim; sets can be added back.
- Skipped sets simply aren't logged, so next time the coach's usual "Complete all N sets" rule applies (no penalty beyond that).

## 67. Period check-in (v1.89, 2026-11-02)
- Optional for women: Settings → Period check-in (`profile.cycleCheck`, the setting only shows when the form says female). When on, the workout check-in gets one more line, "Period symptoms: Strong / Mild / Not today" (`PERIOD_QUESTION`, `readinessQuestions()`). Strong → the session is 'low' (about 10% lighter, one set fewer); Mild → never a 'high' push day; otherwise unchanged (`readinessLevel`).
- Privacy: the answer only sets that day's level; `confirmReadiness` drops it before the workout is stored, and sessions keep only the level. privacy.html says so.
- "How the coach works" → Period symptoms (`women: true`, shown to women only): McNulty 2020 (performance changes trivially across phases; go by the individual), Blagrove 2020 (strength barely changes), Li 2026 (exercise eases PMS pain, fatigue and mood).
- Owner's decision: keep it to this one line. No period calendar, predictions, fertility or phase-based training: that would turn Odyr into a health tracker and the evidence doesn't support phase-based plans.

## 68. Short first tour + one-time tips (v1.90, 2026-11-02)
- First visit: a 3-stop tour (`SHORT_TOUR`: start, rings, the tab bar "Everything else"). Settings → Help → Replay runs the full 10-stop tour (`startTour(true)`, `tourFull`). `allTourSteps()` holds every stop; stops used by the short tour have an `id`.
- One-time tips (`COACH_TIPS`, `queueTip`, `todayTip`, js/coach.js; `#coachTip` in index.html): one line with a gold dot and "Got it", above the bottom bars (higher in workout mode so it clears the rest timer). Shown once each (`workout_data._tips` {id: date}), one at a time (queue), hidden when the screen changes.
  - Workout: `wo-first` (when a workout opens), `wo-effort` and `wo-rest` (first ticked set), `wo-summary` (first summary).
  - Today/Progress via `todayTip`: only after the first workout and the tour, at most one per visit: `journey` (leagues gained since the last visit), `quests`, `restday`, `progress` (lifting programs with data).
- Settings → Help → Show tips again (`resetTips`). A new feature that needs explaining gets a tip here rather than a tour stop.

## 69. Calmer Today: one hero, then a grid (v1.91, 2026-11-11) — supersedes the order in section 57
- Testers found Today overwhelming (~2,000px, 14 equal cards, workout below the fold) and preferred Progress's look. Today now fits about one phone screen:
  - **Hero** (`#liftView.focus-card`): weekday · Up next / Your pick (`#todayKicker`), the session name (`#todayTitle`), meta + week select, the muscle map, the hint, Start. Other days (`#dayStrip`), power note, warm-up and the exercise list fold into `<details id="focusMore">` ("Exercises, warm-up and other days"; "Session plan" for cardio programs).
  - Then the week strip (quiet, no legend), the coach insight, **rings row** (`renderTodayHero`: small rings `.ring-tile`/`.rt-fg`, Steps is `.hl-open`, the score is a pill `.hero-score` in the row header), the saga card, and **tiles** (`.today-tiles`, 2 columns, `grid-auto-flow:dense`): quests, habits, level (`#levelTile`, `.hero-level`), cardio. An opened quests/habits card spans the full width. Install card and mobility sit at the bottom.
  - Streak and badge count left Today (they live on Progress).
- Deload and rest-day cards still replace/precede the hero as before. New Today cards should be a tile or fold into the hero, not a new full-width card.

## 70. Gold body scan (v1.92, 2026-11-11)
- The owner wanted the futuristic feel of a sci-fi medical HUD (skeleton scan, sweeping line, reticles, callouts) without losing the theme. Translated into Odyr's gold and ivory (no green): `bodyScanHtml({ main, extra, sets, key, compact, kicker })` in js/anatomy.js draws a dim body with the lit body on top, revealed by a gold line sweeping down (`clip-path`), gold corner brackets over a faint gold grid, then a DM Mono readout of sets per muscle with dotted leaders (`scanSets([[name, sets]])`, supporting muscles count half; top 4 on Today, 6 on the summary).
- Used on Today's hero ("Body scan", sets from the prescription) and the post-workout summary ("Scan complete", sets actually done). The sweep plays once per session per `key` (`scansPlayed`), so re-renders show it settled. Reduce Motion: fades, no sweep.
- Next HUD ideas the owner saw (not built): reticle tick marks on the rings, a scanner-style new record, the rest timer as a reticle. Keep the HUD look to these few places; Today must stay calm (section 69).

## 71. Turning 3D body on Progress (v1.93, 2026-11-11)
- The owner wanted the clip's 360° turning anatomy. It lives on Progress, in "This week's muscles" (`renderMuscleWeek` → `mountBody3d` in js/body3d.js): a slowly turning 3D body (a full turn every ~14 s) with the muscles trained in the last 7 days in gold (dim bronze for 1–2 sets, full gold at 10+, same weights as the flat map), a faint ivory skeleton inside, gold corner brackets, a grid and two gold rings under the feet. Drag to turn (pauses ~2.5 s after a drag), tap a muscle to open its exercises (raycast → `openExerciseLibrary(group)`). It renders only while on screen (IntersectionObserver, page visibility); Reduce Motion stands it still (drag still works).
- Model: `models/body.glb` (~1.7 MB), built by `tools/build-body.py` from BodyParts3D 4.0 (© DBCLS, **CC BY 4.0**, credit line on the card and in `licenses/BodyParts3D.txt`), via the Somakine web pack (github.com/ivershuo/somakine, data-packs/bodyparts3d-musculoskeletal). One mesh per Odyr group named `g_<id>` (GLTFLoader strips ':' from names), `rest`, `bone`. BodyParts3D has **no rectus abdominis and no latissimus dorsi**, so `build_abs` / `build_lats` in tools/build-body.py generate them as fitted shells on the torso surface (`TorsoSurface`: radius by height and angle from the surrounding bones/muscles, max-filtered so shells never sink): a six-pack with three tendinous lines in `g_ab`, a lat fan from the lumbar spine and iliac crest to the armpit, merged into `g_ub`. Approximate, not scanned. It is a male body for everyone (no female BodyParts3D).
- Three.js r147 UMD (`three.min.js` + `examples/js/loaders/GLTFLoader.js`, jsDelivr) loads only when the card renders; the service worker caches it and the model after the first view. The flat 2D map stays underneath as the fallback (no WebGL, offline before the first load, any error). An automated check verifies the model has a mesh per group and stays under 2.5 MB.

## 72. Prologue: the story of Odyr (v1.95, 2026-11-12)
- Owner's idea: a short preface that sets the context and starts the journey. UX decision (owner agreed): show it **once, right after a new account is created** (in `routeAfterLogin`, before profile setup, remembered per account on the phone as `odyr_prologue_<userId>`), not before sign-in; four panels (onboarding stories lose people after 3–4); tap anywhere to continue (no auto-advance); a quiet **Skip** top right; **Begin the journey** on the last panel. Also reachable from "The story of Odyr" under the sign-in form and Settings → Help.
- js/prologue.js (`PROLOGUE`, `showPrologue(onDone)`, `prologueNext`, `finishPrologue`), `#prologueScreen` (SCREENS key `prologue`). Words rise one by one like the opening quote (translated with `tr` first, panel marked `data-no-i18n`). Art per panel: the Odyr ring drawing itself, gold tears falling over a hearth, the traveller walking a road (`animateMotion`), the ring again. Reduce Motion: fades only.
- Text: panels 1–2 follow the Norse sources (Óðr, Freyja's far-travelling husband who could not stay still; Freyja weeps tears of red gold for him). Panel 3 ("The road made him who he was. Not where it led: the walking.") is Odyr's own framing, not a claim about the myths. French written for French readers in lang/fr.js. The journal (section 59) continues the story at each landmark.
- v1.96 (owner: more refined writing, richer visuals, a voice): new text ("Before there were roads, there were wanderers…", "…every tear fell to earth as gold.", "He never found the end of the road. He found something better: who he became by walking it.", "This is Odyr. Your road begins here, and every step you take is yours to keep."), French rewritten to match. Gold dust drifts up through every panel; panel 1 the mark inside a slowly turning reticle; panel 2 a flickering ember, tears that land and ripple; panel 3 a mountain horizon and the traveller's glowing walk; panel 4 the mark over a rising sun. Panels cross-fade. (A Listen button read the panels aloud in v1.96–1.97; the owner disliked the voice and it was removed in v1.98: the prologue is text and visuals only.)

## 73. Narrator voice by sex, with a choice (v1.97, 2026-11-12)
- The narrator (journal Listen; the prologue had it until v1.98; js/journal.js `narrationVoice`, `narrationPitch`) speaks with a male voice for men and a female voice for women: sex from the profile, else the one remembered on the phone before sign-in (`odyr_gender`), else the phone's default. Voices are ranked: Premium/Enhanced first, then natural names (`MALE_VOICES` / `FEMALE_VOICES` order: Daniel, Arthur, Aaron… / Ava, Samantha, Allison…; French Thomas / Audrey, Amélie…), novelty voices never (`NOVELTY_VOICES`). Male pitch 0.82, female 1.0.
- **Settings → Experience → Narrator voice** (per phone, `odyr_voice`: Automatic / Male voice / Female voice, with "Hear it"): the choice wins over the profile, whatever the user's sex.
- Fixed in the same version: in English `LOCALE` is undefined, so the journal's Listen crashed on `LOCALE.slice`; `speechLocale()` now falls back to the phone's language.

## 74. Home programs: Hearth and Hearthfire (v1.98, 2026-11-12)
- No gym needed: bodyweight, resistance bands (loop bands + a long band with a door anchor), a backpack, a chair/sofa and a wall; men also benefit from a doorway pull-up bar. Two 45-minute sessions (`days: ['Session A','Session B']`) alternated three times a week (A B A, then B A B). `alternating: true` makes the week strip show "Lift" on Mon/Wed/Fri (`dayShortLabel`) since the rotation decides A or B. `home: true`, level 1 (Beginner), equipment "Bands + backpack", `thresholds: null` (no tiers: home loads vary), every exercise `unit: 'reps/+kg'` (backpack weight in the +kg box), `coachRules: true`.
- **Hearth** (men, upper body first, legs twice a week): A = feet-elevated push-up + table inverted row, pike push-up, backpack Bulgarian split squat, band lateral raise + band face pull, band curl + chair dips; B = pull-ups + deficit push-up, single-leg RDL, band overhead press, band pull-apart + side-lying hip abduction, single-leg calf raise, dead bug.
- **Hearthfire** (women, glutes three times a week, shoulders and back for the frame): A = single-leg hip thrust, backpack Bulgarian split squat, B-stance RDL, band lateral walk + side-lying hip abduction, incline push-up + band row, band lateral raise; B = banded frog pump, backpack step-up, towel slide leg curl, single-leg glute bridge, band lat pulldown + prone Y-T-W, band overhead press, single-leg calf raise.
- Same alignment primer as the `warmup` of both (short-foot holds, wall angels, chin tucks, dead bug, glute bridge, band pull-apart) and cues (arch lifted, knee over the second toe, ribs over the pelvis, chin tucked); cool-down in the warm-up note. Pairs (supersets) use a 0.5 min rest on the first exercise so the app's time estimate reads ~45 min. Every set 0–3 reps short of failure; progression: backpack load → 3 s lowering → pause → harder version.
- New guide rules: pike push-up/handstand → vpress; lateral walk/monster walk/clamshell → abduction; frog pump → bridge; pull-apart/Y-T-W → reverseFly.
- "How the coach works" → **Training at home** (Lopez 2021 doi 10.1249/MSS.0000000000002585; Kikuchi & Nakazato 2017 10.1016/j.jesf.2017.06.003; Lopes 2019 10.1177/2050312119831116; Plotkin 2023 10.3389/fphys.2023.1279170) and **Alignment work** (Hara 2023 10.3233/BMR-210374; Khorramroo 2026 10.1186/s13102-026-01707-8; Sepehri 2024 10.1186/s12891-024-07224-4; Raghava Neelapala 2020 10.1519/JPT.0000000000000214), all checked on PubMed 2026-11-12, with honest limits (posture angles improve but pain/function inconsistently; hip strength helped knees without changing measured alignment; no bone-shape change; glute shape partly genetic; no spot reduction).
- `renderWorkoutCard` now skips a card that isn't on screen (a check rated a set with no card rendered).

## 75. French says "tu" everywhere (v1.99, 2026-11-12) — supersedes the "vous" rule in sections 24 and 46
- Owner: French addresses the user in the second person singular. Every French string in `lang/fr.js` (screens, coach notes, science, tips, tour, prologue, journal, quotes: ~425 lines) and the French part of `privacy.html` now use "tu", "ton/ta/tes", "toi", tu imperatives ("Touche", "Réessaie", "Choisis", "Assieds-toi") and questions ("Peux-tu…"). Attributed quotes stay word for word (Boileau keeps "remettez votre ouvrage").
- **New French text: always "tu".** The conversion script lived in the session scratchpad (word lists for imperatives, "vous + verb", ton/ta by noun gender); for new strings just write them with "tu".

## 76. Faster first workout + guest accounts (v2.0, 2026-11-12) — supersedes the program-menu step in section 56
- From a review of the whole app: a new user went through ~8 screens before the first set (sign-up, 4 prologue panels, profile, a 12-program menu, Today, check-in, workout).
- **Profile setup asks "Days a week you can train"** (1–2 / 3 / 4+, `setProfileDays`, `profileDays`, stored as `profile.daysPerWeek`). For a brand-new account (no program, no workouts) `handleProfileSave` starts `recommendedProgram(days, sex, goal)` and opens Today; anyone else lands on the menu as before. Height is optional (BMI only shows when there is one). Button: "Start my journey".
- **Today before the first workout:** never opens on the rest-day card (`firstWorkout` in `renderToday`), kicker "Your first workout", and under the hero "Picked for 3 days a week · Change program" (`renderTodayPick`, `#todayPick`, goes after the first workout).
- **Guests** (`isGuest`, `startAsGuest`, `refreshGuestStart` in js/auth.js): "Try it first, no account needed" on the sign-in screen signs in a Supabase **anonymous user** (same `user_data` row and RLS as anyone). The button only shows when the project allows it (`/auth/v1/settings` → `external.anonymous_users`, remembered as `odyr_guest_ok`). **Owner must turn on** Authentication → Sign In / Providers → "Allow anonymous sign-ins". After the first workout a "Save your progress" card shows on Today (`renderGuestCard`, `#guestCard`); Settings → Account shows "Guest, no email yet" and a Save button instead of Reset password. Saving (`guestModal`, `saveGuestAccount`) adds email, then password to the same user (`updateUser`), so nothing moves; if the project asks to confirm email changes, it says to open the link first. Logging out as a guest warns that the training is lost.
- Coach insight fix: `nearestBadge` only nudges toward badges already under way (a new account used to see "Iron Comeback is close").
- Version numbering moved to 2.0 here (after 1.99).

## 77. Lighter launch + calmer rest days (v2.1, 2026-11-12)
- **French only for French:** an inline script at the top of `<body>` (same choice as `storedLang`/`phoneLang` in js/i18n.js: `?lang=`, `odyr_lang`, then the phone) writes `<script src="lang/fr.js">` only for French (and under `?test`). English phones no longer download 200 KB of French. A new language needs adding to that script too. sw.js still precaches the pack so French works offline.
- **Chart.js on demand** (`whenChartReady(redraw)` in js/core.js): returns true when Chart.js is there; otherwise loads it once and calls `redraw`. Used by the lift chart, bodyweight chart and steps chart. The French chart plugin registers once it loads (`registerChartI18n`). Test pages still load Chart.js up front. New charts: `if (!whenChartReady(() => drawIt())) return;`.
- **supabase-js pinned** to 2.118.0 (`dist/umd/supabase.min.js`). Upgrade on purpose: change the URL, run the checks, deploy. Pick a version at least two weeks old.
- **Service worker:** same-origin files are still network first, but after 3 s on weak signal (`NETWORK_WAIT_MS`) the saved copy opens the app while the download finishes and refreshes the cache.
- **Rest days** (`todayOffDay(prog)` in js/today.js, used by `renderToday` and `coachInsight`): the rest card shows only when the plan says rest/cardio, the user has trained before, and the last workout was under 5 days ago (otherwise the workout comes first, so "Recover" and "6 days since your last workout" never appear together). While the rest card shows, the coach card gives no stalled-lift advice.

## 78. Two devices, quieter set controls, Steps "Connect" (v2.2, 2026-11-12)
- **Saves merge across devices** (js/sync.js, `mergeWorkoutData`, `cloudAt`): the app remembers the cloud's `updated_at` it last read or wrote (`cloudAt`, also kept in the phone's copy). Before each save it reads just `updated_at`; if another device saved in between, it reads `workout_data`, merges, then upserts (`.select('updated_at')` gives the new `cloudAt`). On load, a phone copy with unsaved changes is merged with a cloud copy that moved on (it used to be all-or-nothing by clock time, which could drop a workout logged offline).
  - Merge rules: lists in `UNION_LISTS` (`_sessions`, `_bodyweight` one per day, `_archive`, `_badgeLog`, `_habits`) keep both sides' entries (same content = same entry; dated lists sorted by date). A week's lift entry (`{ kg, sets, date }`) is kept whole, the more recent winning. Other keys are merged key by key; for anything else this device wins. A deletion made on one device can come back if the other device saved in between (rare; better than losing a workout). A new list of things that happened should go in `UNION_LISTS`.
- **Set controls** (`setActionsHtml`): small "− Set" / "+ Set" chips at the right and a quiet "Skip the rest" link, shown only on the exercise in focus (or one opened by tap).
- **Steps ring**: until any steps exist (Shortcut or typed), it shows "Connect" over a dashed ring instead of 0/10k; it still opens the Steps view.
- The sound check forces `visibilityState` to visible, so it no longer fails when the test window is hidden.

## 79. Rewards step by step (v2.3, 2026-11-13) — supersedes the level/score placement in sections 39, 55 and 69
- From the app review: too many reward systems on day one. Now (`revealed(feature)`, `REVEAL_RULES`, `revealDaysLeft` in js/rewards.js; opened once and kept in `workout_data._reveal` {feature: date}):
  - **Week one:** workouts, rings, the journey card (the journal already opens landmark by landmark), habits, cardio.
  - **Quests** after the 3rd workout (`renderQuests` shows nothing before; quest completions before that are recorded quietly, no moment). The `quests` tip announces them.
  - **Badges** two weeks after the first workout. Before that they are earned and dated quietly (no minting moments, no badge nudges in the coach card or during workouts); the trophy room shows the level and XP plus "Badges open after two weeks of training · N days to go". The `badges` tip announces them.
  - Accounts that trained before v2.3 (no `_reveal` yet and at least one workout) keep everything (`'before'`).
- **Score and level left Today.** The rings row has no score pill and the level tile is gone. Progress holds both: the level hero (with "N badges · Trophy room ›" and pinned medals once badges are open) and a **Score** tile (opens the score sheet) in place of the Badges tile. The weekly recap still shows the score. Walkthrough: no level stop; the rings text no longer mentions the score.
- Today's tiles: a tile left alone at the end of the grid spans the full row (`layoutTodayTiles`).

## 80. One body on Today (v2.4, 2026-11-23) — supersedes the Today scan in section 70 and the Progress placement in section 71
- Owner: the flat scan on Today and the 3D body on Progress were redundant. There is now **one turning 3D body, in Today's hero** (`renderTodayBody(session, restDay)` in js/anatomy.js, inside `#todayMuscles`), with a **Session | This week** switch (`bodyMode`, `setBodyMode`). Session shows the sets planned today; This week shows the last 7 days (`weeklyMuscleSets`), "Not trained this week" and the fold-out **Sets per muscle**. Brightness follows sets; tapping a muscle opens its exercises; the BodyParts3D credit stays under it (CC BY).
- Rest days: the same element moves under the rest card (`#restBody`) and opens on This week. Cardio programs show This week only, and nothing when no lifting was logged. The Progress card (`#muscleWeekCard`) is gone. The post-workout summary keeps its flat "Scan complete".
- Loading: the flat map shows first; Three.js and the model start 900 ms later, never with Data Saver (`navigator.connection.saveData`), and are cached after the first view. `mountBody3d` keeps one load at a time (`body3dMounting`), and a ResizeObserver keeps the canvas right when the card moves.
- v2.5: a one-line **colour legend** under the body (`.bh-legend`): dark to gold, `0 · 3 · 6+ sets` on Session and `0 · 5 · 10+ sets` on This week. `BODY_FULL` holds both scales, and `bodyWeights` uses it, so colour and legend cannot disagree.

## 81. Saga batch 1: alive during training (v2.6, 2026-11-23)
- From the saga review (backlog holds batches 2 and 3: Trials, Crossroads, Relics; Sagas II–III, Freyja's letters, crew expeditions, a saga written from your log).
- **Fake travel fixed:** Today could draw before steps loaded, then report them as "+N leagues". `renderSagaCard` and `checkLandmarks` now wait for `stepsLoaded`, and the remembered total never goes down.
- **Workout card:** `#todaySaga` / `sessionSagaLine()`: "+20 leagues · 42 to Iron Pass", or in gold "This session takes you to Iron Pass".
- **Summary:** `summarySagaHtml` + `playSummarySaga`: the traveller walks this workout's leagues (`summary.leagues {from, to}`); taps through to the journey; remembers the total so Today doesn't announce it again.
- **Rest-Fire Tales** (`REST_TALES` in js/journal.js, `restTale()`): fireside lines about the current stretch, shown in the rest bar only. One new line per workout, the same one across its rests, four per stretch (10 stretches), max 100 characters; `_tales` {"saga-stop": lines seen}, `activeWorkout.tale`. Inspired by temptation bundling (Milkman 2014, doi 10.1287/mnsc.2013.1784): the story is only available while training.
- **Cliffhangers** (`JOURNAL_HOOKS`): each page ends on the thread of someone walking ahead of Odyr, ending at the Gate with a warm gold tear (Freyja got ahead of him: Saga II's opening). The newest page shows the leagues to the next landmark.
- **Logout fix (same version):** `signOutAndReset` now clears steps and crew, which used to carry over to the next account logged in without closing the app.
- **Rest buttons (same version):** a later `.rest-actions` rule for the rest-day card had shrunk the timer's −15s / +15s / Skip buttons; `.rest-bar .rest-actions` makes them full width again.

## 82. Saga batch 2: Trials, Crossroads, Relics (v2.7, 2026-11-23)
- js/trials.js (loaded after journal). Stored in `workout_data._saga = { paths: {"saga-crossroad": id}, trials: {"saga-stop": {name, kind, target, start, base, stop, saga, path?, done?}} }`.
- **Trials:** one per stretch of road, opened after the first workout (`currentTrial`), measured from the log (`trialCount`: workouts, sets, record, cardio, steps, habits). `base` keeps what was done before the Trial began from counting. Definitions fall back to something winnable (`trialDefinition`: no cardio, no steps connected, no lift history, cardio program). A missed Trial never blocks the road and stays open on the journey screen. Finished ones are detected in `checkTrials` (called from `checkQuests`).
- **Crossroads:** on stretches 3–5 and 6–8 the road splits into The Mountain (strength), The Coast (endurance), The Forest (habits); `pendingCrossroad`, `openCrossroads`, `choosePath`, sheet `crossroadsModal`. The choice sets the next three Trials (`PATH_TRIALS`) and a line of story. "Decide later" leaves the card on Today and holds that stretch's Trial until a choice.
- **Relics:** one per stretch (`RELICS`, a gold coin stamped with a rune, `relicSvg`), earned with a moment, shown in a grid on the journey screen, and as a gold ring around the landmark on the map. They add no XP or leagues, on purpose: no new currency.
- Saga card: one Trial line (`sagaTrialHtml`) and the fork button (`sagaForkHtml`). The workout summary shows the Trial too.

## 83. Saga batch 3: a story that lasts (v2.8, 2026-11-23)
- js/sagas.js (after trials). **Three worlds**: I The Road North (original files), II The Golden Trail, III The Way Home (`LATER_SAGAS`, `sagaWorld(saga)`, `landmarksOf`); each has 11 landmarks and pages, 11 cliffhangers, 30+ rest tales, 10 relics (same runes), 2 crossroads. After III the worlds come round again (`worldIndex`). Plot: the gold tear leads Odyr north; a grey figure has been gathering Freyja's tears; she is the Valkyrie watcher, who kept them so he could find his way; he turns home; Freyja stopped searching because she went back to keep the fire lit; the last page ends with her lacing her boots: "Which way?"
- Journal page ids run across worlds (`world × 11 + page`, so saved Saga I reads still work); the journal shows one saga at a time with a switch (`journalView`).
- **Freyja's letters** (`FREYJA_LETTERS`, `pendingLetter`, `letterModal`): one letter after 7+ days without a workout, on the saga card, once per break (`_letters` {last workout date: read date}). Warm, never a guilt trip.
- **Crew expeditions** (js/crews.js): the weekly ship now has a named destination (`crewExpedition`, the same for the whole crew); reaching it gets a moment once a week (`checkExpedition`, `_expeditions` {monday: place}).
- **Your Saga** (`sagaChapters`, `chapterLines`, `yourSagaHtml`, journey screen): one chapter per landmark passed, written from the user's own log: days and workouts, comebacks, the most improved lift, dawn sessions, Relics. Recomputed, never stored.

## 84. Instant start (v2.9, 2026-11-23)
- Owner: a long wait after the opening quote. Measured: rendering Today takes ~60 ms, but Supabase answered in 9.6 s and 24 s on a cold request, and the app waited for it behind the skeleton screen.
- **`quickStartFromCache()`** (js/sync.js, called first in `checkAuth`): a returning user with a complete profile and a program opens at once from the phone's copy (`wt_cache_<id>`). The session is then checked in the background; no session while online returns to sign-in, and another account resets the state (`resetAccountState`, js/auth.js). Skipped for `?test`, recovery links and first logins.
- **`refreshFromCloud()`**: same version: nothing; newer cloud and no local changes: replace; local changes or a workout in progress: `mergeWorkoutData` then save. Views refresh only when no workout or input is active.
- **Steps** are remembered per account (`wt_steps_<id>`, `restoreSteps`), so rings and leagues are right before the network answers.
- The 3D body now loads 1.4 s after the quote has left. `journalUnreadCount` no longer recomputes the journey per page.


## 85. Wander breaks (v3.0, 2026-11-25)
- Owner's idea (sits all day, forgets to move), checked by the idea coach: a reminder to get up and walk ~10 minutes after each stretch of sitting. **Off for everyone until turned on** (Settings → Reminders → Wander breaks, `nudgePrefs().move`, default false). When on: sitting time 45 / 60 / 90 min and work hours (from 05–13, until 12–22), stored as `profile.moveBreaks {every, start, end}` (`moveBreakPrefs`); weekdays only.
- `moveBreakTimes()` gives the minutes of each break: start + sitting time, then every sitting time + 10 min, while the break ends by the end of the work day (45 min, 9–17 → 8 a day). `planNudges` writes them as `scheduled_pushes` rows of kind `move` for the next 7 days (title "Time to wander"; first and last break of the day get `MOVE_FIRST` / `MOVE_LAST`, the others take turns through six `MOVE_LINES` in Odyr's voice, via `moveLine`); today skips breaks from a logged workout's start until 2 hours after it. `rest-push` already sends any kind (tag `reminder-move`), so no server change. ~40 rows a week per user.
- **Suggested by goal, never switched on:** for Lose fat, Lose fat and build muscle, and Maintain (`MOVE_GOALS`, `moveBreaksSuggested`), Settings shows "Suggested for your goal" under the toggle and Today shows the one-time tip `move` (`suggestMoveBreaks`, after the first workout and the tour, one tip per visit).
- Pomodoro is 25 min work / 5 min break; 45 / 10 is the owner's pick between the trials (5 min every 30 min lowered blood sugar most) and a work day. "How the coach works" → Wander breaks: Duran 2023 (10.1249/MSS.0000000000003109), Loh 2020 (10.1007/s40279-019-01183-w), Buffey 2022 (10.1007/s40279-022-01649-4), checked on PubMed 2026-11-25.
- Needs Rest Alerts on (Home Screen app), like every reminder.

## 86. Body colours in four clear steps (v3.1, 2026-11-25) — supersedes the gold blend and gradient legend in sections 71 and 80
- Owner: the 3D body's colours must be easy to tell apart. The smooth bronze→gold blend made 1 set look untrained and 2 sets look like 4. Now four steps, shared by the 3D body, the flat map and the post-workout scan (`BODY_STEPS`, `BODY_COLORS`, `bodyStep`, `bodyWeights` in js/anatomy.js; `BODY_FULL` is gone):
  - Untrained `#2a231e` · Started `#5a4231` (muted bronze) · Building `#c08a5a` (copper) · Full `#f2c65c` (gold). Lightness (CIE L*) 14 → 30 → 62 → 82, so the steps read apart for colour-blind users and in greyscale. An automated check fails if two steps come within 15 of each other.
  - Session: 1–2 / 3–5 / 6+ sets. This week: 1–4 / 5–9 / 10+ (the 10–20 target range). 20+ stays gold; "Sets per muscle" says "A lot".
  - 3D (js/body3d.js `paintBody3d`): each muscle glows softly in its own colour (emissive 0.12 / 0.3 / 0.3 of the step colour) so the shaded side keeps its step; only Full gets an extra gold shine. Started is muted on purpose: brighter copper looked like Building once lit.
- **Legend:** three dots with numbers (`bodyLegendHtml`). Tapping a dot keeps only that step lit (`bodyFocus`, `setBodyFocus`; tap again or switch Session/This week to clear), on the 3D body and the flat map.
- `tools/body-preview.html` (local only, not linked from the app) renders the 3D body front/side/back with sample steps; add `?grey` for greyscale. The preview pane's screenshot can't capture WebGL, and the test page loses its WebGL context, so use this page to check body colours.

## 87. Female 3D figure + Body setting (v3.2, 2026-11-25) — supersedes "male body for everyone" in section 71
- `models/body-female.glb` (~500 KB) is built by `tools/build-body-female.py`, run headless in Blender 4.5.9 LTS with the MPFB 2.0.18 extension (both installed on the owner's Mac on 2026-11-25; Blender came from an official mirror, checksum and Apple notarization checked). MakeHuman/MPFB exports are CC0 (`licenses/MakeHuman.txt`).
- The figure: athletic and clearly female (macros muscle 0.6, weight 0.5, proportions 0.8, cup 0.5; shape targets for a narrower waist, fuller hips and glutes, softer shoulders), arms lowered to the male pose, sized and placed in the male model's frame. The face is smoothed into a featureless mannequin head and the nipples smoothed away; the bust keeps its shape. The owner asked for a clear female shape.
- Regions are rules, not anatomy: each vertex's strongest rig bone (MPFB skin weights) + height landmarks (bust from the nipple markers, hip joint, armpit, neck) + which way the skin faces (thigh facing forward = quads, back = hamstrings, toward the other leg = adductors; upper arm front = biceps, back = triceps …). Labels are set per original quad, then split into triangles, so borders follow the mesh rows; a majority filter tidies edges. Chest is only the band above the bust; bust, head, hands, feet and the genital area are never a group. A first attempt copied the nearest male muscle onto her skin and left glutes and calves blank, which is why rules are used.
- The GLB ships smooth normals (body3d.js only computes normals when a model has none), so region borders don't show seams. No skeleton inside.
- **Body figure** setting (Settings → Experience, per phone, `odyr_body`: Automatic / Female / Male; `bodyChoice`, `setBodyFigure`; `bodySex()` reads it first, then the profile). The flat map and the 3D body both follow it; `bodyFigure()` / `BODY_MODELS` pick the model, `loadBodyModel(figure)` caches one load per figure. The credit line under the body follows the figure.
- `tools/body-preview.html?female` (add `&all` to light every group, `&debug` for one colour per group, `&grey` for greyscale) renders the figure front/side/back.

## 88. A matched pair of 3D figures (v3.3, 2026-11-29) — supersedes the models in sections 71 and 87
- Owner: the anatomical BodyParts3D male and the smooth MakeHuman female clashed; they wanted one set in one style, the man more masculine, the woman more feminine and curvy. No free matched pair with a usable licence exists (researched: CheRa has no male; Z-Anatomy is CC BY-SA and male only; a paid CGTrader pair forbids extractable files), so both are now built by `tools/build-body-pair.py` (headless Blender 4.5 + MPFB, CC0, `licenses/MakeHuman.txt`) from the same base body: `models/body.glb` (male: muscle 0.78, V-shape, broader shoulders, more pectoral/lat) and `models/body-female.glb` (female: hourglass targets as in section 87). ~570 KB each. BodyParts3D, `tools/build-body.py`, `tools/build-body-female.py` and the skeleton are gone; the credit line reads "3D figure: MakeHuman (CC0)".
- Settings must be set on the figure's own properties (`HumanObjectProperties.set_value`, then `TargetService.reapply_macro_details(human)`); passing a dict to `reapply_macro_details` is silently ignored (the first build came out as two identical default bodies).
- Same regions for both (section 87 rules), plus: his chest is the whole pectoral (no bust rule); the trapezius is a kite from the mid back widening to the shoulders; the lower back is two columns narrowing as they rise.
- The muscle look: vertex labels get a majority filter (`smooth_vertex_labels`); triangles whose corners belong to different groups are cut through their edge midpoints (`cut_regions`, marching triangles) and the border lines relaxed along themselves (`smooth_borders`), so borders are smooth curves, not the mesh's stair steps. `shape_muscles` presses a 4 mm groove along every border, rounds each group up to 6 mm toward its middle (smoothstep over 4.5 cm), and presses abs lines (midline + 3 tendon lines for him, 2 softer for her) and his sternum line.
- Refinements (same version): abs taper toward the pelvis with a rounded lower end (`abs_width`); his arms hang at 3°, hers at 9° (`arm_angle`, his lats push the arms out); nipples flattened within 2.5 cm of MPFB's nipple markers (150 passes); `mannequin_head` drops the inward faces of the hollow mouth and open eye sockets, fills the holes, then low-passes the head's radius by angle around its centre (Gaussian ~15°, blended in from the jaw), so the head stays round. Don't start the head clean-up lower than `HEAD_FROM` (it caught the neck and crumpled it), and don't use plain repeated smoothing on the head (it collapsed into a beak). A faint lip line remains.
- Second refinement from the idea coach's critique: egg-shaped heads (the radius blends 75% toward an ellipsoid fitted to the skull, jaw tapering), relaxed hands (`FINGER_CURL` 24° per finger joint), quads reaching the kneecap, her glutes/hips toned down ~25%, his shoulder width setting lowered. Scene (js/body3d.js): warm key 0.72 + hemisphere 0.45, a weak right fill, two ivory rim lights from behind (1.6 and 0.9) so the figure separates from the page; per step emissive 0 / 0.12 / 0.04 / 0.22, gold roughness 0.45 metalness 0.12, others 0.6 / 0.08. More metalness darkened gold toward copper, and a brighter key light washed copper and gold to the same white in greyscale: always re-check `?grey` (front and back) after touching lights or materials.
- Third refinement: her chest is a fan from the breastbone toward the armpit above the bust (`fan_bottom`); the front of the hips belongs to the lower obliques (above the hip joint) and the quads (below), so the dark groin area is small. Clean heads took three steps: the egg blend is 90% (`r_egg`), the hole patches are re-oriented with the skin, and above the jaw the exported normals are the egg's own surface direction, faded in over 2% of the height (`egg_normals`, `HEAD_FIT`). Folded slivers where the lips and eyelids met had kept drawing eye and mouth lines through every amount of smoothing; the egg normals are what removed them.
- `tools/body-preview.html` renders either figure (`?female`, `&all`, `&debug`, `&grey`). An automated check requires every group plus `rest` in both files and each under 1 MB.

## 89. Missed sessions: rounds + top-up (v3.4, 2026-11-29)
- Owner: "if I miss a day or swap workouts, prioritise the muscles I missed." Checked by the idea coach (twice) and the reviewer. The real bug: `getNextDay` was "last + 1", so doing B instead of A silently dropped A until the next cycle.
- **Rounds** (`rotationState(sessions)` in js/today.js, `getNextDay` uses it): a round is one pass through every day of the program; Up next is the first day not done in the current round, counted from where the round started; a new round starts after the last session of the previous one, so after a catch-up the order carries on (Push missed Monday, Pull Wed, Legs Fri, Push caught up next Monday → Pull next, not Push again; forcing every round to start at A caused that repeat). Nothing expires (two sessions a week on a three-day program still reach C). `catchUp` drives the Today kicker "<Weekday> · Catch-up" above the owed session's name; no "missed <day>": the day it was skipped is rarely the day it was due. Fixed-weekday programs (Skadi, Wayfarer) keep their week strip; `missedLiftDay` already asks `getNextDay`, so the rest-day offer brings the owed session. The 8 AM reminder names `getNextDay()` for the first planned day, so it matches Today.
- **Top-up** (js/coach.js, `topUpOffer(today)`): if a major muscle (`MAJOR_GROUPS`) will end the week (Mon–Sun) short of what the week would have given on rotation (`simulateSessions` from the sessions before Monday, capped at 10 sets), today's session offers "+1 set on X" (`#todayTopUp`, "Light week for <muscle>", Add it / ×). Done sets = each session's planned sets × the share actually done (trimmed sessions count less); upcoming = the next `min(sessionsPerWeek − done this week, calendar days left)` sessions simulated with the real rotation. `sessionsPerWeek` counts the week plan's lift days (`perWeek` on programs is display text). At most +1 per exercise and 2 exercises; once per muscle per week; never in a deload, before a full first round, on one-day/cardio programs, or on an exercise the stall ladder already adds a set to. Stored per program and week in `workout_data._topUp[program][monday][group] = {added|dismissed, used, day, exIds, date}`; `topUpSets(ex, readiness, today)` in `beginWorkout` applies an accepted set once (marks `used`), never on a low check-in. Plain objects merge across devices key by key.
- "How the coach works" → Missed sessions (Schoenfeld, Grgic & Krieger 2019, doi 10.1080/02640414.2018.1555906, checked on PubMed: equal weekly volume → frequency doesn't matter; the order of make-up sessions is labelled a coaching convention).
- Checks: rounds (swap, twice a week, A/B alternation, catch-up after a full round), the pure rule `topUpCandidates`, and the real `topUpOffer` on fixed dates (normal Hearth week and a Forge catch-up week offer nothing; an empty Wayfarer week offers one set, used once, never on a low check-in; per program).
- **Balance over time** (same version; owner: "the goal is that people train in a balanced way within a program"):
  - **Real sets, swaps included:** `loggedMuscleSets(start, end, program)` (js/anatomy.js, also behind `weeklyMuscleSets`) counts the sets actually logged; `loggedExerciseName` finds what a logged id was: a swap's saved `name` (finishWorkout now stores it on swapped entries), an older swap's name from its slug among `SWAPS`, else the original exercise it replaced. Before this, swapped work was lost from the weekly body view. The top-up's "done" uses the same (`setsDoneIn`: logged sets per day, else planned × share done for older saves).
  - **Left behind** (`muscleLeftBehind`): a major muscle the program trains (≥2 sets a week on rotation) with no main-muscle sets (`mainByDate`) for 10+ days, scaled to your real pace (`max(10, days in rotation × 7 ÷ sessions a week over the last 28 days + 3)`, so twice a week on a three-day program waits ~14), while you trained in the last 4 days and are past the first round. Finished cycles (`_archive`) count, so a new 12-week cycle doesn't make every muscle look untrained; with no log in the 90-day window the count starts at the window, not the program's first session → coach card "Quads: 12 days without training. Legs trains it." (`dayFor` = the day that trains it most).
  - **Chronic shortfall** (`chronicShortfall`): in at least 2 of the last 3 weeks you trained, a major muscle got under 80% of what the rotation would have given it **for that week's number of sessions** (capped at 10). Training less often isn't flagged (a twice-a-week rotation isn't); dodging the same session or cutting the same muscles is. Coach card and the weekly recap's focus line: "<Muscle> came up short 2 of the last 3 weeks. Give <day> its full sets."
  - Deload sessions and low check-ins count at their planned sets (trimmed on purpose); weeks with a deload are skipped by `chronicShortfall`. A typed swap name the app doesn't know falls back to the exercise it replaced. Balance lines are dismissed for the week (`insightStamp`), other coach lines for the day. The recap uses the shortfall as its focus only when the week's lifting was at least ~2/3 of plan and no score part was under half. `rotationState` keeps a running set (one pass over the history).
  - Coach card order: stalled lift → 5+ days off → left behind → chronic shortfall → streak → badge. "How the coach works" → Balance over time (Schoenfeld, Ogborn & Krieger 2017; 10 days and 80% labelled coaching conventions).
- **Wording pass (same version, idea coach UX review):** "Light week" read as "deload" to lifters, so the top-up line shows the gap: "Glutes: 2 sets behind this week · +1 set on Hip Thrust" (one-time tip `topup` explains it). Balance lines are neutral and pronoun-free ("Quads: last trained 12 days ago", "Glutes: under plan 2 of the last 3 weeks") with a button that opens that day (`balanceAction` → `selectTodayDay`); tapping the line or a "Catch-up" kicker opens "How the coach works" on its section (`openScience(focus)`). No repeats: no balance line about the muscle today's top-up covers, no shortfall line in a week whose recap already said it. The rest-day offer reads "<Day> is still to do this week. It fits in today." (label "Catch-up"). French: the kicker is "Séance en attente" ("Rattrapage" sounded like resitting an exam).

## 90. Warm-ups that fit the day (v3.5, 2026-11-29)
- A tester said warm-ups didn't match the day. The audit found: Forge, Freyja, Anvil, Valkyrie and custom/generated programs had none (although the fold-out said "warm-up"); Skadi showed one glute/knee list before every day; the ramp-up went on `exercises[0]` (leg extension, lateral raise); Wayfarer's day items were shuffled; workout mode had no warm-up.
- Now (js/today.js): `warmupFor(prog, day, exercises)` = general cardio (`WARMUP_GENERAL`, the program's own `warmup.general`, home programs march in place) + the program's own items that fit the day + standard drills (`WARMUP_DRILLS`) for any region nothing prepares yet. Regions come from the day's main muscles and movement (`warmupRegions`: lower, knee = quads main, hinge = lower back main or a hinge movement, push, pull). Program items are `[name, dose, tag, days?]` with tag lower / knee / hinge / push / pull / upper (push+pull) / all; `knee` items (Skadi's lateral walk, balance, ankle stretch) show only on knee-bending days; `warmupCovers(tag, region)`.
- Ramp-up (`rampTarget`, `rampSets`, `rampLine`): the day's first weighted compound (`isCompound`), else its first weighted lift; ~50% × 8, 70% × 4, 85% × 2 of the working weight (one 50% set when it's light), rounded to the lift's step, never under the empty bar for barbell lifts, never above the working weight; reps-based lifts get "Easy set of …", no weight yet gets "Light set of … · 8 reps, about half your working weight".
- Shown on Today ("Warm-up · ~N min" fold-out, `warmupMinutes`) and at the top of workout mode (`workoutWarmupHtml`, folded, gone after Done (`activeWorkout.warmupDone`) or the first ticked set); the workout version ramps from the first set's actual weight (after readiness, deload, swaps). Never logged.
- "How the coach works" → Warm-up (Behm 2016, doi 10.1139/apnm-2015-0235; McCrary 2015, doi 10.1136/bjsports-2014-094228; checked on PubMed; ramp percentages labelled a coaching convention). Check: every day of every lifting program prepares every region it loads, ramp-up on a compound when there is one, plate steps, Skadi's knee items only on leg days, custom programs get one, workout mode shows it until Done.
- Testing tip: the local preview can serve stale scripts (the service worker's 3 s fallback and the browser's heuristic cache). If `?test` runs old code, open the changed file's URL in the tab, reload it, then reopen `?test`.

## 91. A bigger library, browsed by movement (v3.6, 2026-11-29) — extends section 33
- Owner: the library should hold every movement with its angles and variations. `js/library.js` now builds `LIBRARY` from `LIBRARY_FAMILIES` ([id, name, exercises]): 48 movement families (flat/incline/decline press, push-up, dips, fly, overhead press, lateral raise, upright row, rear delts, pressdown, curls by type, pull-up, pulldown, free-weight vs cable rows, shrug, carry, deadlift, RDL, swing, back extension, hip thrust, bridge, kickback, abduction, adduction, squat, goblet, leg press, leg extension, split squat/lunge, step-up, leg curl, calf, crunch, leg raise, plank, rollout, rotation), 295 exercises. Each family lists its most common variant first (that is the default order). Entries are `[name, equipment, unit, main, supporting, focus?]`; `focus` is a short note on the angle or emphasis ("upper chest", "long head stretch"), shown in champagne. The flat `LIBRARY` rows gain `family` and `focus` at positions 5 and 6. `FAMILY_NAMES` maps ids to names. New equipment: Kettlebell (`kb`), Band (`bn`). Trap-bar lifts count as Barbell.
- Researched list (researcher, 2026-11-29); left out on purpose until they have proper demos and cues: Turkish get-up, kettlebell clean/snatch/windmill/halo, tibialis raise, neck work, mountain climbers, stir the pot.
- **Guide:** 4 new movements with cues and demos (`plank`, `swing`, `uprightRow`, `birdDog`). Specific `GUIDE_RULES` sit above the general ones (lying curl before /curl/, kettlebell press and standing DB press before /bench|db press/, `cable press\b` so pressdowns stay pressdowns). A check pins ~24 tricky names to their movement.
- **Holds** (`HOLD_EXERCISE`: plank, hollow hold, wall sit, dead hang) are logged in seconds: `repLabel: 's'`, 20–45, rest 1 min; the set header says "sec", the prescription " s". Plate, landmine, Meadows and T-bar lifts don't get the plate calculator. Holds get no weight progression (`getProgression` returns null), never count toward stalls or deloads, and records, ghosts and the summary say "sec" (`repWord`). A library swap that counts something different from the original (seconds vs reps vs metres) brings its own prescription (`meta` on the swap).
- **Browsing** (`renderPickerList`, idea coach verdict): with no search, one row per family ("Incline press · 7 ways", `.lib-family`), unfolded on tap (`togglePickerFamily`, `pickerOpenFamilies`); families whose variants train the chosen muscle as main come first; a family with one fitting variant is a plain row. Equipment chips filter variants inside families. Program exercises not in the library join the family of the movement they share (`familyForMove`). `pickerFound` is the filtered list; `pickerResults` holds the rows drawn (their onclick indexes).
- **Search** is one flat list (`searchWords`, `matchesSearch`): ignores case, accents, hyphens and plurals; `SEARCH_ALIASES` (db, bb, kb, rdl, ohp, pullup, bss…); matches English, French and family names; exact name first, then names that start with the query. When nothing matches, one wrong, missing, extra or swapped letter is forgiven in words of 5+ letters (`nearWord`).
- **Swaps:** the swap sheet keeps the fixed `SWAPS` list, then "Same movement" (`sameMovement`: up to 4 variants of the family, same equipment first), then "Browse all exercises ›" (`browseSwaps` → library in `'swap'` mode on the exercise's main muscle → `swapFromLibrary`). A library swap works like any swap: its own history under `<slot>~<slug>`, saved with its name, and its own `repLabel` (`'repLabel' in swap`).
- Next ideas (backlog): a Recent row in Add exercise, remembering the equipment chip.

## 92. Data safety, batch 1 of the whole-app review (v3.7, 2026-11-30)
- Four reviews (data, training logic, rewards/story, product) on 2026-11-30; findings not yet fixed are listed in docs/BACKLOG.md under "Whole-app review".
- **Every session kept:** the weekly log holds one entry per lift per program week. A second session of the same lift in that week (2×/week programs, catch-up weeks) used to overwrite the first. Now `addSessionToEntry` (js/programs.js) moves the older session (a different date) into `entry.earlier` (max 6; the same day replaces). `kg` stays the week's best; `deload` describes the latest session only. `entrySessions(entry)` lists all sessions, oldest first: strengthHistory, loggedMuscleSets and XP volume read it; the merge between devices keeps sessions from both sides. Progression, stalls and tiers still read the latest session.
- **New cycle by itself:** after 12 weeks (`cycleFinished`), the next lifting workout archives the cycle and starts week 1 (`archiveCycle`, toast "Cycle N begins · week 1"); before this, every workout after week 12 overwrote week 12. Cardio programs, and a week picked by hand, never trigger it. Settings → Start new cycle uses the same function. The new cycle's `_cycleStart` is today and `_cycleReset[program]` records the date. `mergeWorkoutData` (a wrapper around `mergeValues`) takes the program's log and start date whole from the side that reset (the earlier reset when both did), so the other device's old weeks (typed values included) can't come back, and keeps a finished cycle archived on both devices once (by `start`). A merged week's `kg` is the best of all its sessions.
- **Cycle 2 starts from cycle 1:** `getLastSetsEntry` and `lastLoggedKg` fall back to the newest archived cycle (`archivedLogs`) when this cycle has nothing for the lift, so weights and coach advice carry over; `getBestKg` is the best across all cycles of the program, so tiers never drop and tier-ups don't replay. A week picked by hand doesn't back-date the cycle start (`ensureCycleStart(week, picked)`).
- **Save race:** `refreshFromCloud` replaced the phone's data with the cloud copy whenever nothing was "pending", but `saveToCloud` clears pending before the save is sent. Now it merges whenever a save is pending, in flight (`savesInFlight`) or anything changed while the refresh waited (`localEdits`).
- **Accounts:** `resetAccountState` cancels a queued save; `writeToCloud(uid)` gets the account fixed when the save was queued and stops if the account changed, so one account's data is never written to another.
- **One version per page load** (sw.js, cache `odyr-v89`): precache with `cache: 'reload'` (not the browser's 10-minute copy); a page that opened from the saved copy loads all its files from the saved copy, a page that came fresh from the network waits up to 6 s for its files (`pageSource` by client id) instead of mixing in old ones after 3 s.

## 93. Coach weights, batch 2 of the whole-app review (v3.8, 2026-11-30)
- **Stall = same weight AND same reps:** `isStalled` is `stallLength(id) >= 3`. Same weight with more reps (double progression) used to count as a stall and could trigger a deload while people improved.
- **Breaks follow your usual gap:** `usualGap()` = round(7 ÷ sessions a week); `layoffDays()` counts a break only at usual gap + 7 days (9 on a 3-day program, 11 on a one- or two-day one). A flat 7 days used to cut every session 10% for people training once a week, so their weights slid down. The coach card's "N days since your last workout" waits max(5, gap + 4). Supersedes the "7+ days off" rule in sections 4.5, 19 and 22, and section 60's note that `isStalled` checks top weights only.
- **One cut at a time:** `workoutPrefill` returns `lighter` when a break or a stall-ladder reset already took ~10% off; a deload or low check-in then only adds what goes beyond it (break + deload + low check-in = about 15%, not 23%).
- **Light days skipped:** after a low check-in, a lift whose weight was cut and that was lifted below its usual weight (`lightDay`, rows keep the uncut `base`; never pull-ups, assisted lifts or swaps) is saved with `light: true`; `getLastSetsEntry` (each session of a week, newest first), `stallLength` and `strengthHistory` skip it like a deload, so one bad night doesn't hold the next workout back.
- **Lighter in whole steps:** `lighterStep` (js/coach.js, used by `lighterKg` and the reset rung) rounds to the lift's step; when that lands on the same weight it goes one step down only if a step is ≤ 20% of the weight (10 kg dumbbells → 8, but 4 kg stays 4 rather than halving). `stallLength` reads the same session per week as progression.
- "How the coach works" → Coming back after time off describes the new trigger and the no-stacking rule.

## 94. Totals never go backwards, batch 3 of the whole-app review (v3.9, 2026-11-30)
- **Every cycle counts:** `playerStats` walks each program's archived cycles, then the current one, with one running best per lift, so a new cycle keeps its records, tiers and volume (and their XP). A first lift of a new cycle below the old best is no record. `weekRecords` (recap, Progress) counts the same way, across programs.
- **All steps:** `loadSteps` loads every synced day, in pages (`fetchStepPages`: up to 1,000 rows per request, Supabase's default limit, continuing by rows received until an empty page); it used to load the last 730 days, so leagues, XP and step badges fell every day after two years. A failed load sets `stepsFailed`; no Trial is created or shown then (a "no steps connected" Trial used to lock in).
- **Calm pop-ups:** `nextMoment` plays at most two moments in a row (`MOMENTS_IN_A_ROW`, `momentsInRow` resets when the queue empties); further badges, quests, relics and records are summed up in one toast ("And N more milestones. See them on Progress."). Level-ups and the weekly recap are never dropped (`queueMoment(show, keep)`, level moments carry `keep`). Everything is still saved.
- **Quiet re-count:** the first `checkAchievements` after v3.9 (`_statsVersion` 2) settles any badge or level the cross-cycle count raises quietly, without pop-ups for old work.
- **Story:** the landmark moment mentions a new journal page only when one is unread (from Saga IV the pages repeat), and says "N landmarks passed since you last looked" when several were passed at once. Trials open with the weekly quests after the third workout (`revealed('quests')`), so week one shows only the journey.
- **Recap XP** (`weekXp`) uses the same sources as the level, except strength tiers (they have no date). A lift quest counts on its own program even after switching program that week.

## 95. Security fixes from the whole-app review (v4.0, 2026-11-30)
- **`supabase-security-fix.sql`** (run on the live project 2026-11-30: Success; safe to run again), also folded into the setup files:
  - **Crews:** `crew_members` UPDATE is a column grant (week_start, week_leagues, week_workouts, updated_at) instead of the whole row, so a member can't move themselves into another crew (skipping the invite code and the 8-member limit). Display names and joining only change through the security-definer functions.
  - **Error reports:** `error_log` inserts carry the reporter's own user id or none.
  - **Shared phones:** `claim_push_subscription(endpoint, p256dh, auth)` (security definer) lets the account turning Rest Alerts on take this phone's push address over from another account. `enableRestAlerts` calls it and falls back to the plain upsert before the SQL is run.
- **Logout releases the phone's alerts:** `signOutAndReset` first calls `releasePushOnLogout` (js/workout.js): deletes this phone's `push_subscriptions` row while still signed in and clears the account's "alerts on" flag, so the old account's reminders stop arriving here. The account turns alerts on again after logging back in.

## 96. Workout history (v4.1, 2026-11-30)
- From the whole-app review (biggest trust gap: no list of past workouts, no way to fix or delete one). **History** on Progress, under the lifts (`renderHistory` in js/progress.js, `#historyList`): this program's workouts, newest first: day name, date, sets and minutes; the last 5, then "Show all N".
- Tapping one opens **`historyModal`** (`openHistory`): each exercise's sets as kg/reps boxes (display units; only numbers actually changed are rewritten, so lb rounding never drifts untouched weights), **Save** (`saveHistoryWorkout`: updates the session objects' sets, the week's best `kg` via `refreshEntryKg`, and the session's set count) and **Delete this workout** (confirm; `removeWorkout`).
- **Which sets belong to a workout** (`historyRefs`): every session object dated that day under that day's exercises (swaps `slot~slug` by their slot), in the current cycle or an archived one; `entry.earlier` sessions included. Deleting the session that leads a week promotes the newest `earlier` one.
- **Every workout has an id** from v4.1 (`id: String(startedAt)` on `_sessions` entries, lifting and cardio). `workoutKey` uses it, else program|date|day|startHour for older workouts.
- **Deletions hold across devices:** `removeWorkout` records `workoutKey` in `_deletedWorkouts` (a union list); `mergeWorkoutData` runs `dropDeletedWorkouts`, which removes those sessions and their sets under that day's exercises in every cycle, current and archived (`removeSessionFromLog`, js/programs.js), unless another kept workout shares the date and day (then the sets can't be told apart and stay). A cardio program's planned zone minutes go too.
- **Fixes hold across devices:** a set changed in History stamps its session with `editedAt`; the lift-entry merge prefers the stamped copy of the same day.
- **When it's unclear:** the same day done twice on one date, or an exercise no longer in the program: the sheet says "No sets saved with this workout." rather than guessing. Every set of a lift set to 0 reps removes that lift's session. Untouched workouts are never rewritten.
- Everything else (XP, leagues, records, quests, the coach) is recomputed from the log, so it follows the fix or deletion; stored badges and levels never go down.

## 97. One-tap reminders (v4.2, 2026-11-30)
- **"Remind you on your training days?"** (js/coach.js, `remindState`, `remindCardHtml`, `renderRemindCards`; `[data-remind-card]` on the post-workout summary and, when no install or guest card is there, at the bottom of Today): shown after the first workout until answered, naming the days ("Mon · Wed · Fri, at 8 in the morning. Plus a ping when your rest is over.").
- **Yes** (`acceptReminders` → `subscribeToPush`, split out of `enableRestAlerts`; permission must be the first await after the tap): turns on this phone's alerts and the training-day reminder only. Steps, streak and Wander breaks stay off until chosen in Settings, unless the account already chose in Settings or already has reminders planned (`hasPlannedReminders`). Stored as `profile.remindAsked = 'yes'`; a phone without alerts (new, or after logging out) is asked too. **Not now**, or turning alerts off in Settings, counts for that phone only (`odyr_remind_no_<user>`).
- **iPhone Safari:** install steps instead (alerts need the Home Screen app, which keeps its own login); a guest is asked to save with an email first, here and on the install card, or their account would be left behind in Safari.
- **Real training days** (`planNudges`): programs with their own `weekPlan`, and for the others the suggested week (`weekPlanOf`) only for people who said yes; existing users keep the single nudge after two days off. No more this week once `weeklyLiftTarget` is met; every reminder names `getNextDay()` (what Today will show). Still planned 7 days ahead, so they stop a week after someone stops opening the app.
- The background merge keeps `nudges` / `remindAsked` from the cloud when this phone's profile has none.

## 98. Cast bronze figures with muscle heads (v4.3, 2026-11-30) — supersedes the look in sections 86 and 88
- The owner wanted more muscle definition and a more premium, better-looking body. Free realistic sculpts were rejected and the owner chose free only (paid NexStudio pair noted in docs/BACKLOG.md), so the MakeHuman pair was refined.
- **Models** (`tools/build-body-pair.py`, Blender 4.5 + MPFB, CC0): `proportions` 1.0, leaner, forearms hanging beside the thighs (`FOREARM_BEND`), an abstract statue head (`HEAD_PLANES`, `HEAD_FACE`: broad planes of brow, nose and jaw blended over the egg, calmed shading, no eyes or mouth) that is smaller, fuller V for him; a relaxed classical stance (`contrapposto`: one smooth bend of the finished mesh, after labelling, so the left/right rules stay simple). The muscle skin is refined 4× (`refine`; head, hands and feet keep their mesh). `label_heads` splits each group into visible heads (deltoid 3, triceps 3, quads 3, six-pack, serratus, calf heads …). `flow_labels` spreads the labels so edges are cut where two muscles balance; `shape_muscles` presses soft valleys (true distance to the border), rounds each head, relaxes the skin (Taubin) and leans each normal toward its neighbours so polished metal doesn't shimmer, and bakes a shade per point (`COLOR_0`). `KHR_mesh_quantization`, about 859 / 856 KB. Her chest is one plain form, never coloured, no detail (giving it more shape brings points back: don't); his chest tips are shaded plain too.
- **Look** (js/body3d.js): `BODY_METALS` (near-black bronze → brown → copper → gold), vertex shade, a small studio to reflect (`studioReflections`), ACES tone mapping. Check greyscale after touching them. The legend and flat map keep `BODY_COLORS`.
- **Rows turn the figure:** Today's muscle rows are buttons (`setBodyMuscle`): the figure turns the short way to that muscle (`aimBody3d`, `BODY_ANGLES`) and only it stays lit; tap again for all; another day, program or view clears it. "+N more" / "Fewer".
- **3D drops:** `webglcontextlost` shows the flat map instead of a white box and the figure returns by itself (`bringBackBody3d`, also on coming back to the app). Only quick drops on screen count; after two in a row the flat map stays. `webglAvailable` asks once: probing on every render opened contexts until the browser dropped the figure's.
- On Today the figure stands free (no inner box, no "Sets per muscle" label above the rows; the fold-out below keeps it), stage 305px, half the card's width.
- **Readable text, first step of the Clarity plan:** `--text-muted` #9c8d76 and `--text-dim` #c2b5a0 (were #7f725f / #b3a58f); an automated check requires 4.5:1 for all three text tokens on the page, cards and tab bar. Start is always the gold button (also for a picked day), and the week on Today is plain text with a chevron.
- The figure credit is in Settings under the version. The pair shows all 15 groups, not every anatomical muscle.

- **Gold marks the next action in workout mode:** the next unticked set's tick in the current card is outlined gold (CSS only, no class to keep in step); Finish is quiet and turns gold when every set is done (`#woFinish`, `updateWorkoutFocus`), always tappable. Upcoming cards rest at 0.8 opacity (was 0.5). On Progress the pinned medals sit on their own line above "N badges · Trophy room ›".
- **One label and one number style (last block of css/app.css):** uppercase labels are 11px, 600, 0.12em, `--text-muted`; big numbers are Inter 300 at 2.6rem (headline), 2rem (tiles) or 1.5rem (lists). Add new kickers to that selector list instead of styling them apart; an automated check holds it on Today and Progress. Empty states (`.empty-state`, `.bw-row.empty` …) use the mark and an Instrument Serif line. The closed quests tile says "Quests" so its label stays on one line.
- **Also in v4.3:** the workout card header no longer repeats the coach's step as a badge (the line under it says it); "Start a crew" is no longer gold.
- **3D loads retry:** a failed download of Three.js or the model no longer counts as a dropped figure (`building` in `mountBody3d`; the failed script tag is removed), so it loads on the next try.
- **Alive, first steps:** the rest bar shows the Odyr mark drawing itself as the rest passes (`#restRing`, `--arc` 0–100 and `--turn`, set in `tickRest`; replaces the thin fill line); the workout screen warms under the header with the share of sets done (`--ember`, `updateWorkoutClock`) and each tick breathes a gold light (`emberOut`); the saga card has a horizon (`horizonSvg(stop, saga, sky)`: a ridge per landmark, light by the phone's hour: dawn 5–9, day 9–17, dusk 17–21, night). No constant motion; Reduce Motion keeps fades only.
- **Program menu, folded:** built-in cards rest as emblem, name, promise and level (`PROGRAM_EMBLEMS`, one line drawing per program id, added by `fillProgramCard`); the card is a `<div data-program>` with two real buttons, so VoiceOver can use both: the header opens it (`toggleProgramCard`, one at a time, the tapped card stays under the finger) and the gold "Select program" chooses it. `cardProgramId(card)` gives a card's program. A new program needs an emblem (the check fails otherwise). Custom and builder cards are unchanged; the 01, 02 numbers stay in the markup but are hidden.
- **Progress rhythm and depth:** the level hero has no card, the strength line is the one card, the four figures sit on hairlines; on Today the workout card stands forward and the small tiles rest low.
- **Also:** the guided cardio session shows the Odyr ring drawing itself around the countdown in the zone's colour (`.cr-ring`); sheets have a solid background; the library centres the chosen muscle chip.
- **Tap targets:** small buttons (chips, links, Form/Swap, the Programs button) keep their size but get an invisible `::after` area of about 44px; an automated check holds 40px. Layout was audited at 320, 430 and 1280px in French: no horizontal overflow on any screen.
- **Guide demos in bronze:** the figure is drawn as tapered limbs (`limbPath`, `demoLimb`; `[from, to, thickness, thickness]` in `SIDE_LIMBS` / `BACK_LEG` / `FRONT_LIMBS`) in `#gdBronze` (defined in index.html beside `odyrGold`: a gradient inside a closed sheet paints nothing). Everything (limbs, head, equipment) is drawn frame by frame from one `demoFrame`: limbs swing from shoulder and hip at constant length, a planted hand or foot keeps its place and the elbow or knee is solved between the ends, `glide: true` for limbs moving toward the viewer (straight path). Corrected poses: kettlebell swing stands up, reverse fly is bent over, leg press has a real range, bird dog and dead bug show the far arm and leg (`legs: 2` + `e2`/`w2`), face pull, dip, incline, cable crunch. An automated check holds limb lengths. Licensed demos are still the owner's decision.

## 99. Bronze exercise clips from a bought model (v4.5, 2026-12-23)
- The owner bought 3DDisco's "Male and Female Body Base Mesh – 28 Animations (10K) + 76 Sound Effects" (Superhive, **Royalty Free**: commercial use, but no redistributing the product without the creator's permission; the owner asked 3DDisco whether the GLB may ship in the web app; the creator answered in writing: rendered images and video clips are completely fine, the downloadable model is not). The repo is public and every app file is downloadable, so **the model files never go in the repo or the app, not even for a real-time 3D figure**; only rendered clips do (`licenses/3DDisco.txt`). The model lives in `tools/proto/basemesh/` (untracked) on the owner's Mac.
- `tools/proto/basemesh/clips.html` (local, untracked, run in headless Chrome) renders a clip: the figure's head becomes a smooth egg and groin/chest detail is smoothed (welded-vertex smoothing, so no seams), dark bronze with a small studio, gold bar + plates or dumbbells and a dark bench added for the bench press; the camera fits the whole move from the side. Output: one WebP frame sheet per move and sex, 8 columns, 360px frames, 15 fps, transparent (`clips/<key>-<m|f>.webp`, ~105–155 KB each, loaded only when that guide opens).
- **Guide** (js/guide.js): `GUIDE_CLIPS` (bench, benchdb, pushup, crunch, squat) matched on the exact exercise name (`guideClip`): barbell/close-grip/Smith bench, DB bench, plain/close-grip/diamond/deficit push-ups, the floor crunch, bodyweight squat. Everything else (incline, cable, goblet, barbell squat …) keeps the drawn figure, because the animations are bodyweight moves. `playGuideClip` steps the sheet (Reduce Motion: first frame), stops on `closeGuide`, and falls back to the drawn figure if the sheet can't load. Figure follows `bodySex()`.
- Not used: sit-up, bicycle, walking, kickboxing, swimming animations and the sound effects (they could serve cardio or a future warm-up; ask the owner).
- **Guest warning (2026-12-02):** in a browser tab (`!isStandalone()`) the guest card on Today reads "Your training isn't saved yet", says why (Safari clears a site's storage, and so the guest login, after about 7 days away; other browsers can too) and counts the workouts so far, with a thin gold edge (`.guest-card.at-risk`). The Home Screen app is exempt from that rule and keeps the calm "Save your progress" text. An automated check covers both.

## 100. Calm screens, part 1 (v4.6, 2026-12-23) — supersedes the Today layout in sections 69 and 80 (the hero stays) and the workout list as the default
- Owner: "easy on the eye like Duolingo". Prototype https://claude.ai/artifact/JqqrpbgsStcRGtuCJEhpzy; plan in docs/BACKLOG.md (next: one reaction per tap, Progress, Settings).
- **One set at a time** (js/focus.js, the default; `woView()` / `setWoView`, per phone `odyr_wo_view` = focus | list): the exercise's demo (tap → guide), name, "Set 2 of 4", two big numbers (weight, reps; drag up/down 18px per weight step / 24px per rep, or tap one for − / + with hold-to-repeat), dots per set (tap a done one to fix it: "Save change"), and a gold Done. Done calls the same `toggleSetDone`, so saving, records, ghost, XP float, coach and rest alerts are unchanged; a later set comes after the rest. The workout's last set starts no rest at all (in both views: a rest started and stopped at once could leave a "Rest over" push) and shows "Every set done", its effort chips and Finish. Done with no reps and no target (AMRAP, first time) opens the reps steppers instead of saving a set that wouldn't count. Effort chips also show on a done set picked from the dots. The +5 XP rises from Done. Hold-to-repeat uses one timer that any finger-up or redraw stops.
  - Rest fills the screen (`focusRestHtml`): the countdown in a ring (`#fsRestArc`, `#fsRestTime`, driven by `tickRest`), "How did it feel?" chips for the set just done (`activeWorkout.lastSet` → `rateSet`), the rest tale, what's next, +15 s and Skip rest. It returns to the next set by itself ~1 s after the beep (the list keeps 5 s). The old rest bar is hidden in this view; while a finished exercise is open during a rest, the time shows in the top line (`#fsNavRest`).
  - Everything else is one tap away, never on the screen: "Exercise 2 of 5 ⌄" opens the exercise list (jump to any, "Show every set"); "…" holds the coach note, plates, How to do it, Swap, Add / Remove a set, Skip the rest of this exercise, Short on time? One set of each, Show every set, Finish. Before the first tick the break / deload / check-in note and the warm-up show above the set. `activeWorkout.focus = {slot, pick}`; `focusTarget()` is what's in front.
  - Badge nudges during the workout only show in the list view. Tips `fs-first` and `fs-rest` replace the list's first tips. The coach tip sits at the top in this view.
- **Today asks one thing:** the hero (session, body, Start) and the coach line, then three rows (`renderTodayRows`, `#todayRows`): This week (workouts of target), Habits (n of 6), Journey (leagues gained since the last visit, else leagues to the next landmark; a gold dot when a journal page, letter or crossroads waits). Each opens `#todayModal` (`openTodaySheet(kind)`); the cards (week strip, rings, quests, cardio card, mobility / habits / saga card) live in the hidden `#todayHold` and are **moved** into the sheet and back (`closeTodaySheet`, also on any screen or tab change), so every render function still draws them by id. New Today content goes into one of these sheets, not onto the page. The walkthrough points at the rows (`#row_week`, `#row_journey`, `#row_habits`); the short tour is unchanged (start, rings → This week row, nav).
- `travelTo` takes the saga card or the road: since v4.3 the card's first svg is the horizon, so the traveller never walked. Opening Journey replays the walk since the last visit (`sagaGained`, `sagaGlide`).

## 101. Calmer Today card (v4.7, 2026-12-24) — supersedes the hero layout in section 100 and the body placement in section 80
- Owner: "can be calmer". The workout card now holds the kicker, the session name, the meta line, the turning figure (centred, 62% wide, no muscle panel beside it), one line of the top three muscle names (`.bh-caption`), Start and the fold-out.
- `#todayMuscles` gets the class `calm` on the card; CSS hides `.bh-read` (Session/This week switch, rows, library link), `.bh-legend` and `.bh-sets` there. A see-through button over the figure (`.bh-open`) and the caption open `openTodaySheet('body')`: `todaySheetOpen = 'body'` makes `renderTodayBody` move the element (live canvas included) into `#todaySheet` without `calm`, so every detail shows and drag/tap-a-muscle work there; `closeTodaySheet` re-renders it back onto the card (or the rest card). The figure on the card can't be dragged (the tap opens the sheet).
- The "+20 leagues" journey line (`#todaySaga`) is hidden on the card (the Journey row says it). The coach note (`#insightCard`) is a plain line without box or icon. In the one-set workout the warm-up is a quiet row, not a card with a display heading.

## 102. Calmer Progress (v4.8, 2026-12-24) — supersedes the open-lift default in section 40 and the Pro card placement in section 28
- Owner: "make Progress calmer too". The page went from ~2,700px to ~1,550px with sample data.
- Lifts start folded (`liftOpen = false`); a lift's chart, standards bar and weekly log open only when its row is tapped, and switching the workout segment folds them again (`setLiftDay`). `selectProgressExercise` still opens one.
- History lists the last 3 workouts (`HISTORY_SHOWN`), then "Show all N". The Lifts and History headings have no hint text. The strength card has no explanation line under the chart (`.sc-note` only shows "Your strength line starts after your next workout").
- The four figures (Streak, Records, Strength tier, Score) show a line under the number only when it carries news: "+N this week" on Records, "Log a lift to get ranked" on Strength tier.
- The Odyr Pro waitlist card is only in Settings now.

## 103. Calmer Settings (v4.9, 2026-12-24) — supersedes the section layout in sections 7 and 28
- Owner: "make Settings calmer too". Settings is now five rows (`<details class="st-row" name="settings">`, ids `setRow_you|alerts|exp|account|help`), one open at a time, each with a one-line summary (`#setSub_<key>`, filled by `renderSettingsRows()` in js/auth.js; called from `loadSettingsForm`, `renderPushStatus` and `setSounds`): You (goal · weight: body data, bodyweight log, training cycle), Reminders (On/Off: rest alerts + reminders), Experience (language · sounds), Account & data (email: account, backup, danger zone), Help (coach, story, privacy). The Pro waitlist card, version, credit and "Check this phone" sit under the rows.
- Every element keeps its id, so render functions are unchanged. New settings go inside one of the five rows, never as a new section on the page. Don't use the class `set-row` for anything else here: workout mode already uses it (a grid). Closed `<details>` content still reports `offsetWidth` in Chrome; tests use `checkVisibility()`.

## 104. One reaction per tap (v5.0, 2026-12-24) — supersedes the record moment in section 14, the +5 XP float in section 39, the ghost toast in section 48 and the two-moment cap in section 94
- Last step of the calm plan. Ticking a set gives one reaction: the rest screen (one-set view) or the rest bar (list). `toggleSetDone` asks `checkRecord` and `checkGhost`, which now return news (`{kind: 'record'|'ghost', text}`) instead of showing a moment or toast; the first one is kept as `activeWorkout.setNews` and shown as one line on the rest screen (`focusNewsHtml`, `.fs-news`, gold for `is-record`), or as one toast in the list view (else the badge nudge). A record still plays the `record` sound. The full record moment and its share card are no longer shown mid-workout; records stay in `activeWorkout.records` and appear on the summary (list + share card). `showRecord` remains for the share-card check.
- No `+5 XP` float any more (`floatXp` and `.xp-float` removed); `SET_XP` still counts in XP and the summary shows the total.
- `MOMENTS_IN_A_ROW` is 1: a burst of badges, quests, relics or landmarks plays one moment and sums up the rest in one toast; level-ups and the weekly recap (`keep`) are never dropped.
- Class names: `.record` is the record pop-up overlay and `.set-row` the workout set row; pick unique names for new elements.

