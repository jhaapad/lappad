# Keysong keyboard (Android)

A phone keyboard where every key plays a note. It uses the same rules as
[Keysong](../keysong/) on lappad, so a message typed here makes the same tune
as it does on the web page.

- Every key plays its note the moment your finger lands, like a key click but musical. Space and enter play the chord, delete plays the note it takes away.
- Sound goes out on the media volume, so silent or vibrate mode does not mute it. Settings has a Test the sound button.
- **Hindi:** tap हि and type how a word sounds in English letters ("kya haal hai"). It shows Devanagari as you type and offers words from a Hindi list; space takes the best one.
- **Brahmi:** tap the language key a second time. The same sound typing ("ashoka", "dhamma") now writes Brahmi letters, with Hindi words to pick from. The key beside ?123 opens a grid of every Brahmi letter with its Devanagari name in the corner: vowel signs drawn on 𑀓 so you see the joined shape, a halant (्), क्ष त्र ज्ञ श्र, र्, ्र, ्य, the vowels, ं ँ ः, danda and Brahmi numbers. Brahmi letters take two units of text each, so delete removes a whole letter. The Brahmi font is Noto Sans Brahmi (SIL Open Font License, in `assets/`).
- **Music button:** play, send as song, the instrument and silent sit behind the ♪ button on the bar, so the bar stays quiet until you want them.
- **Floating keyboard:** the button beside the clipboard makes the keyboard a smaller panel you drag by its top bar anywhere on the screen; the arrow on that bar puts it back.
- **Emoji:** the ☺ button opens emoji by group, with the ones you used last first. Search finds them by word ("cat", "party", "heart").
- **Convert:** in Hindi or Brahmi, the 𑀅⇄a button turns the line you are on, or what you selected, into Devanagari, Roman letters with marks (IAST) or Brahmi; tap the version you want. With nothing typed on the line it converts what you copied last, and the ⇄ on any clipboard history item does the same for that item: the version you tap is pasted and copied.
- **Number pad:** a phone-style pad with big digits opens by itself in number and phone fields, and from the 123 key on the symbols page.
- **Morse writing:** tap the language key past Brahmi (•—). Now every letter you type on the normal keys goes into the text as its dots and dashes, with a space between letters and a slash between words; delete takes back a whole letter.
- **Morse code:** the •— key on the symbols page opens two big keys, dot and dash. Each tap beeps, the bar shows the letter so far, and a short pause or space types it (the pause is set in Settings). The convert button turns typed text into dots and dashes and back, The "sends A / sends •—" key beside ABC switches between typing letters and typing the dots and dashes themselves (silently, a space between letters and a slash between words), and "Morse beeps" in Settings makes every letter you type beep its code.
- **Number row** is on by default, and Hindi and Brahmi have a full stop key beside the danda.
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
