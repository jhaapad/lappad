# Keysong keyboard (Android)

A phone keyboard where every key plays a note. It uses the same rules as
[Keysong](../keysong/) on lappad, so a message typed here makes the same tune
as it does on the web page.

- Every key plays its note the moment your finger lands, like a key click but musical. Space and enter play the chord, delete plays the note it takes away.
- Sound goes out on the media volume, so silent or vibrate mode does not mute it. Settings has a Test the sound button.
- **Play** on the keyboard plays the whole message as a song before you send it.
- **Send as song** adds a link that plays your message as music on lappad.
- Six instruments, six moods, any key. Notes stay silent in password fields.
- No internet permission and no libraries. It keeps nothing you type.

Built by GitHub Actions (`.github/workflows/keysong-keyboard.yml`) and published as
`keysong-keyboard.apk` on the `keysong-keyboard` release of this repository.
The signing key is kept in the repository's private Actions cache, not in the code.
