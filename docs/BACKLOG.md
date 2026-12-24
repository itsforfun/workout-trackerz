# Odyr — ideas backlog

Every idea raised while building Odyr, and where it stands. Rebuilt on 2026-10-28 from the full conversation history.
**Update this file whenever something is built, dropped or newly suggested.** The version number is the one shown at the bottom of Settings.

Status: **Done** · **Check** (built, still needs a look on the iPhone or a small follow-up) · **Next** (not started) · **Dropped** (decided against, with the reason)

---

## Check — built or decided, not fully closed

| Item | What's left |
|---|---|
| Muscle lighting | Owner 2026-12-02: keep lighting supporting muscles too (at half), as now |
| Body colours in four steps (v3.1) | See it on the iPhone in daylight and with Settings → Accessibility → Colour Filters → Greyscale; ask a tester which muscle needs more work this week |
| Bronze figures (v4.3) | On the iPhone: smoothness, colours in daylight and greyscale; a woman tester on her figure |
| One-tap reminders (v4.2) | Accept it on an iPhone (Home Screen app) and see the 8:00 reminder arrive on a training day |
| Bigger library (v3.6) | Time a tester finding "incline dumbbell press" (aim under 10 s); see whether swaps from "Same movement" and "Browse all" get used; Turkish get-up, kettlebell clean/snatch, tibialis raise, neck work and mountain climbers left out until they have their own demos |
| Warm-ups (v3.5) | Ask the tester who reported the mismatch to look again; see the workout-mode warm-up on the iPhone |
| Missed sessions (v3.4) | Try a swap week on the iPhone (do B before A): Today should say Catch-up and then A; see whether the top-up line ever feels naggy. |
| Matched 3D pair (v3.3) | See both figures on the iPhone (Settings → Experience → Body figure); a woman tester approves the female figure; load time on mobile data. Ideas not built: Draco compression (~70% smaller files), a contour texture for more detail |
| Wander breaks (v3.0) | Try a work day with it on: are 10-minute walks after 45 min realistic, do reminders land at bad times? Ask testers whether it feels helpful or nagging; watch weekday steps. Ideas from the coach not built yet: a "Desk days" option in profile setup, a walking-break Trial, a 2-minute desk mobility routine |
| Database outage, Nov 2026 | Scheduler run log filled the database (1.6 GB). Project moved to Pro (Micro). Owner: run `supabase-cron-cleanup.sql` once; then rerun `tools/db-health-check.sql` in a week to confirm the log stays small |
| Faster first workout (v2.0) | Watch a tester go from sign-up to the first set |
| One 3D body on Today (v2.4) | See it on the iPhone: loading on mobile data, battery, turning while scrolling |
| Rewards step by step (v2.3) | Ask testers whether week one feels calmer; tune the 3-workout / 2-week thresholds if needed |
| Calmer Today: one hero, rings row, tiles (v1.91) | Ask testers again; see it on the iPhone |
| Gold body scan on Today and the summary (v1.92) | See it on the iPhone |
| Home programs Hearth and Hearthfire (v1.98) | Try a session at home; consider recommending them in "Our pick for you" when someone has no gym |
| Prologue: the story of Odyr after sign-up (v1.95) | See it on the iPhone with a fresh account |
| Painted opening-screen backgrounds (Leonardo) | Parked 2026-11-11: women's hair doesn't match the knife style; API credits need a top-up |
| Trophy room, design carried across the app, shorter quotes (v1.29–1.37) | See it on the iPhone |
| French version (v1.35–1.36) | A native French speaker using it for a few days |
| Decimals in French text | Show "62,5 kg" instead of "62.5 kg" (typing a comma already works) |
| Badge rarity ("Top 25%") | Estimated for now; switch to real numbers once there are enough users |
| Password-reset email | Parked 2026-12-02: Supabase's built-in sender allows only a few emails an hour, so resets may not arrive. Plan: a Gmail just for Odyr + App password → Supabase → Authentication → Emails → SMTP (smtp.gmail.com, 465, sender name Odyr), then Rate Limits → 30 emails/hour, then test "Forgot password?" |
| Privacy page (v1.79) | Add a contact email address. Parked again 2026-12-02 by the owner. Parked 2026-10-30: odyr.com is for sale on Afternic (premium), odyr.app is taken; getodyr.com / odyrapp.com / odyr.fit / odyr.io looked free. Plan: buy one at Cloudflare (~$10/yr) and forward hello@ to Gmail with Cloudflare Email Routing, or use a free odyr.app@gmail.com for now |
| Name "Odyr" | First check 2026-12-02 (researcher, web only; official databases blocked automated access): no live ODYR mark found; watch the App Store fitness app "Ody – AI Fitness & Body Scans"; ODYSSO (UK, classes 9/41) low risk. Next: owner searches ODYR, ODYRA, ODIR, ODY, ODER in classes 9, 41, 42, 44 at tmsearch.uspto.gov, tmdn.org/tmview, branddb.wipo.int, CIPO, data.inpi.fr; a lawyer's clearance search before charging; file in 9, 41, 42 (USPTO $350 per class) |
| Summary and share cards (v1.38) | Try them after a real workout on the iPhone |
| Pro waitlist (v1.39) | Table is live; check Supabase → Table Editor → pro_waitlist after people have used the app for a few weeks |
| Tab bar lens (v1.43–1.44) | Try the glide and the drag on the iPhone; tune speed or stretch if needed |
| Exercise guide (v1.39) | The owner finds the stick-figure demos inaccurate; still deciding on licensed demos (exercise.com, ExRx.net, MuscleWiki, WorkoutLabs). Body map and muscle library done in v1.47 |

Confirmed on the live project 2026-12-02: anonymous sign-ins on, the delete-account function deployed, the crews tables in place (left: try a guest save and a crew with a friend on the iPhone).

## Next — not started

**Visual experience (owner's wish 2026-11-30; plan by the idea coach)**
- Release 1 "Clarity" (started in v4.3: brighter text, gold Start, calmer Today hero, gold on the next set's tick with Finish quiet until done, upcoming workout cards less dim, tidier badge row on Progress, one label and one number style, empty states in the app's voice): done, waiting for the owner's look on an iPhone
- Release 2 "Alive": built in v4.3 (rest timer as the open ring, ember light per ticked set, horizon behind the saga card, compact program menu with line emblems, Progress rhythm, three depths), waiting for the owner's look on an iPhone
- Calm screens, one thing at a time (owner: "easy on the eye like Duolingo", 2026-12-02; idea coach: subtract, don't polish). Prototype: https://claude.ai/artifact/JqqrpbgsStcRGtuCJEhpzy. Built in v4.6: workout one set at a time (full-screen rest, "Show every set" switch) and Today as the session + three rows (This week, Habits, Journey) that open sheets. v4.7 (owner: "can be calmer"): the workout card is day, name, figure, muscle names and Start; the rest opens from the figure. v4.8: Progress calmer (lifts folded, 3 history rows, Pro card only in Settings, fewer sublines). v4.9: Settings as five rows (You, Reminders, Experience, Account & data, Help). v5.0: one reaction per tap (a set's record or beaten ghost is one line on the rest screen; no +5 XP float; one pop-up at a time). The calm plan is done. Rule: nothing new on a main screen unless something leaves. Ask testers whether the one-set view is faster or slower than the list
- 3DDisco base-mesh pair (bought 2026-12-02): rendered clips for 5 guide moves shipped in v4.5 (seller confirmed in writing: rendered images/clips fine, the model file may never ship); unused so far: sit-up, bike, walk/run, swim, kickboxing animations and 76 sound effects (cardio or warm-up ideas, ask the owner)
- Paid body: NexStudio pair ($129.35 Commercial until 2026-12-02) as pre-rendered frames; the owner chose free only for now
- Lats as their own wing; lighting single heads (rear delts) needs exercise data per head

**Library**
- "Recent" row at the top of Add exercise (last 5 picked) and remembering the last equipment chip for the session (idea coach, 2026-11-29)
- Library-backed swaps for custom programs (v3.6 gives every exercise "Same movement"; could rank by the user's own history)

**Whole-app review (2026-11-30), still to fix**
- Speed with years of steps: Today recomputes the journey ~12 times per visit and playerStats on every ticked set; measured fine with 2 years of workouts (30 ms on a Mac), not yet with years of synced steps. Cache journey()/playerStats() per save if it ever feels slow
- Product gaps (idea coach): quick workout outside a program; decide on the stick-figure demos; merge quests and Trials; opening quote once a day; guests in Safari lose data after 7 days unused (warning in v4.4)

**Learning from use**
- Anonymous behaviour report for the idea coach: a read-only SQL query that turns `user_data`, `step_counts`, `error_log` and `pro_waitlist` into totals only (first-workout drop-off, programs dropped, when people stop, quest/saga use, unused features); the owner exports it as CSV and the idea coach reads it. Add one line to the privacy page at the same time. Owner said "later" (suggested 2026-11-25)

**Sharing and motivation**
- Streak shield: one per month, keeps a streak alive through a missed week (suggested 2026-10-30)
- "Then vs now" moments: monthly reminder of how far you've come (strength %, weight, workouts) (suggested 2026-10-30)
- Guided first week for new accounts: a short checklist of quick wins (suggested 2026-10-30)
- Share button on the badge sheet (for the share cards)
- Read-only progress sharing with a coach or training partner
- Personal greeting with your name, and "What's new" notes after updates

**Coach (the paid "Pro" tier idea)**
- AI coach chat that answers from your own log ("why has my bench stalled?")
- Adaptive nutrition: protein and calorie targets that follow your weight trend
- Energy expenditure: calories from steps, workouts and cardio, energy balance with the weight trend (owner, 2026-10-30)
- Readiness from Apple Health sleep and resting heart rate (today it's a manual check-in)
- Volume tuning: add or remove sets per muscle based on how you respond
- Full week replanning when a day is missed (today: a catch-up offer on cardio days)
- Selling it: Stripe payments, terms of service, privacy policy, health disclaimer review

**Content**
- Filmed or 3D exercise videos (today: drawn line-figure demos)
- Copy pass so every label and message speaks in one voice

**Feel and polish**
- HUD touches in gold from the sci-fi clip: reticle ticks on the rings, a scanner-style new record, the rest timer as a reticle (owner, 2026-11-11; the body scan was built first)
- Light theme, and a choice of accent colour (gold, silver, rose)
- Large titles that shrink into the top bar on scroll
- Connected transitions (a lift expands smoothly into workout mode)
- Larger-text support
- Sign in with Apple

**Languages**
- Spanish, German, Portuguese (one language file each; see CLAUDE.md section 24)

**Reliability and trust**
- More automated checks as features are added (badges, steps sync, reminders)
- Move the data into proper tables if the saved log grows large

**Native iPhone app (costs $99/year for an Apple Developer account)**
- App Store app via Capacitor
- Truly live steps and workouts from Apple Health (no Shortcut)
- Home-screen widgets (rings, streak), Live Activity for a ticking rest countdown on the lock screen (owner asked for it, 2026-10-29), Apple Watch app

**Other**
- Odyr's Journal: a Saga IV with new places once people finish III; a recorded narrator if people read the entries (2026-10-30)
- For women, later: optional cycle tracking that informs readiness and deloads; a female figure in the exercise demos (suggested 2026-10-30)
- Progress photos and body measurements, kept private
- Own web address (for example odyr.app)
- Program suggestion during sign-up (3 questions); the "Build it for me" generator exists but isn't part of onboarding

## Dropped

| Idea | Why |
|---|---|
| Netlify hosting | Became paid; moved to GitHub Pages (free) |
| Separate Hourglass Goddess app | One app with a program menu instead |
| 9-exercise full-body session | Too long; 4–6 exercises per session |
| Supplement and medication notes in the 3-Day program | Personal health details; kept out of the app |
| iPhone system font (SF Pro) and copying Apple's look | Went for Odyr's own identity (Bebas, Inter, Instrument Serif) |
| Frosted-glass top bars | Caused the blurry/stuck top of screen on iPhone; replaced by solid bars |
| One overall "strength score" | Replaced by levels/XP and the consistency score |
| 5 badge tiers, or 10 | Settled on 8 (Iron → Obsidian) |
| Names "Workout Tracker", "Aurum", "Odyra" | Aurum was crowded in fitness; Odyra had 3 syllables; chose Odyr |
| 9 of the longest opening quotes | Too long to read comfortably; never shortened into misquotes |

## Done (by version)

| Version | What |
|---|---|
| 1.0–1.4 | Bug fixes (script error, separate data per program, Switch Program, saving), Progress tab with charts and tier bars, deployed to GitHub Pages, Today's workout with workout mode and rest timer, progression hints, sets and reps logging, installable offline app, bodyweight log, form notes, mobility sessions, streaks, tier celebration, kg/lb, new 12-week cycle |
| 1.5 | Lock-screen rest alerts, plate calculator, swap exercise, haptics and motion |
| 1.6 | 3-Day Full Body program (warm-up, habits, coach rules, power unlock) |
| 1.7–1.9 | Cardio zones, Steps tab with the Apple Health shortcut, program builder, calmer cardio day, folded habits |
| 1.11–1.16 | Design system, Today rings, focused workout mode, new-record moment, iPhone top-of-screen fix |
| 1.18–1.20 | Consistency score, bottom sheets, rolling numbers, placeholders, empty states, pull to refresh, filled tab icons, levels and XP, tiered badges |
| 1.21 | Weekly recap, lock-screen reminders, coaching tips, walkthrough, cardio from Apple Health |
| 1.22–1.24 | Adaptive coach (effort per set, deloads, readiness check, catch-up, program generator), "How the coach works" with PubMed-checked sources, shared shortcut with exercise minutes |
| 1.25–1.28 | Opening quote screen |
| 1.29 | 8-tier medals, trophy room, badge sheet, minting moment, signature and secret badges, "almost there" nudges |
| 1.30–1.34 | Brand: Odyra, then Odyr; new icon; sign-in redesign; design carried across the app; thinker quotes |
| 1.35–1.36 | French (whole app, reminders, quotes), Language setting, French review pass, decimal comma typing |
| 1.83 | Share cards from big moments: a new record, a level-up or a landmark has a Share button |
| 1.84 | Goals: Lose fat and build muscle (recomposition) and Maintain; protein by goal; a science section per goal (yours first); newer sources for sets, frequency and cardio (Pelland 2025, Held 2026, Deng 2026, ISSN 2026) |
| 1.85 | Plain sign-in error messages (EN + FR) instead of Supabase's technical English, e.g. "email rate limit exceeded" |
| 1.86 | Lift chart fully translated: axis title and tooltip ("1RM estimé", "Soulevé 5 kg × 8") |
| 1.87 | Walkthrough updated: 10 stops (level, rings + score, journey, week, start, quests, steps, habits, Progress, Settings); rings, start and week texts follow the program and cardio setting |
| 1.88 | Workout mode: − Remove set, Skip the rest (after a set is done), and "Short on time? One set of each" for the whole workout |
| 1.89 | Period check-in (women, optional): one line in the workout check-in; strong symptoms lighten the session, mild ones cap it at normal; answer never saved; science section (McNulty 2020, Blagrove 2020, Li 2026). Deliberately no calendar, predictions or phase-based plans |
| 1.90 | First five minutes: 3-stop first tour (full tour on Replay), one-time tips (first workout: tick, effort, rest/Form/Swap, summary; later: journey, quests, rest day, Progress), Settings → Help → Show tips again |
| 2.0 | Faster first workout: days a week asked in profile setup, which starts the picked program straight away (menu skipped, "Picked for … · Change program" on Today); height optional; no rest-day screen before the first workout; "Try it first, no account needed" (guest account, saved later with an email from Today or Settings); badge nudges only for badges already under way |
| 2.1 | Lighter launch: French file only for French users, Chart.js loads with the first chart, Supabase library pinned to 2.118.0, 3-second fallback to the saved copy on weak signal; rest days: no "Recover" card after 5+ days off, no lift advice on the rest card |
| 2.2 | Saves from two devices merge instead of overwriting (no lost workouts); set controls are small chips on the exercise in focus; Steps ring says "Connect" until steps exist |
| 2.3 | Rewards step by step: quests after the 3rd workout, badges after two weeks (earned quietly until then), earlier accounts keep everything; score and level moved from Today to Progress; a lone Today tile takes the full row |
| 2.4 | One turning 3D body on Today with a Session / This week switch, sets per muscle and untrained muscles; the duplicate body on Progress is gone |
| 2.5 | Colour legend under the 3D body, with one clear scale for Session (6+ sets) and This week (10+ sets) |
| 2.6 | Saga batch 1: no more fake league gains, "this session takes you to…", the traveller walks on the summary, Rest-Fire Tales during rest, a cliffhanger on every journal page |
| 2.7 | Saga batch 2: a Trial on every stretch of road, Crossroads with three paths (Mountain, Coast, Forest), ten rune Relics on the journey map |
| 2.8 | Saga batch 3: Sagas II and III with a full story to its ending, Freyja's letters after time off, weekly crew expeditions, Your Saga written from your own log |
| 2.9 | Instant start: returning users open from the copy on their phone while the cloud updates in the background; steps remembered; 3D body waits until the app has settled |
| 3.0 | Wander breaks: optional 10-minute walk reminders after each stretch of sitting, suggested for fat-loss, recomp and maintain goals |
| 3.1 | Body colours in four clear steps (untrained, started, building, full) with tap-to-focus legend dots |
| 3.2 | First female 3D figure and the Body figure setting (Automatic / Female / Male) |
| 3.3 | Matched pair of 3D figures (male and female from one base body, same style): smooth borders, grooves, rounded muscle groups; BodyParts3D retired |
| 3.4 | Missed sessions: rotation in rounds (a skipped session comes next, Catch-up label), projected top-up of one set for muscles a missed or trimmed session left short; balance over time: swaps counted for what they train, a muscle left 10+ days or short 2 of 3 weeks is named on the coach card and in the recap |
| 4.8 | Calmer Progress: lifts start folded (a lift's chart, standards and weekly log open on a tap), History shows the last 3 workouts, the Pro card left Progress (still in Settings), the section hints and the strength card's explanation went, the four figures keep only lines that carry news (+N records this week, Log a lift to get ranked) |
| 4.9 | Calmer Settings: five rows (You, Reminders, Experience, Account & data, Help), each with one line saying what's set, opening in place one at a time; every setting kept inside; the Pro card sits under the rows |
| 5.0 | One reaction per tap: ticking a set no longer floats +5 XP or opens the full-screen record pop-up mid-workout; a record (else a beaten ghost) is one gold line on the rest screen (one toast in the list view), the record still has its sound and is listed and shared on the summary; at most one pop-up plays at a time (level-ups and the recap never dropped) |
| 4.7 | Calmer Today: the workout card shows only the figure and a line of muscle names (the Session/This week switch, muscle rows, legend and sets per muscle open in a sheet from the figure); the journey line left the card; the coach note is a plain line; the warm-up in workout mode is a quiet row |
| 4.6 | Calm screens, part 1: workout one set at a time (big numbers changed by tap or drag, Done, full-screen rest with effort chips and the rest tale; everything else under the exercise list and "…"; "Show every set" keeps the old list), Today as the session plus three rows (This week, Habits, Journey) opening sheets; fixed the journey card's traveller walk (broken since 4.3) |
| 4.5 | Bronze exercise clips in the guide for bench press (barbell and dumbbell), push-ups, the floor crunch and the bodyweight squat, rendered from the 3DDisco pair with the seller's written OK (clips only, never the model) |
| 4.4 | Guests in a browser tab are told their training can be lost after a week away, with a workout count; the Home Screen app keeps the calm card |
| 4.3 | Cast bronze and gold figures with separate muscle heads; tapping a muscle row turns the figure and lights only it; flat map when a phone drops 3D, and it comes back. Clarity: brighter text, gold on the next action, one label and number style, calmer workout headers, empty states |
| 4.2 | One-tap reminders after the first workout: real training days, nothing else switched on; install steps in iPhone Safari, guests save first |
| 4.1 | Workout history on Progress: every workout of the program, newest first; open one to fix a set or delete it; deletions hold across devices |
| 4.0 | Security (from the review): crew members can only change their weekly numbers, error reports carry only your own id, logout releases the phone's rest alerts and the next account can claim them (`supabase-security-fix.sql`) |
| 3.9 | Totals never go backwards (batch 3 of the review): XP and level keep past cycles, all steps load (not just two years), at most two pop-ups in a row, journal line only when a page is unread, Trials open with quests, recap XP matches the level, lift quests survive a program switch |
| 3.8 | Coach weights (batch 2 of the review): more reps at the same weight is progress, not a stall; breaks follow your usual gap (no weekly 10% cut for once-a-week programs); lighter-day cuts never stack; light check-in days don't hold progress back; lighter is always at least one step lighter |
| 3.7 | Data safety (batch 1 of the whole-app review): a lift trained twice in a week keeps both sessions, a new 12-week cycle starts by itself after week 12, a background refresh can no longer wipe a save on its way, logging out cancels a queued save, one app version per page load after a deploy |
| 3.6 | Bigger library: 295 exercises in 48 movement families with angle/grip notes (upper chest, long head…), Kettlebell and Band, folded family rows when browsing, search that knows db/RDL/OHP, plurals and one wrong letter, swaps from the same movement or the whole library, timed holds in seconds |
| 3.5 | Warm-ups that fit the day: built from each day's muscles (lower, knee, hinge, push, pull), program items tagged by region, ramp-up on the first big lift with real plate steps, a warm-up step in workout mode, custom programs included |
| 1.82 | Sets per muscle on Progress: weekly hard sets per muscle against 10–20, with the source |
| 1.81 | Stall ladder for every program: +1 rep, +1 set, slower tempo, drop set (isolation only), then a reset |
| 1.80 | Odyr's Journal: a short story in Odyr's voice at every landmark, revealed line by line, read aloud by the phone's voice |
| 1.79 | Trust basics: real account deletion (server function), Export all my data, privacy page in English and French |
| 1.78 | Calm Today: the workout right after the journey and week strip, quests folded into one line, the coach tip only when it matters |
| 1.77 | First five minutes: Our pick for you (one question, one program), first-workout quest, Add to Home Screen card, crew invite links |
| 1.76 | Week strip in every lifting program (suggested days when a program has none); cardio days shown as optional, Rest instead of Walk; off days open on a rest-day card with optional cardio or lift anyway |
| 1.75 | Program descriptions rewritten to sell: the story behind each name, then what the training focuses on |
| 1.74 | Skadi: women's 4-day glute-first program (knee-control warm-up, easy cardio days, max 5 lifts a session); warning when a set goes to failure on hip thrusts, RDLs or split squats |
| 1.73 | Program menu split into Lifting and Cardio tabs, each numbered from 01 |
| 1.72 | Program menu line now "The first step on any path is choosing it." (no repeated "Every") |
| 1.71 | Program menu line: "Every path asks one thing of you first: to choose it." with a small twelve-week caption |
| 1.70 | Program levels set by the owner: Forge and Freyja Advanced; Valkyrie and Wayfarer Intermediate |
| 1.69 | Program cards all show difficulty (bars + level) and days a week in the tag, and Split · Session · Equipment underneath |
| 1.68 | Cardio programs (Horizon, Tempest, First Stride) with a guided session mode: blocks, countdown, beeps, screen kept awake, minutes logged per zone |
| 1.67 | Cardio as a setting that starts from your goal: Off, Light 60, Standard 150, High 300 min a week; ring, score and quests follow it |
| 1.66 | Crews: up to 8 friends on one ship, invite codes, ranked by effort (leagues) not weights, horns of encouragement (needs supabase-crews-setup.sql) |
| 1.65 | Ghost of your past self in workout mode (you, 4 weeks ago, to beat); weekly quests (three each Monday from your log and goal, 75 XP each) |
| 1.64 | Odyssey: everything you do moves your traveller along sagas of 1,000 leagues with named landmarks; saga card on Today shows how far you travelled since your last visit; landmark moments; journey screen |
| 1.63 | French opening quotes rewritten for native readers; seven lines now from French writers (Hugo, La Fontaine, Montaigne, Corneille, Boileau, Pascal, Alain); tier pop-up translated in French |
| 1.62 | Goal in your profile drives six daily habits in every program (protein for your weight, sleep, steps, eating for your goal), with sources; cardio zones and science in every program; program cards describe training, not fat loss or muscle; French names Enclume and Sentier |
| 1.61 | Each program card promises its result under the name (e.g. Freyja: "Sculpt stronger glutes and an hourglass shape.") |
| 1.60 | Programs renamed to fit the theme and what each does: Forge, Freyja, Anvil, Valkyrie, Wayfarer |
| 1.59 | Program menu: "For you" shows the programs written for your sex, the others folded under "More programs" |
| 1.58 | Made for women too: strength standards follow your sex on any program, Goddess top tier, women's max heart rate formula, women's programs first, program tags by focus, opening quotes without male-only language |
| 1.57 | Harder badges: every track re-paced (Iron after a few sessions, Platinum ~1 year, Obsidian 6+ years), earned badges re-measured once against the new targets; Progress lists one workout's lifts at a time (segments, opening on the last workout done) |
| 1.56 | Strength over time always in view: trend card at the top of Progress, a small line and % change on every lift, full chart by date across cycles, strength estimated from weight and reps |
| 1.55 | Progress without repeats: each lift opens its chart and strength standards right under its row; level, badges and tiers each shown once; score breakdown opens from the Today rings; XP breakdown in the trophy room |
| 1.54 | Three tabs (Today, Progress, Settings): Tracker becomes a Weekly log under each lift in Progress, Steps opens from the Today rings, no number shown in two places; +5 XP rises from each ticked set |
| 1.53 | Progress overview at the top of the tab (level ring and rank, consistency, this week, streak, records, strength, badges); levels go to 150 and each level takes longer (new rank Titan) |
| 1.52 | Sound fixed and extended: achievement pop-ups play reliably (sound re-enabled on every touch and after the phone locks), distinct sounds for records, badges, level-ups, new tiers and finishing a workout, 3-2-1 ticks at the end of rest, sounds mix with your music, Sounds setting |
| 1.51 | Rest on the lock screen: when the phone locks mid-rest, a notification shows when the rest ends and what's next, replaced by "Rest over" |
| 1.50 | Tab bar collapses into a pill while scrolling down (back on scroll up, at the top or on a tap); gold glint on the chosen tab; bar steps aside under sheets |
| 1.49 | Tab taps always register (no more taps lost to a tiny finger move) |
| 1.48 | Tab bar redesigned: narrower than the content, lifted off the bottom, slimmer, lighter glass with a top highlight |
| 1.47 | Anatomy body map (exercise sheet, Today, summary, weekly map on Progress); exercise library grows to 172 exercises with muscle and equipment filters; tab changes are instant; fade under the floating tab bar |
| 1.46 | Tab bar lens lands exactly centred (measured without the squeeze); one animation loop at a time |
| 1.44 | Tab bar lens re-aims when the bar resizes; no stuck lens after returning from another screen |
| 1.43 | Floating glass tab bar with a lens that lifts, glides, stretches and magnifies (iOS 26 style), draggable |
| 1.42 | One warm palette: no blue or green anywhere (rings, cardio, done states, tiers, medals, plates); Sapphire tier becomes Ruby |
| 1.41 | Reduce Motion now gives soft fades instead of no animation (cause of the flat feel on another phone); "Check this phone" diagnostics; checks for every program and new accounts. Confirmed fixed on an iPhone 17 Pro |
| 1.40 | Smoother first launch: opening-quote font shipped with the app (no jump), lighter word animation, libraries no longer delay the first screen |
| 1.39 | Exercise guide (animated demo, muscles, how-to, mistakes) for all 75 exercises; Odyr Pro waitlist with interests and fair price |
| 1.38 | Post-workout summary, share cards (workout, weekly recap), code split into organised files, automated checks run by GitHub on every push (first run green), error reports (table set up and tested) |
| 1.37 | Trophy room and Progress level ring in the Odyr-mark style, gold-dot section labels everywhere, quotes capped at ~14 words |
