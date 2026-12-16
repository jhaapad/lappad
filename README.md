# lappad

A shelf of small experiments by **jhaapad**. Each experiment lives in its own folder and runs straight from the browser, on a phone, a tablet or a computer. There is no build step: every folder is plain HTML, CSS and JavaScript.

Live at **https://jhaapad.github.io/lappad/** once GitHub Pages is switched on (Settings → Pages → Deploy from a branch → `main` / root).

## Experiments

| Folder | What it is |
| --- | --- |
| [`rico/`](rico/) | **Ricochet**, a music machine you draw. Draw strings, drop balls, and every bounce plays a note. Four modes (Classic, Meditation, Chaos, Berserk), a Minimal look and eleven instruments. |
| [`blitz/`](blitz/) | **Blitz**, a speed reader. Paste text or open a file and read it one flash at a time with the focus letter held in one spot, or in a flowing view with a moving highlight. Speed test, sprints, a recall quiz, reading stats, 6 themes and 6 fonts. |
| [`prism/`](prism/) | **Prism**, colour to music with the camera. Four ways to play (scan, chords, wave, follow), 7 moods, 12 scales, 5 looks, drums, echo, reverb and clip recording. Works with a photo or a demo if there is no camera. |
| [`knock/`](knock/) | **Knock**, a desk drummer. The mic hears taps on a table and turns them into kick, snare, hat and perc, then loops them in layers. Teach it your own sounds, use them as a kit, add a groove or a bass line, share a link or save a WAV. |
| [`scrawl/`](scrawl/) | **Scrawl**, a street writer. Type a word (or draw a shape) and it finds a walking, running or cycling route whose GPS trace spells it, scores how readable it stays, follows you live and saves your trace. Exports GPX (Strava, Komoot, Garmin, OsmAnd), KML (Google My Maps), GeoJSON, a Google Maps link and a share picture. |
| [`stride/`](stride/) | **Stride**, music from your walk. The phone's motion sensor hears each step, every step plays a note, your pace sets the tempo and the band joins in as you speed up. Six styles, keys, scales, a pace coach, recording and history. |
| [`din/`](din/) | **Din**, a walk painted by noise. GPS draws the route and the microphone colours each stretch from quiet to very loud. Relative levels unless calibrated, no sound recorded. Marks, summary, poster, GPX, GeoJSON and CSV. |
| [`glow/`](glow/) | **Glow**, light painting. The camera stacks bright frames into light trails in a dark room. Threshold, blend, colour modes, mirror symmetry, bloom, timed exposures, gallery, video, and a phone-as-torch mode. |
| [`echo/`](echo/) | **Echo**, phone sonar (experimental). Chirps, listens for the echo off a wall and estimates the distance, always showing how sure it is. Calibration, several chirp types, history. |

Earlier experiments (Jhappad, Seeti, Patang, Chillao, Machhar and Dhakka) were taken off the shelf on 16 December 2026. They are still in the git history if you ever want one back.

## Adding an experiment

1. Make a new folder, for example `sketch-2/`, with its own `index.html`.
2. Add a card for it to the root `index.html` (copy the Rico card).
3. Add a line to the table above.

Each experiment should stand on its own: no shared files between folders, so one can be changed or removed without touching the others. Link back to the shelf with `<a href="../">`.

## Visit counter

Every page loads GoatCounter (no cookies), counted on the `kahaan.goatcounter.com` site under the paths `/lappad/`, `/lappad/rico/`, `/lappad/blitz/`, `/lappad/prism/`, `/lappad/knock/`, `/lappad/scrawl/`, `/lappad/stride/`, `/lappad/din/`, `/lappad/glow/` and `/lappad/echo/`. Visits to the experiments that were taken off the shelf still count toward the total. The front page shows the total on a lottery-style billboard and each experiment's own count on its card. The experiment pages count visits but show nothing. Only the page address is counted.

The billboard reads `https://kahaan.goatcounter.com/counter/<path>.json`, which works only while **Allow adding visitor counts on your website** is ticked in that GoatCounter site's settings. When you add an experiment, add its path to `PAGES` in `index.html` so it joins the total.

GoatCounter keeps a saved answer for each counter address for a few hours. The front page asks for a date range starting 1 January 2026, with a stamp that changes every five minutes, so it always gets a fresh count. Asking for the plain address can return an old saved `0`.

## Running locally

Any static server works, for example:

```
python3 -m http.server 8000
```

Then open http://localhost:8000/.
