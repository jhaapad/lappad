# Ranger

Measure the distance between two phones with sound alone. Open the page on both phones; set one to Answer and the other to Measure. The measuring phone plays a rising chirp; the answering phone hears it and plays a falling chirp back. Each phone records both chirps, including its own, so the time between them on each phone's own recording gives the distance, without the phones' clocks having to agree and without any network: d = c/2 × (ΔA − ΔB). This is the two-way ranging method of BeepBeep (Microsoft Research, 2007), which as far as I can find has been published as research but not as a tool anyone can open.

The answering phone sends its timing back as six short tones (five digits and a check digit). If the tones are not heard, it also shows the number on screen to type in by hand. Several rounds give a median and a spread. Calibrate once at a known gap to remove the offset between each phone's speaker and microphone, and set the air temperature for the speed of sound. A log of measurements saves as CSV.

Limits: tested on simulated recordings (within the calibration offset at 0.3, 1 and 2.5 m), not yet on two real phones. Expect a few centimetres in a quiet room; echoes, noise and phones in pockets make it worse. Needs microphone permission, and works in Chrome, Edge and Safari.
