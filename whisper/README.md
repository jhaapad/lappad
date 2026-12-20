# Whisper

Send up to 140 characters from one device to another by sound: 16-tone FSK with a two-tone start signal and a CRC-16 checksum.

## How it works

Two modes: clear tones around 1.2 to 3 kHz (most reliable) and high tones around 16 kHz (quieter to people). Decoding uses Goertzel filters.

## Limits

Both devices must use the same mode. Tested by encoding and decoding with added noise in the browser, not between two real phones.

Part of [lappad](../).
