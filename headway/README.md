# Headway

A bus stop survey on a phone. Tap each bus's route as it arrives, then how full it is (seats free, standing, packed, did not stop), and optionally how many got on and off. Tap when someone arrives to wait.

Results for every route and for the stop as a whole: number of buses, mean gap, spread (coefficient of variation), bunched pairs (gaps under a quarter of the planned or mean gap), long gaps (over twice), the average wait of someone arriving at random (E[h²] / 2E[h]), and the excess wait over half the timetable gap when you give the planned gap. A strip chart shows every arrival by route, with packed buses larger and buses that did not stop hollow. The log and the results save as CSV, and the screen is kept on while you watch.

Excess waiting time is a standard bus reliability measure, usually computed from GPS data the operator holds. I found no tool for measuring it by hand at a stop, which is what a researcher without that data can do.
