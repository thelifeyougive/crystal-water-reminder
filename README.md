# Crystal Water Reminder 💧

A crystal-glass water reminder and hydration tracker for Android, built with
plain HTML/CSS/JavaScript wrapped in [Capacitor](https://capacitorjs.com/).
No build step, no frameworks, no tracking — everything lives on your device.

## Features

- **Animated crystal orb** that fills with sloshing, bubbling water as you log
  drinks, showing your percentage of the daily goal.
- **12 drink types** (water, coffee, tea, juice, milk, soda, energy drink,
  sports drink, smoothie, soup, alcohol, other), each with a sensible
  hydration credit — coffee counts a little less than water, alcohol a lot
  less. Quick amounts, a custom slider, undo, and today's timeline.
- **Pace coach** that tells you whether you're ahead of or behind the pace
  needed to hit your goal inside your wake/sleep window.
- **Streaks, 7/30-day history charts, and achievements.**
- **Smart sip reminders** — pick an interval plus wake-up and bedtime; the
  app schedules real phone notifications inside that window only (via the
  Capacitor LocalNotifications plugin), with an in-app banner and chime as a
  fallback.
- **Goal calculator** from your weight and activity level, with ml/oz units.
- **Live appearance settings** — 8 accent palettes (Lagoon, Berry, Citrus,
  Mint, Grape, Coral, Sunshine, Midnight), Auto/Light/Dark theme, glass
  clarity and blur sliders, glass outlines, always-blur, animation speed,
  and interface size. Everything applies instantly and is saved.
- **✨ AI hydration estimates (optional)** — paste your own free
  [Google AI Studio](https://aistudio.google.com/apikey) (Gemini) API key in
  the You tab and tap "Ask AI how much of this counts" to get a more precise
  effective-ml credit per drink (juice sugar, coffee caffeine, and so on),
  with a one-line reason. You choose the AI credit or the standard credit
  before logging. Without a key, offline, or on error, the app cleanly falls
  back to the built-in credits.

## Your API key stays on your device

The Gemini key is **never hardcoded** and never leaves your phone except when
the app calls Google's Gemini API directly at your request. It is stored only
in the app's local storage, shown masked, and can be tested, replaced, or
removed in Settings. The same goes for your intake history and settings —
there is no server and no account.

## How the APK release works

Pushing to `main` (or running the workflow manually) triggers
`.github/workflows/build.yml`, which:

1. Installs Node 22, JDK 21, and the Capacitor dependencies.
2. Generates the Android project (`npx cap add android`) if it isn't present
   and syncs the `www/` web assets into it.
3. Sets `versionName 1.0.0` / `versionCode 1` and makes sure the manifest
   declares `POST_NOTIFICATIONS`, `SCHEDULE_EXACT_ALARM`, and `INTERNET`.
4. Builds `app-debug.apk`, renames it to `crystal-water-reminder-v1.0.0.apk`,
   uploads it as an Actions artifact, and publishes/updates the **v1.0.0**
   GitHub release with that APK attached.

So the installable app is always on the Releases page. Download the APK on
your phone and allow installs from your browser/files app if Android asks.

> **Debug-signed note:** the APK is signed with a debug key generated during
> the CI build. If a future build is signed with a different key, Android may
> refuse to install it over the old app ("app not installed") — uninstall the
> old app once, then install the new build. (Uninstalling clears saved
> history, settings, and your saved API key.)

## Project layout

```
www/
  index.html   the whole UI (Today / History / Remind / You)
  style.css    crystal-glass styling
  app.js       all app logic (vanilla JS, localStorage)
capacitor.config.json
package.json
.github/workflows/build.yml
```

The `android/` folder is generated in CI and is not committed.
