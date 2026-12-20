# Sift

Search many PDFs at once: words within a chosen distance of each other, exact phrases, wildcards, alternatives and exclusions, with the printed page label. A grid shows which PDFs mention which terms. Keep quotes with notes and export them as Markdown or CSV.

## How it works

PDF text is extracted with PDF.js (Apache 2.0) and kept in IndexedDB on the device.

## Limits

Scanned PDFs without a text layer can't be searched. Opening a page relies on the browser's PDF viewer.

Part of [lappad](../).
