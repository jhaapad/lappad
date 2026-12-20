# Rico (Ricochet)

A music machine you draw. Draw strings, drop balls, and every bounce plays a note. Shorter strings sing higher, and every pitch snaps to a scale, so nothing sounds wrong.

Open it at **https://jhaapad.github.io/lappad/rico/**. It works with a finger, a pen or a mouse.

## How to play

- **Draw** a line to make a string. Pick one of 23 instruments first: Marimba, Bell, Harp, Synth, Kalimba, Steel pan, Music box, Pad, Bass, Woodblock, Choir, Piano, Guitar, Vibes, Glass, Flute, Organ, Koto, Sitar, 808, Hand drum, Drum kit (long strings kick, middling ones snap, short ones tick) and Celesta. Drag a string's end to retune it, or its middle to move it.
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
| Lo-fi | Muffled tape, vinyl crackle, a lazy tempo and Dorian chords. |
| Space | Almost no gravity; balls drift among stars and ring out. |
| Underwater | Slow, heavy and filtered, as if heard from under the sea. |
| Rain | Two scattered drops a beat, in the Japanese In scale. |
| Gamelan | Pelog tuning and a bronze glow. |
| Raga | Raga Yaman over a tanpura-like drone. |
| Arcade | Crunchy 8-bit sound and pixel colours. |
| Groove | A beat, chords and bass play along, and every bounce snaps to sixteenth notes. |
| Minimal | A look you can add to any mode: white lines on black, no labels, and the controls fade out after a few seconds. Tap an empty spot to bring them back. |

Each mode only sets starting values. You can still change tempo, gravity, bounce, scale, key, spray, balls per drip and collisions in Settings, and all of it is saved in the share link.

## Machines

Bouncing choir, Harp well, Polyrhythm funnels, Staircase, Zen garden (Meditation), Pachinko (Chaos), Meltdown (Berserk), Lo-fi beat, Drum circle, Raga evening, Gamelan court, Wind chimes (Space), Rain on tin roofs, Arpeggiator, Underwater cave, Pinball (Arcade), Pop machine (Groove), Random machine (it invents 30 machines, listens to each silently and keeps the best) and Empty canvas.

## Keys

D draw · R drip · E erase · M next mode · N minimal · F mirror · Space play or pause · Z undo · 1 to 9 instruments

## Settings extras

**Band**: none, a drone, chords and bass, a drum beat, or beat with chords and bass, all following the key, scale and tempo. **Snap bounces to the beat**: off, eighth or sixteenth notes (the sound waits for the grid; the picture does not). **Save the last minute as MIDI**: one track per instrument, drum kit on channel 10. Balls bump into each other, Spray, Balls per drip, Mirror drawing, Note names, Minimal look, Keep the screen awake while it plays, Full screen.

## Files

- `engine.js`: the physics. Fixed time step, so a machine plays the same way every time. Modes, scales, instruments and the machines live here.
- `audio.js`: the Web Audio synth: 23 instruments, reverb, a tempo synced echo, drive, an 8-bit crusher, a low-pass filter, vinyl crackle, backing drums and a drone.
- `app.js`: drawing, gestures, the looks, and the controls.

## Studio (December 2026)

The slider button at the top opens the Studio:

- **Evolve**: every 1, 2, 4 or 8 bars the machine changes one thing by itself (tilts a string, changes an instrument, slides a drip, stretches a string), for endless music that never quite repeats.
- **Photo into a machine**: the strongest straight edges in a photo become strings (Sobel edges, a Hough transform, and the longest run of edge pixels along each line), with drips above the highest ones.
- **Your sound**: record a second of anything; it becomes instrument 24, pitched from the note it was recorded at.
- **Tilt to steer**: on phones, gravity follows the tilt.
- **Mixer**: a level and mute for each instrument in the machine.
- **Simple controls** in Settings shows fewer instruments and hides the advanced settings.
