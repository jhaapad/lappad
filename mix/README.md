# Mix

Measure Hindi-English code-mixing in transcripts and chats. Every word is tagged Hindi, English or other, whether the Hindi is in Devanagari or typed in English letters, using 20,000 common Hindi words, 15,000 English words, a list of everyday Roman Hindi words, English loanwords common in Hindi speech, and the neighbouring words for short words that could be either (main, to, me, par). Tap any word to correct its tag; the correction applies everywhere and every number updates.

Measures, per turn, per speaker and overall: the share of each language, the Code-Mixing Index (Das and Gambäck 2014: 0 for one language, up to 50 for an even mix), switch points and the I-index (Guzmán et al. 2017), the M-index (Barnett et al. 2000), and each turn's main language. Views: the words coloured with switches marked, a chart of CMI across the conversation, a speaker table, and the English words used inside mostly Hindi turns. Saves a word table and a turn table as CSV.

These indices are standard in code-switching research but are computed with research code; I found no tool that a non-programmer can paste a transcript into. Tagging is by word lists, not a trained model, so check the tags before you rely on the numbers.
