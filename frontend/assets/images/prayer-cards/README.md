# Prayer button artwork

The five `*-card.png` files are full-card, transparent backgrounds derived from
the five standalone prayer-card PNGs supplied by the user. The older short-name
PNGs are illustration crops and are retained for compatibility.

Prepared with the built-in imagegen tool. The edit brief was the same for each
source: preserve its rounded silhouette, embossed rim, colors and arch-window
scene; remove the baked-in time, prayer label, completion badge and checkerboard;
restore the blank surface and use alpha transparency outside the card.

These are edited derivatives, not pixel-identical copies of the source files.
All five card canvases are optimized to 448 x 600 (originally 1084 x 1451).
Keep their framing consistent with
`PrayerCheckinCard.tsx`, which overlays the actual schedule time, localized name,
active indicator and animated completion badge. Never bake schedule times or
completion states into the background assets.

Home keeps all five buttons on one non-wrapping row. The measured row width is
divided into five equal slots with compact adaptive gaps, capped at 112 dp per
card on wide screens. Text and badges scale with each slot; do not reintroduce
fixed minimum font/badge sizes that overflow on smaller phones.

## PNG optimization

The card backgrounds are downsampled to 448 pixels wide, sufficient for the
112 dp maximum display width at 4x density. They retain full RGBA color and
transparency, with no palette reduction. The existing 276 x 300 illustration
crops are recompressed losslessly without resizing. Framing is preserved.

The ten PNGs total 1,615,700 bytes after optimization (previously 6,529,258),
a 75.3% reduction. PNG decoding is verified pixel-for-pixel against the resized
bitmap, or the original bitmap for crops that were not resized.

To inspect or repeat optimization from `frontend`:

```sh
node scripts/optimize-prayer-assets.cjs
node scripts/optimize-prayer-assets.cjs --write
```

The default is a dry run. `--write` backs up all affected originals in a new
`azam-prayer-png-backup-*` directory under the OS temporary directory before
replacing files. No file is replaced unless the resulting PNG is smaller.

Mapping: Subuh → `subuh-card.png`, Zuhur → `zuhur-card.png`,
Asar → `asar-card.png`, Magrib → `magrib-card.png`, Isya → `isya-card.png`.
