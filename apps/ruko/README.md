# Ruko (Android)

"Ruko" means "wait". Share a WhatsApp forward or an SMS to Ruko, or copy it and open the app, and it points out the signs of a scam or a misleading forward, in Hindi or English.

- **Scam signs:** requests for an OTP or PIN, KYC and "account blocked" threats, electricity cut-off messages, prizes you never entered, fees to receive money, easy money for tasks, "digital arrest", screen-sharing apps, app downloads from links, codes to scan "to receive" money, rush and personal phone numbers.
- **Link signs:** short links, number-only addresses, look-alike letters, cheap endings such as .xyz, a bank's or shop's name on a site that is not theirs, and many hyphens. A company's own address is recognised.
- **Forward signs:** "forward to everyone", famous names given as a source with no link, miracle cures, alarm words, free money from the government, and lots of capitals.
- **What to do:** plain steps, including the 1930 cyber crime helpline and cybercrime.gov.in, and a polite message to send back to the person who forwarded it.

Also appears when you select text in any app ("Check with Ruko"). No internet permission: what you check never leaves the phone. It reads words against common patterns and cannot tell whether a story is true.

Built by GitHub Actions (`.github/workflows/ruko.yml`) and published as `ruko.apk` on the `ruko` release of this repository.

The same rules also run in the browser at https://jhaapad.github.io/lappad/ruko/ (folder [ruko/](../../ruko/)). When you change a rule in Checker.java, regenerate the rules in ruko/ruko.js so the two stay the same.
