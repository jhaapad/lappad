# Skip

Paste a questionnaire and check the routing written into it before it goes to the field. Skip finds the questions (numbered Q1, 1., B3 or 2a) and every instruction like "If No, go to Q12", "skip to 7", "→ Q5", "end interview" or प्रश्न 12 पर जाएँ, then flags:

- jumps to a question that doesn't exist, often left over from renumbering
- jumps backwards, which repeat questions or loop
- question numbers used twice, or skipped
- questions that no path through the interview can reach
- questions that start "If…" but that nobody is routed around

The Map view draws every jump as an arc; Walk through lets you answer your way through the questionnaire to try a path. Save report writes the problems and every route to a text file. Open a .docx or paste text. Runs on the device.
