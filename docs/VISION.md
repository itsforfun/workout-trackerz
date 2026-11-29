# Odyr — vision and house rules

Read this first. It is the short version of what the owner wants; CLAUDE.md has the technical detail and
docs/BACKLOG.md has every idea (built, next, dropped). Everyone working on Odyr — the main session and every
helper agent — works from this page. When the owner decides something new about direction, update it here.

## What Odyr is
- A workout app that turns training into a journey: "The path to greatness." Odyr (OH-deer) is named for the
  Norse Óðr, the wanderer who never stayed still. Themes: the endless road, steady change, listening to the body,
  endurance, never yielding. Avoid the word "odyssey" in copy.
- For everyday people who want to get stronger and stay consistent: busy people, beginners and returning lifters,
  women as much as men, gym or home. Many sit all day.
- It lives on the iPhone Home Screen (PWA), free to host (GitHub Pages + Supabase free/Pro). It may charge later
  (Odyr Pro waitlist); a native app is a later step.

## The feeling
- **Premium and calm.** Main screens are sparse: a headline, numbers, short labels. Explanations, science and tips
  live behind taps, sheets and expandable cards. Walls of text feel cheap to the owner.
- **Frictionless.** Fewer taps, fewer decisions, nothing in the way of the next set. New users reach their first
  workout fast. Rewards appear step by step, never all on day one.
- **Honest.** Science claims are cited and checked (PubMed, recent reviews first); judgement calls are labelled as
  such. No body-shaming, no "spot reduction", no promises of body results. Privacy is respected.
- **Motivating, not nagging.** Story (sagas, journal, trials), levels and badges reward showing up. Reminders are
  opt-in and calm.

## Look and sound
- Warm dark surfaces, gold for the main action, records, tiers and unlocks. Warm metals only: ivory, copper,
  stone, champagne, gold; terracotta for danger. **No blues, greens or purples. No emoji.** Icons are inline SVG.
- Fonts: Inter (UI), Bebas Neue (display), Instrument Serif (quotes, lines of story).
- Motion is smooth and purposeful; Reduce Motion keeps fades, removes movement.
- Women get the same look (no pink, no "for her" styling); the app adapts quietly to the user's sex
  (standards, figure, quotes, cycle check-in when chosen).

## Words
- English is plain and short, sentence case. French always uses "tu", gender-neutral where it can, written for
  French readers (not word for word). Every new English string needs its French line in lang/fr.js.
- Copy may carry a light touch of the saga (the road, Odyr, leagues); never heavy.

## How we work
- The owner works from an iPhone and is not a developer: explain plainly, give exact click paths, never ask for
  secret keys. The owner approves before anything is committed or deployed.
- Ideas go through the **idea coach** first (verdict, refined version, ideas built on it). Big changes are checked
  by the **reviewer** before the owner is asked to deploy. Research (sources, licences, models) goes to the
  **researcher**. The main session builds, coordinates the helpers and talks to the owner.
- Each change: tests pass in English and French (`?test`, `?test&lang=fr`), version bumped, CLAUDE.md and
  BACKLOG.md updated in the same commit.

## Decided against (and why)
- Netlify (cost). Supabase secret keys in the repo (never).
- 15-minute move breaks (not supported by evidence, people stop following them) → 10-minute wander breaks.
- Period calendar, predictions, phase-based training (turns Odyr into a health tracker; evidence weak).
- Programs sold as "fat loss" or "muscle" (that depends on habits; every program has goal-led habits).
- A narrator voice on the prologue (owner disliked it). Long walkthroughs (short tour + one-time tips instead).
- Mixing 3D figure styles (a medical male model next to a smooth female one); a paid model pack whose licence
  forbids shipping the file in an app.
