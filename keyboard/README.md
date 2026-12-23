# Keysong keyboard (Android)

A phone keyboard where every key plays a note. It uses the same rules as
[Keysong](../keysong/) on lappad, so a message typed here makes the same tune
as it does on the web page.

- Every key plays its note the moment your finger lands, like a key click but musical. Space and enter play the chord, delete plays the note it takes away.
- Sound goes out on the media volume, so silent or vibrate mode does not mute it. Settings has a Test the sound button.
- **Hindi:** tap हि and type how a word sounds in English letters ("kya haal hai"). It shows Devanagari as you type and offers words from a Hindi list; space takes the best one.
- **Brahmi:** tap the language key a second time. The same sound typing ("ashoka", "dhamma") now writes Brahmi letters, with Hindi words to pick from. The key beside ?123 opens a grid of every Brahmi letter with its Devanagari name in the corner: vowel signs drawn on 𑀓 so you see the joined shape, a halant (्), क्ष त्र ज्ञ श्र, र्, ्र, ्य, the vowels, ं ँ ः, danda and Brahmi numbers. Brahmi letters take two units of text each, so delete removes a whole letter. The Brahmi font is Noto Sans Brahmi (SIL Open Font License, in `assets/`).
- **Word suggestions** from an English word list, with typo fixes and "dont" to "don't". Fixing on space is off unless you turn it on.
- **Glide typing:** slide across the letters to write a word. In English it finds English words; in Hindi, slide the word's sound in English letters ("kya", "accha") and it writes क्या, अच्छा. The word plays as a tune, and the other likely words wait on the bar.
- A bubble shows the key under your finger, and holding delete keeps deleting, then goes word by word.
- **Play** on the keyboard plays the whole message as a song before you send it.
- **Send as song** adds a link that plays your message as music on lappad.
- Six instruments, six moods, any key. Notes stay silent in password fields.
- No internet permission and no libraries. It keeps nothing you type.

Built by GitHub Actions (`.github/workflows/keysong-keyboard.yml`) and published as
`keysong-keyboard.apk` on the `keysong-keyboard` release of this repository.
The signing key is kept in the repository's private Actions cache, not in the code.

Word lists in `app/src/main/assets/`: English and Hindi word frequencies from
[FrequencyWords](https://github.com/hermitdave/FrequencyWords) by Hermit Dave (from OpenSubtitles),
shared under CC BY-SA 4.0. The English list is trimmed to 30,000 words with some swear words removed.
