# Rico (Ricochet)

A music machine you draw. Draw strings, drop balls, and every bounce plays a note. Shorter strings sing higher, and every pitch snaps to a scale, so nothing sounds wrong.

Open it at **https://jhaapad.github.io/lappad/rico/**. It works with a finger, a pen or a mouse.

## How to play

- **Draw** a line to make a string. Pick one of eleven instruments first: Marimba, Bell, Harp, Synth, Kalimba, Steel pan, Music box, Pad, Bass, Woodblock and Choir. Drag a string's end to retune it, or its middle to move it.
- **Mirror** (in the instrument row, or F) draws every string twice, once on each side.
- **Drip**: tap to place a drip that drops balls on the beat. Drag while placing to throw them. Tap a drip to change how often it drips.
- **Erase**: swipe across strings and drips.
- **Share** puts the whole machine into a link. **Record** saves what you hear as an audio file.

## Modes

Tap the name at the top left to open Modes and machines.

| Mode | Feel |
| --- | --- |
| Classic | The original: steady, bright, clean. |
| Meditation | Slow tempo, low gravity, long reverb and echoes, a breathing glow and long soft trails. |
| Chaos | Whole tone scale. Balls spray out at random and bump into each other with little clicks. Rings turn into spinning hexagons and the colours drift. |
| Berserk | 176 bpm, heavy gravity, three balls a beat, distortion, and the screen shakes on hard hits (turned off if your device asks for reduced motion). |
| Minimal | A look you can add to any mode: white lines on black, no labels, and the controls fade out after a few seconds. Tap an empty spot to bring them back. |

Each mode only sets starting values. You can still change tempo, gravity, bounce, scale, key, spray, balls per drip and collisions in Settings, and all of it is saved in the share link.

## Machines

Bouncing choir, Harp well, Polyrhythm funnels, Staircase, Zen garden (Meditation), Pachinko (Chaos), Meltdown (Berserk), Random machine (it invents 30 machines, listens to each silently and keeps the best) and Empty canvas.

## Keys

D draw · R drip · E erase · M next mode · N minimal · F mirror · Space play or pause · Z undo · 1 to 9 instruments

## Settings extras

Balls bump into each other, Spray, Balls per drip, Mirror drawing, Note names, Minimal look, Keep the screen awake while it plays, Full screen.

## Files

- `engine.js`: the physics. Fixed time step, so a machine plays the same way every time. Modes, scales, instruments and the machines live here.
- `audio.js`: the Web Audio synth: eleven instruments, reverb, a tempo synced echo and a drive stage for Berserk.
- `app.js`: drawing, gestures, the looks, and the controls.
