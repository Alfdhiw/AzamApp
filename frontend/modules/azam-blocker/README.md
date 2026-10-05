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
