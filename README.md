# lappad

A shelf of small experiments by **jhaapad**. Each experiment lives in its own folder and runs straight from the browser, on a phone, a tablet or a computer. There is no build step: every folder is plain HTML, CSS and JavaScript.

Live at **https://jhaapad.github.io/lappad/** once GitHub Pages is switched on (Settings → Pages → Deploy from a branch → `main` / root).

## Experiments

Twenty experiments in five groups. Each folder has its own README with what it does and its limits.

### Make sounds

Instruments you play by drawing, drumming, walking, pointing a camera or singing.

| Folder | What it is |
| --- | --- |
| [`rico/`](rico/) | **Rico**. Ricochet, a music machine you draw. Draw strings, drop balls, and every bounce plays a note. |
| [`knock/`](knock/) | **Knock**. Drum on your desk and the mic turns each tap into a real drum. Layer loops, teach it your own sounds, add a groove or a bass line, and save it as a WAV. |
| [`prism/`](prism/) | **Prism**. Point your camera at anything and hear its colours. A beat sweeps the picture, the colours pick the chords, movement plays notes, and you can record a clip of it. |
| [`stride/`](stride/) | **Stride**. Phone in your pocket, then walk. Every step plays a note, your pace sets the tempo, and the band joins in as you speed up. A coach mode helps you hold a pace. |
| [`voice/`](voice/) | **Voicebrush**. Paint with your voice. Pitch sets the height, loudness the thickness and the tone the colour. Paint a score, a spiral or a kaleidoscope, then play the painting back. |

### Out in the world

For walks, rides and windows: things that use where you are and which way you face.

| Folder | What it is |
| --- | --- |
| [`scrawl/`](scrawl/) | **Scrawl**. Type a word and get a walk, run or ride whose GPS trace writes it on the map. Follow it live, then send it to Strava, Komoot, Garmin or Google Maps. |
| [`din/`](din/) | **Din**. Go for a walk and Din paints your route by how loud each stretch was, from quiet lanes to honking junctions. Mark what you hear, then export a poster or GPX. |
| [`drift/`](drift/) | **Drift**. A walk decided by chance. Draw a card or roll a die at each corner and let it pick the turn, then see the odd shape you walked. Five decks, a way home, GPX. |
| [`sunpath/`](sunpath/) | **Sunpath**. Where the sun will be, all year, from any spot. Hold the phone up to see today's path over the real sky, check how much sun a window gets each month, and find golden hour. |
| [`facing/`](facing/) | **Facing**. Point the phone anywhere and see every city and country you'd cross if you walked straight on around the world, and what's on the far side. Or pick a city and turn to face it. |

### Camera and light

The camera as a counter, a paintbrush and a radio.

| Folder | What it is |
| --- | --- |
| [`glow/`](glow/) | **Glow**. Light painting with your camera. In a dark room, wave a torch or a phone screen and Glow stacks the light into trails, with mirror patterns, bloom and video. |
| [`tally/`](tally/) | **Tally**. A traffic counter in your pocket. Prop the phone up, draw a line across a road or a doorway, and it counts what crosses, each way, minute by minute. |
| [`blink/`](blink/) | **Blink**. Send a short message from one phone to another with nothing but a flashing screen. One flashes, the other reads it through its camera. No network, no pairing. |

### Measure things

A phone is full of sensors. These turn them into instruments.

| Folder | What it is |
| --- | --- |
| [`echo/`](echo/) | **Echo**. Phone sonar. Echo chirps, listens for the bounce off a wall and guesses how far away it is, and it tells you honestly how sure it is. |
| [`room/`](room/) | **Roomprint**. Measure how a room sounds. A sweep from the speaker gives its echo time, band by band, like an acoustics lab, and works out how much soft stuff would tame it. |
| [`tremor/`](tremor/) | **Tremor**. Your phone as a seismograph. A paper drum records every shake through the floor, picks out steps, doors and passing trucks, and keeps an overnight log. Plus a steady-hand test. |
| [`airtime/`](airtime/) | **Airtime**. Leave the phone on the table at a meeting and see who's doing the talking: shares, turns, the longest monologue, and a nudge. Nothing is recorded. Or tap it like a chess clock. |

### Mind and senses

Reading, seeing, hearing and timing, tested and tricked.

| Folder | What it is |
| --- | --- |
| [`blitz/`](blitz/) | **Blitz**. A speed reader. Paste an article or open a file and read it one flash at a time, with your eye held still, at two or three times your normal pace. Test your speed, sprint, then check what stuck. |
| [`senses/`](senses/) | **Senses**. Five quick tests of your own senses: the highest pitch you can hear, your ear for pitch, colour vision, your feel for ten seconds and your reactions. Track them over time. |
| [`after/`](after/) | **Afterimage**. Tricks your eyes play, with your own photos. Stare at a strange negative and see a grey copy in full colour, or stare at a spiral and watch a still photo melt. |

Earlier experiments (Jhappad, Seeti, Patang, Chillao, Machhar and Dhakka) were taken off the shelf on 16 December 2026. They are still in the git history if you ever want one back.

## Adding an experiment

1. Make a new folder, for example `sketch-2/`, with its own `index.html`.
2. Add a card for it to the right group in the root `index.html` (copy any card).
3. Add a line to the table above.

Each experiment should stand on its own, so one can be changed or removed without touching the others. The only shared files are in `lib/`: `lib/kit/` (settings panel, storage and small helpers), `lib/leaflet/` (maps) and `lib/world/` (country outlines and a city list). Link back to the shelf with `<a href="../">`.

## Visit counter

Every page loads GoatCounter (no cookies), counted on the `kahaan.goatcounter.com` site under `/lappad/` and `/lappad/<folder>/` for each experiment. Visits to the experiments that were taken off the shelf still count toward the total. The front page shows the total on a lottery-style billboard and each experiment's own count on its card. The experiment pages count visits but show nothing. Only the page address is counted.

The billboard reads `https://kahaan.goatcounter.com/counter/<path>.json`, which works only while **Allow adding visitor counts on your website** is ticked in that GoatCounter site's settings. A new card joins the total by itself: the front page reads the folder from each card's link.

GoatCounter keeps a saved answer for each counter address for a few hours. The front page asks for a date range starting 1 January 2026, with a stamp that changes every five minutes, so it always gets a fresh count. Asking for the plain address can return an old saved `0`.

## Running locally

Any static server works, for example:

```
python3 -m http.server 8000
```

Then open http://localhost:8000/.
