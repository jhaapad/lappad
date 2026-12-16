# lappad

A shelf of small experiments by **jhaapad**. Each experiment lives in its own folder and runs straight from the browser, on a phone, a tablet or a computer. There is no build step: every folder is plain HTML, CSS and JavaScript.

Live at **https://jhaapad.github.io/lappad/** once GitHub Pages is switched on (Settings → Pages → Deploy from a branch → `main` / root).

## Experiments

| Folder | What it is |
| --- | --- |
| [`rico/`](rico/) | **Ricochet**, a music machine you draw. Draw strings, drop balls, and every bounce plays a note. Four modes (Classic, Meditation, Chaos, Berserk), a Minimal look and eleven instruments. |
| [`yoink/`](yoink/) | **Yoink**, a junk magnet brawl. Hold to pull every scrap of junk in the room onto you, then let go to fling it at the monsters trying to eat you. A coat of junk is your armour, wrecked monsters burst into more junk, long chains start a frenzy, and the waves never stop. |

Earlier experiments (Jhappad, Seeti, Patang, Chillao, Machhar and Dhakka) were taken off the shelf on 16 December 2026. They are still in the git history if you ever want one back.

## Adding an experiment

1. Make a new folder, for example `sketch-2/`, with its own `index.html`.
2. Add a card for it to the root `index.html` (copy the Rico card).
3. Add a line to the table above.

Each experiment should stand on its own: no shared files between folders, so one can be changed or removed without touching the others. Link back to the shelf with `<a href="../">`.

## Visit counter

Every page loads GoatCounter (no cookies), counted on the `kahaan.goatcounter.com` site under the paths `/lappad/`, `/lappad/rico/` and `/lappad/yoink/`. Visits to the experiments that were taken off the shelf still count toward the total. The front page shows the total on a lottery-style billboard and each experiment's own count on its card. The experiment pages count visits but show nothing. Only the page address is counted.

The billboard reads `https://kahaan.goatcounter.com/counter/<path>.json`, which works only while **Allow adding visitor counts on your website** is ticked in that GoatCounter site's settings. When you add an experiment, add its path to `PAGES` in `index.html` so it joins the total.

GoatCounter keeps a saved answer for each counter address for a few hours. The front page asks for a date range starting 1 January 2026, with a stamp that changes every five minutes, so it always gets a fresh count. Asking for the plain address can return an old saved `0`.

## Running locally

Any static server works, for example:

```
python3 -m http.server 8000
```

Then open http://localhost:8000/.
