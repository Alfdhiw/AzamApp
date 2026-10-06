# Android prayer blocker

The Accessibility Service enforces blocking from persisted native settings. It
does not need a React Native screen to be open, and reminder timing is independent
of the adhan audio toggle.

`AzamBlockerScheduler` schedules one `RTC_WAKEUP` alarm at the next selected
prayer's `time - reminderMinutes`. `AzamBlockerReceiver` reloads current settings
and check-ins, asks the connected service to re-evaluate the foreground app, and
schedules the next boundary. Only the rolling 14-day schedule is used. The service
also sets one handler callback for the same boundary so an already-open target
can be blocked even if an inexact Android alarm is delayed while the screen is on.

Configuration changes, native check-ins, schedule-worker refreshes, reboot, APK
updates, clock changes, and granting exact-alarm access restore the reminder.
Logout cancels it. Disabling the blocker removes the overlay and cancels the
reminder. Screen-off removes the overlay; unlock checks the last observed app
again. Azam, the launcher, and safe system applications stay exempt.

The service only observes window-state package events; it does not retrieve
window contents. After reconnection, it needs a foreground-window event before
it knows which app is open. Android must keep Accessibility enabled and bound.
Force-stop, revoked Accessibility, or Xiaomi background restrictions can prevent
operation. Exact alarms use `setExactAndAllowWhileIdle` on API 24–30 and on API 31+
when allowed; otherwise the scheduler uses `setAndAllowWhileIdle` and timing can
be delayed by Android.

## Installed app selection

The Blocker page uses one four-column application grid. Add is the eighth tile,
immediately after Game; saved custom apps follow it. The previous "Aplikasi di
ponselmu" heading and manual name/category form are removed. The skeleton uses
the same eight-tile layout and the grid measures its available width so gaps do
not push Add onto a third row on compact phones.

Add opens the installed-app picker immediately. It loads launcher-visible Android
apps through the existing launcher-kit module; no additional permission or
`QUERY_ALL_PACKAGES` change is introduced. Missing native support or an empty
list shows an explanation/retry instead of offering a manually typed package.
Web/iOS cannot query the Android app list and show an unavailable message.

Selecting a row stores its label and actual package through the existing offline
settings mutation. Known packages reuse the built-in tile, selected packages are
marked, and repeated taps cannot submit twice. New generic apps use `Lainnya`;
selection through Game uses `Game` without a category form. All apps remain
reachable via "Tampilkan aplikasi lainnya" (40 rows per batch), rather than the
previous fixed 80-app cutoff. Existing custom apps are not deleted. Legacy entries
without a package can be repaired by selecting the matching installed app.

Turning a custom app off also removes its explicit `blocked_packages` entry;
turning it back on restores that package. The backend settings contract, native
allowlist, Accessibility consent flow and ON readiness checks are unchanged.

Automated UI/selection tests (mocked Android bridge, no real permission changes):

```powershell
cd frontend
node --test scripts/test-installed-app-picker.test.mjs scripts/test-accessibility-guide.test.mjs
```

On an updated APK, verify Add/Game, loading/retry, selected built-in applications,
a saved additional app, selection offline, and deselection during a block window.
Confirm that custom app metadata survives restart and that deselection actually
unlocks the target. Also check compact screens, large fonts and apps not installed
on the device. Phone testing is separate from the mocked test suite.

## Verification

- Run `:azam-blocker:testDebugUnitTest` to check reminder boundaries, configured
  timezone, invalid entries, the 14-day window, and completed-window precedence.
- Build a new APK containing native changes. Installing a previously downloaded
  APK cannot test newly edited Kotlin code.
- Enable Accessibility, select Instagram/YouTube and a prayer with a five-minute
  reminder, then leave a target open before the reminder without reopening Azam.
  Verify that the overlay attaches when the reminder starts.
- Repeat after closing Azam's task, offline, after unlock, in Battery Saver/Doze,
  and after reboot. Do not use force-stop to simulate closing the task.
- Confirm that check-in unlocks the target and that turning off the blocker or
  logging out removes its alarm from `adb shell dumpsys alarm`.
- Read logcat tags `AzamBlockerScheduler` and `AzamBlocker`: reminder scheduled,
  reminder received, service connected, and overlay attached/attachment failure.
  The alarm action is `com.azam.blocker.RECONCILE_BLOCKER`.
