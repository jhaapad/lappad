# lappad

A shelf of small experiments by **jhaapad**. Each experiment lives in its own folder and runs straight from the browser, on a phone, a tablet or a computer. There is no build step: every folder is plain HTML, CSS and JavaScript.

Live at **https://jhaapad.github.io/lappad/** once GitHub Pages is switched on (Settings → Pages → Deploy from a branch → `main` / root).

## Experiments

| Folder | What it is |
| --- | --- |
| [`rico/`](rico/) | **Ricochet**, a music machine you draw. Draw strings, drop balls, and every bounce plays a note. Four modes (Classic, Meditation, Chaos, Berserk), a Minimal look and eleven instruments. |
| [`jhappad/`](jhappad/) | **Jhappad** (झापड़), a face you slap. Fifteen made-up faces (jellies, cartoon people, a robot, an alien, a monster, a potato) in six skin tones and three views, four slap sound styles, and six modes: Classic, Slow-mo, Dodge, 30 seconds, Tabla and Gentle. Put a name tag on it, write out what is bothering you, then burn the letter, let it fly or tear it up. Nothing typed is saved or sent. |
| [`seeti/`](seeti/) | **Seeti** (सीटी), count the pressure cooker whistles. Set the flame, count, and open the lid at the right moment. Whistles jam, neighbours' cookers go off, and too much pressure sends the lid to the ceiling. "Like home" hides the counter. |
| [`patang/`](patang/) | **Patang** (पतंग), a rooftop kite fight. Drag to fly, cross another kite's string and pull to cut it, then chase the kites that drift away. |
| [`chillao/`](chillao/) | **Chillao** (चिल्लाओ), blow up a balloon creature. Hold the button, or switch on Shout mode and shout at the mic. Let go and it flies round the room making rude noises. Each creature has a hidden limit, so wait too long and it pops. |
| [`machhar/`](machhar/) | **Machhar** (मच्छर), a mosquito hunt in a dark room. Listen for the buzz (headphones help), clap where you think it is, or flick the light to catch it on the wall before the light goes off again. Seven bites and the night is lost. |
| [`dhakka/`](dhakka/) | **Dhakka** (धक्का), a rush hour metro door seen from above. Push into the train before the doors shut, then push your way out again at your station. |

## Adding an experiment

1. Make a new folder, for example `sketch-2/`, with its own `index.html`.
2. Add a card for it to the root `index.html` (copy the Rico card).
3. Add a line to the table above.

Each experiment should stand on its own: no shared files between folders, so one can be changed or removed without touching the others. Link back to the shelf with `<a href="../">`.

## Visit counter

Every page loads GoatCounter (no cookies), counted on the `kahaan.goatcounter.com` site under the paths `/lappad/`, `/lappad/rico/`, `/lappad/jhappad/`, `/lappad/seeti/`, `/lappad/patang/`, `/lappad/chillao/`, `/lappad/machhar/` and `/lappad/dhakka/`. The front page shows the total on a lottery-style billboard and each experiment's own count on its card. The experiment pages count visits but show nothing. Only the page address is counted, never a name or a letter typed into Jhappad.

The billboard reads `https://kahaan.goatcounter.com/counter/<path>.json`, which works only while **Allow adding visitor counts on your website** is ticked in that GoatCounter site's settings. When you add an experiment, add its path to `PAGES` in `index.html` so it joins the total.

## Running locally

Any static server works, for example:

```
python3 -m http.server 8000
```

Then open http://localhost:8000/.
