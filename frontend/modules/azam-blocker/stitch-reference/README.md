# Stitch reference: Android blocker overlay

Source project: `Sholatku Prayer Tracker` (`15560039222905065481`)

The files in this directory are local design references downloaded from Stitch. They are not loaded at runtime by the Android overlay.

- `android_blocker_overlay.png` / `.html`: overlay composition and copy reference.
- `icon_zuhur.html`, `icon_asar.html`, `icon_subuh.html`, `icon_isya.html`: source SVG references for prayer icons.

The runtime Android resources are kept under `android/src/main/res` so the overlay works offline and does not depend on Stitch URLs.

The native implementation follows the Stitch hierarchy and colors. Its primary action opens Azam after a five-second hold; Azam records the confirmed check-in silently, syncs it when possible, and returns to the target without displaying a second blocker screen. The reference's emergency bypass link is intentionally not included in native mode because it would weaken the blocker requirement.
