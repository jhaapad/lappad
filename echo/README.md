# Echo

Phone sonar. The phone plays a short chirp, listens for the bounce off a wall, and works out how far away the wall is from the delay (sound takes about 6 ms to go 1 m and back).

It is an experiment, so it always shows how sure it is: Sure, Fairly sure, Unsure, or Can't tell, with the reason. Several pings per reading are averaged, and the confidence comes from how far the echo stands out above the noise and how well the pings agree.

- **Ping** takes one reading; **Keep pinging** repeats.
- **Calibrate**: learn the phone's own sound in open space, then measure a known 1 m to correct the offset.
- **Settings**: sound (audible chirp, soft, near-ultrasonic, or your own range and length), volume, pings per reading, nearest or strongest echo, range, air temperature, units.
- **Demo** runs on a made-up recording, so you can see what a good reading looks like.

Nothing is recorded or sent anywhere. Readings stay in this browser.

Works best with a big flat wall 0.5 to 4 m away in a quiet room. Phones that keep their call noise clean-up switched on can hide echoes.
