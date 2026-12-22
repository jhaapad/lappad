# Backcheck

Compare a questionnaire with its back-translation, item by item. Items are matched by their numbers (Q1, 2., B3) or by line order. For each item Backcheck shows which words were dropped and which were added, the share of meaningful words kept, and flags the changes that most often alter what a question measures:

- a negation lost or added
- a different time frame ("last 12 months" to "last month", "after dark" to "at night")
- different numbers
- changed answer-scale words ("Sometimes" to "Rarely")
- items that became much shorter or longer, or lost half of an "and/or"

Near-synonyms that back-translators often swap (family and household, work and job) count as the same word. Save for review writes a CSV with an empty decision column for the translation team. Runs on the device.
