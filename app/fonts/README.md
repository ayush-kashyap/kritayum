# Pagella Web Subset

`pagella-web-subset-regular.woff2` and `pagella-web-subset-bold.woff2` are a
modified version of TeX Gyre Pagella 2.501, a Palatino-style typeface.
Copyright 2006-2018 for TeX Gyre extensions by B. Jackowski, J.M. Nowacki,
et al. (on behalf of TeX Users Groups).

Changes from the original:

- Subset to Latin characters (Basic Latin, Latin-1 and common punctuation)
  with only the kern, liga and frac layout features kept
- Converted from OpenType (.otf) to WOFF2
- Vertical metrics rebalanced so text sits in the middle of its line. The
  ascent and descent (hhea and OS/2 typo values) were moved to centre on
  the capital height without changing their total, so line heights stay the
  same. Regular: 726/-281 became 850/-157. Bold: 720/-258 became 830/-148.
  The glyphs themselves are unchanged.
- Font and file names changed to "Pagella Web Subset", as the GUST Font
  License requests for modified versions

The original, unmodified fonts are available at
https://ctan.org/pkg/tex-gyre-pagella. They are distributed under the GUST
Font License (see `GUST-FONT-LICENSE.txt`), which is the LaTeX Project Public
License 1.3c or later.

Pagella has no ₹ (rupee) sign. The browser draws any character the subset
lacks with the next font in `--font-serif` in `app/globals.css`.
