# Faces

Three hand faces, all self-hosted in `public/fonts/`, all SIL Open Font License 1.1.

| Family name in CSS | Font | Role | Source |
| --- | --- | --- | --- |
| `Chalk Drawn` | Caveat (variable 400-700) | drawn voice: headings, wordmark, display | https://fonts.google.com/specimen/Caveat |
| `Chalk Run` | Shantell Sans (variable 300-800) | running text: body, labels, inputs, buttons | https://fonts.google.com/specimen/Shantell+Sans |
| `Chalk Arabic` | Marhey (variable 300-700) | Arabic, and the fallback for any glyph the other two lack | https://fonts.google.com/specimen/Marhey |

Both stacks name the Arabic face after the Latin one, so Arabic text falls to Marhey per glyph.
Files are woff2 subsets with `unicode-range`, so a phone downloads only the subset it draws.
