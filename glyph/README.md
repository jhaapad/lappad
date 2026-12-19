# Glyph

Draw each letter on the screen and Glyph turns your handwriting into a real OpenType font (.otf) you can install and type with.

- **Draw** in a big square with guide lines for capitals, small letters and tails. Undo, clear, and arrow keys to move between letters.
- **Pens**: even line, marker, or a brush that thins when you move fast (or follows a stylus's pressure).
- **Try it** sets any text in your font straight away.
- **Settings**: font name, slant, letter and word spacing, borrowing missing small letters from capitals, a sample hand to start from, and saving or opening your drawings.

The strokes are turned into outlines in the browser with opentype.js (MIT licence, in `../lib/opentype/`). Nothing is uploaded.

Limits: no kerning or ligatures, and each stroke is built from round dots and straight pieces, so very fast scribbles can look slightly faceted when printed large.
