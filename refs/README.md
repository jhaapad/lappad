# Refcheck

Paste a reference list in any style; each entry is looked up in Crossref (by DOI or bibliographic search) and OpenAlex, matched by title words, and flagged for a different year, a different first author, a partial title match or a DOI that belongs to another work. Not found entries are flagged too. Export BibTeX, RIS, an APA list or a CSV report.

## Limits

The references are sent to Crossref and OpenAlex to look them up. Books without DOIs, reports and theses are often not found. Tested here with mocked lookups, not the live services.

Part of [lappad](../).
