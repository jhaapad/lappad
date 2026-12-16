# Scrawl

Type a word, and Scrawl finds streets near you that spell it. Walk, run or cycle the route and your GPS trace writes the word on the map.

## What it does
- **Word to route.** A single-stroke font is laid on the map at any size, angle, width and slant, then matched to real paths. Numbers and a few shapes (♥ ★ → ! ? + # @) work too.
- **Draw your own.** Sketch any shape on the map with a finger or mouse and route that instead.
- **Walk, run or cycle.** Walking and running use footpaths, cycling uses bike routes. Pace settings give the time.
- **Match score.** Shows how much the route still looks like the word. *Try a better fit* tests nearby positions, angles and sizes and keeps the best.
- **Follow it live.** Shows your position, the part you have written, the next turn (spoken if you like), and warns when you leave the route. The screen stays awake.
- **Save my trace.** A GPX of where you really went, with times, ready to upload to Strava as an activity.
- **Exports.** GPX (track, route or both), KML for Google My Maps and Google Earth, GeoJSON, a Google Maps link, a share link, text directions and a poster picture. Routes can be kept in the browser.

## What each export keeps
| Export | Keeps |
|---|---|
| GPX | The exact line. Strava (Routes, Import), Komoot, Garmin Connect, OsmAnd, Organic Maps and most route apps import it. |
| KML | The exact line, for Google My Maps and Google Earth. |
| Google Maps link | Start, end and up to 9 stops. Google picks its own streets between them, so the word comes out rougher. |
| GeoJSON | The exact line, for mapping tools. |

## Services
All free and keyless, used one request at a time:
- Map tiles: [OpenStreetMap](https://www.openstreetmap.org/copyright) (© OpenStreetMap contributors).
- Routing: [OSRM servers run by FOSSGIS](https://routing.openstreetmap.de/about.html) at routing.openstreetmap.de (foot and bike profiles). Long words are sent in parts of up to 25 points, about a second apart.
- Search: [Nominatim](https://operations.osmfoundation.org/policies/nominatim/), only when you press Search, never as you type.
- Map library: [Leaflet](https://leafletjs.com) 1.9.4, stored in `../lib/leaflet/` (BSD 2-clause).

Nothing is stored on a server. Saved routes and settings live in your browser's local storage.
