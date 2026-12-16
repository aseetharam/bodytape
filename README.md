# Body Tape

Monthly tape-measurement log as a static PWA. Same pattern as Day Log and IC4 Ride Caller: no build step, hosted on GitHub Pages, writes to a private Google Sheet through a token-gated Apps Script web app. Entries queue offline and sync later; each session carries an id so retries never duplicate rows.

## Files

- `index.html`, `style.css`, `app.js`, `sw.js`, `manifest.webmanifest`, `icons/` — the app
- `apps-script/Code.gs` — the sheet backend

## Setup (once)

1. Create a new Google Sheet (keep it Restricted). Extensions > Apps Script, replace the contents with `apps-script/Code.gs`, save.
2. Run `setup` from the editor (authorize when asked). Open View > Executions or the log and copy the `TOKEN`.
3. Deploy > New deployment > Web app. Execute as: Me. Who has access: Anyone. Copy the `/exec` URL.
4. Push this folder to a repo, enable GitHub Pages on `main`, open the page on the phone, Add to Home screen.
5. Settings tab: paste the URL and token, Save and test. Then Import 2026 sessions if you want the three old-protocol rows as reference.

To rotate the token, run `resetToken` in the script editor and enter the new value in Settings. After editing `Code.gs`, Deploy > Manage deployments > edit > New version, or the old code keeps running.

## Sheet layout

One tab `Sessions`, one row per session. Base columns `id`, `logged_at`, `date`; then `weight_lb`, each site in cm (`neck`, `chest`, `waist`, `hip`, `bic_r`, `bic_l`, `fore_r`, `fore_l`, `thigh_r`, `thigh_l`, `calf_r`, `calf_l`), the raw reads as `<site>_reads` (e.g. `38.0/38.2`), and `note`. New keys from the app become new columns automatically. Units in the sheet are always cm and lb; the display unit is a Settings choice.

## What the app computes

- Waist-to-hip and waist-to-height ratios, with the 0.90 and 0.50 risk thresholds drawn as reference lines
- Navy circumference body-fat estimate (men: waist, neck, height). Tracks direction well; the absolute value reads low for men with small necks, so compare it to itself, not to DEXA
- Right-minus-left asymmetry for biceps, forearm, thigh, calf
- Delta tiles against a selectable baseline session; a ±0.5 cm band (tape noise) around the baseline on each site chart

## Protocol notes

- The "how" button on each site in the Measure tab shows the landmark, posture, and your personal mark distance (set under Guide > Your marks; stored on the device, included in the JSON export).
- Two reads per site; the mean is stored and the raw reads are kept. A spread over 0.5 cm is flagged.
- The three 2026 seed rows were taken with the old largest-value method. Pick the first session under the new protocol as the baseline in Trends.
