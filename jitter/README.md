# Jitter

Move the GPS points of households or interviews before you share the data, so no one can find a home from the map.

- **Donut masking:** each point moves in a random direction, between a smaller and a larger distance, spread evenly over the ring's area, so none stays where it was.
- **Grid:** each point snaps to the centre of its square, so the homes in a square share one point.
- **A check:** how far points moved, and for how many the moved point is still closest to its own home among all the points in the data.
- Paste or open a CSV with latitude and longitude columns; other columns are kept. Save a new CSV with only the moved points, or with the originals as well for your own records.

Runs on the device; points are not sent anywhere (the map background tiles come from OpenStreetMap).
