# PrivacyGuard brand guide

Tagline: **Share the data. Not the identities.**

## Principles
- Flat colour only. No gradients, glows, bevels or drop shadows on the logo or icons.
- Every file in this folder is a transparent PNG or SVG. Never add a background, tile or frame.
- The mark is a two-tone shield with a keyhole and two redaction bars. The keyhole and bars are real cut-outs, so the page shows through.

## Files
| Folder | Use |
|---|---|
| `logo/privacyguard-logo.svg` | Horizontal lockup for light backgrounds |
| `logo/privacyguard-logo-dark.svg` | Horizontal lockup for dark backgrounds |
| `logo/privacyguard-logo-stacked*.svg` | Stacked lockups (light and dark) |
| `logo/privacyguard-mark*.svg` | Shield only: default, dark, simple (no bars, for small sizes), mono (single colour) |
| `logo/*.png` | PNG exports of the lockups and mark |
| `icons/favicon.svg` | Browser tab icon; switches colours with `prefers-color-scheme` |
| `icons/favicon.ico`, `favicon-16x16.png`, `-32x32.png`, `-48x48.png` | Legacy and small icons (no bars) |
| `icons/apple-touch-icon.png` | 180 px home-screen icon |
| `icons/icon-192.png`, `icon-512.png`, `icon-1024.png` | App and PWA icons |
| `icons/icon-maskable-192.png`, `icon-maskable-512.png` | PWA maskable icons (artwork kept inside the safe zone) |
| `social/og-image.png` | 1200 x 630 social preview, transparent surround with its own panel |
| `manifest.webmanifest` | Web app manifest that references `/icons/...` |
| `preview/brand-sheet.png` | Visual overview on transparent, light and dark backgrounds (preview only) |

Platform note: iOS fills transparent areas of the apple-touch icon with a system colour, and Android fills maskable icons with the manifest `background_color`. The artwork is centred with generous padding for this reason.

## Colours
| Name | Hex | Use |
|---|---|---|
| Ink | `#0A1A2F` | Text on light, dark surfaces, outlines |
| Primary | `#0B6F66` | Buttons, links, left facet of the mark (light theme) |
| Teal | `#0F9E8E` | Right facet (light), left facet (dark) |
| Mint | `#2DD4BF` | Right facet and accents on dark |
| Paper | `#F3F4EE` | Light page background |
| Success | `#17703D` | Low risk, confirmations |
| Warning | `#F2B33D` | Medium risk fill (text uses `#8A5A00`) |
| Danger | `#B42323` | Critical risk, errors |

The universal icon files use `#0B7A70` and `#1CC0AC` so they stay visible on both light and dark tab bars.

## Typography
Inter (wordmark and UI), JetBrains Mono (data, keys, hashes). The wordmark in the SVG files is outlined, so no font is required to display it.

## Clear space and size
- Keep clear space equal to the diameter of the keyhole circle on every side.
- Minimum sizes: mark 16 px (use the simple mark below 24 px), horizontal lockup 120 px wide.

## Don'ts
- No gradients, shadows, outlines, glows or blur.
- Do not recolour, rotate, stretch, crop or redraw the mark.
- Do not place the light lockup on dark backgrounds or the dark lockup on light ones.
- Do not put the mark inside a filled tile unless you add it in your own layout (the assets themselves stay transparent).
