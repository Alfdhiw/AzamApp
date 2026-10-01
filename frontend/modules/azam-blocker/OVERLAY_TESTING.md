# Android blocker overlay regression checks

Requires a rebuilt APK with the accessibility blocker enabled, not Expo Go or
the sideload variant that excludes the service. Use a physical Android device.

## Flicker regression

1. Enable accessibility and select an installed target app and an active prayer.
2. Open the target. Expect one opaque full-screen overlay, not repeated flashes.
3. Leave it visible for 30 seconds. Touch the empty area around the card: the
   underlying application must not receive touches or appear through it.
4. Hold confirmation for 2 seconds, then release. Progress must reset.
5. Hold for all 5 seconds. Progress must not restart due to accessibility events.
   Azam should record that prayer locally and reopen the target without showing
   a second in-app PrayerLock screen.
6. Confirm the check-in appears in Progress and syncs when online. Repeat offline
   and confirm the local check-in still opens the target.
7. Open Azam from its launcher without completing the hold, then return to the
   target. It must still be blocked until the hold is completed.

## Navigation and lifecycle

- Home, Recents, Settings, and the dialer must remain accessible. Returning to an
  uncompleted blocked app must restore the overlay.
- Open Azam through its launcher icon while the overlay is present. The real
  Azam Activity must dismiss it; events from the overlay's own Views must not.
- Switch between two blocked apps. The card must show the correct target.
- Disable blocker or log out while an overlay is present: it must disappear
  without a wrong-thread WindowManager exception.
- Disable/re-enable accessibility during a hold. Old progress callbacks must
  not fire or open Azam after the original overlay is gone.
- Verify portrait/landscape and small screens, with notification shade and
  gesture/button navigation; system controls must not become trapped.

The service intentionally retains `canRetrieveWindowContent=false`. It filters
window-state events without reading target-app content. Its own overlay remains
touchable but does not take key focus; window-list changes are not app-navigation
signals. Test on the device/OEM that originally reproduced the flicker.
