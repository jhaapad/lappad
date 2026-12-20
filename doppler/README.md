# Doppler

Record a car, train or bike passing by and get its speed from the pitch drop.

## How it works

Finds the moment of closest approach (loudest), measures how far every frame's log-frequency spectrum is shifted against that moment by cross-correlation, and fits the Doppler curve L(t) = -ln(1 + v·u/c), u = s/√(s² + d²), for speed v, distance d and pass time. Air temperature sets the speed of sound. A made-up car checks it: 30, 50, 70, 90 and 120 km/h read back within 0.5 km/h.

## Limits

Needs one vehicle, a steady engine note and a fairly quiet background. Gear changes or braking during the pass throw it off. Not tested with a real microphone here.

Part of [lappad](../).
