# Body Tape

Monthly tape-measurement log as a static PWA. Same pattern as Day Log and IC4 Ride Caller: no build step, hosted on GitHub Pages, writes to a private Google Sheet through a token-gated Apps Script web app. Entries queue offline and sync later; each session carries an id so retries never duplicate rows.

## Files

- `index.html`, `style.css`, `sw.js`, `manifest.webmanifest`, `icons/` — the app shell
- `app.js` — entry module (`<script type="module">`), wires the tabs together
- `js/state.js` (protocol, storage, units, sync), `js/measure.js` (list view, step-through, summary sheet), `js/trends.js`, `js/charts.js` (SVG line/spark/bar charts), `js/figure.js` (body figure for the Guide and the body map), `js/views.js` (History, Guide, Settings)
- `apps-script/Code.gs` — the sheet backend
- `test/` — Playwright end-to-end test, a Python mock of the Apps Script backend, and screenshots

Plain ES modules, no build step and no dependencies. When you add a module, add it to `ASSETS` in `sw.js` and bump `CACHE` there.

## Setup (once)

1. Create a new Google Sheet (keep it Restricted). Extensions > Apps Script, replace the contents with `apps-script/Code.gs`, save.
2. Run `setup` from the editor (authorize when asked). Open View > Executions or the log and copy the `TOKEN`.
3. Deploy > New deployment > Web app. Execute as: Me. Who has access: Anyone. Copy the `/exec` URL.
4. Push this folder to a repo, enable GitHub Pages on `main`, open the page on the phone, Add to Home screen.
5. Settings tab: paste the URL and token, Save and test. Then Import 2026 sessions if you want the three old-protocol rows as reference.

To rotate the token, run `resetToken` in the script editor and enter the new value in Settings. After editing `Code.gs`, Deploy > Manage deployments > edit > New version, or the old code keeps running.

## Sheet layout

One tab `Sessions`, one row per session. Base columns `id`, `logged_at`, `date`; then `weight_lb`, each site in cm (`neck`, `chest`, `waist`, `hip`, `uthigh_r`, `uthigh_l`, `bic_r`, `bic_l`, `fore_r`, `fore_l`, `thigh_r`, `thigh_l`, `calf_r`, `calf_l`), the raw reads as `<site>_reads` (e.g. `38.0/38.2`, so also `uthigh_r_reads` and `uthigh_l_reads`), and `note`. New keys from the app become new columns automatically: the upper-thigh columns appear at the right of the sheet the first time a session with them is saved, and older rows simply leave them blank. Code.gs needs no change or redeploy for this. Units in the sheet are always cm and lb; the display unit is a Settings choice.

## Sites

Nine sites, numbered top to bottom as measured: 1 neck, 2 chest, 3 waist, 4 hip, 5 upper thigh, 6 biceps, 7 forearm, 8 thigh, 9 calf. Paired sites are right then left.

Upper thigh (new in 2.0): a fixed distance below the gluteal fold (the crease where the buttock meets the thigh), default 8 cm (about 3 to 3.5 in), pen-marked; tape level round the thigh. Standing, feet hip-width, weight even, leg relaxed. Set your own distance under Settings > Marks (also in Guide > Your marks).

## Measuring

- **Step-through** (Measure > Step-through > Start session): one site at a time, full screen. Landmark, posture and your mark sit above large numeric inputs (two reads; right then left for paired sites), with the running mean and the spread warning. Next/Back or swipe left/right; Enter on the keyboard moves to the next box. "Site 3 of 9" shows progress; you can close and resume, and the chips on the Measure tab jump to any site.
- **All sites**: the original list. The toggle remembers your choice.
- Each site shows last session's value ("last 78.2"). An entry more than 2 cm from it is flagged "check this", but saving is never blocked.
- Weight is prefilled when a session on the same date already has one.
- The form autosaves as a draft; a "Draft from …" banner offers Discard. Editing a session from History keeps its id, so saving replaces the sheet row in place.
- After Save, a summary sheet compares this session with the last one and shows the sheet sync state ("Saved to sheet ✓" once the upload finishes).

## What the app computes

- Waist-to-hip and waist-to-height ratios, with the 0.90 and 0.50 risk thresholds drawn as reference lines
- Navy circumference body-fat estimate (men: waist, neck, height). Tracks direction well; the absolute value reads low for men with small necks, so compare it to itself, not to DEXA
- Right-minus-left asymmetry for upper thigh, biceps, forearm, thigh, calf
- Trends: summary tiles (weight, waist, hip, WHtR, Navy BF, thigh and upper-thigh R−L) with deltas vs baseline and sparklines; an all-sites overview grid (tap to jump to the chart); a change-since-baseline bar chart; a body map coloured by direction (down teal, up orange) and size of change; full charts grouped as Trunk, Arms, Legs, Ratios (with weight), Asymmetry. Each chart shows the baseline and a ±0.5 cm tape-noise band; tap a chart to read a session.
- Range 3, 6, 12 months or All (counted back from the latest session). Baseline defaults to the first session not marked "old protocol"; your choice is remembered.

## Protocol notes

- The "how" button on each site in the Measure tab shows the landmark, posture, and your personal mark distance (set under Settings > Marks or Guide > Your marks; stored on the device, included in the JSON export).
- Two reads per site; the mean is stored and the raw reads are kept. A spread over 0.5 cm is flagged.
- The three 2026 seed rows were taken with the old largest-value method and have no upper-thigh values. Trends defaults its baseline to the first session after them.

## Testing

```
python3 test/mock_server.py 8765 8766 &      # app on :8765, mock Apps Script on :8766/exec (token test-token)
npm i --prefix /tmp/pw playwright             # anywhere outside the repo
NODE_PATH=/tmp/pw/node_modules CHROMIUM=/usr/bin/chromium node test/e2e.cjs
```

The test runs at 412×915, device scale 2.625, in light and dark. It seeds the three 2026 sessions plus six synthetic monthly ones and checks: no console errors, no horizontal overflow on any tab, every chart card under 60% of the viewport, a step-through session with all 9 sites reaching the mock, edit and delete round-trips, drafts, marks, export, cache across reload and offline load. Screenshots land in `test/`.
