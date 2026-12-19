# Shards

Split a password, recovery phrase or any secret into cards. Any chosen number of them (say 3 of 5) bring it back; fewer reveal nothing at all.

- Uses Shamir's secret sharing over GF(256), with random numbers from the browser's secure generator.
- Each card has a checksum, so a typo is caught straight away, and a fingerprint of the secret, so cards from different sets are not mixed.
- **Print** the cards with a QR code each, or copy the codes. **Join** by typing or by scanning the QR codes (where the browser can scan).
- By default the cards are padded so their length does not give away a short secret.

Everything runs on the device. For anything important, use airplane mode while typing. QR codes are drawn with qrcode-generator (MIT licence, in `../lib/qr/`).

Limits: the scanner needs a browser with barcode detection (Chrome on Android does; Safari does not, so type the code there).
