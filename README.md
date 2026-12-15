# lappad

A shelf of small experiments by **jhaapad**. Each experiment lives in its own folder and runs straight from the browser, on a phone, a tablet or a computer. There is no build step: every folder is plain HTML, CSS and JavaScript.

Live at **https://jhaapad.github.io/lappad/** once GitHub Pages is switched on (Settings → Pages → Deploy from a branch → `main` / root).

## Experiments

| Folder | What it is |
| --- | --- |
| [`rico/`](rico/) | **Ricochet**, a music machine you draw. Draw strings, drop balls, and every bounce plays a note. Four modes (Classic, Meditation, Chaos, Berserk), a Minimal look and eleven instruments. |
| [`jhappad/`](jhappad/) | **Jhappad** (झापड़), a jelly face you slap. Swipe to slap, swing the phone to air slap, or play it as a tabla. Put a name tag on it, write out what is bothering you, then burn the letter, let it fly or tear it up, and breathe with the jelly after. Nothing typed is saved or sent. |

## Adding an experiment

1. Make a new folder, for example `sketch-2/`, with its own `index.html`.
2. Add a card for it to the root `index.html` (copy the Rico card).
3. Add a line to the table above.

Each experiment should stand on its own: no shared files between folders, so one can be changed or removed without touching the others. Link back to the shelf with `<a href="../">`.

## Visit counter

Every page loads GoatCounter (no cookies), counted on the `kahaan.goatcounter.com` site under the paths `/lappad/`, `/lappad/rico/` and `/lappad/jhappad/`. The front page shows the total on a lottery-style billboard and each experiment's own count on its card. The experiment pages count visits but show nothing. Only the page address is counted, never a name or a letter typed into Jhappad.

The billboard reads `https://kahaan.goatcounter.com/counter/<path>.json`, which works only while **Allow adding visitor counts on your website** is ticked in that GoatCounter site's settings. When you add an experiment, add its path to `PAGES` in `index.html` so it joins the total.

## Running locally

Any static server works, for example:

```
python3 -m http.server 8000
```

Then open http://localhost:8000/.
