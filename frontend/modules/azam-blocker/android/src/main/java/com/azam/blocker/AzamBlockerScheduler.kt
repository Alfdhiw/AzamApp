package com.azam.blocker

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import android.util.Log

/** Wakes the blocker at the reminder boundary, independently of React Native and adhan sound. */
object AzamBlockerScheduler {
  const val ACTION_RECONCILE = "com.azam.blocker.RECONCILE_BLOCKER"
  private const val REQUEST_CODE = 0x4B000001
  private const val TAG = "AzamBlockerScheduler"

  @Synchronized
  fun reconcile(context: Context) {
    val appContext = context.applicationContext
    cancel(appContext)
    val config = BlockerStore.parse(appContext)
    val trigger = BlockerScheduleResolver.nextBoundaryMillis(config, System.currentTimeMillis()) ?: return
    val manager = appContext.getSystemService(AlarmManager::class.java) ?: return
    val pending = pendingIntent(appContext, PendingIntent.FLAG_UPDATE_CURRENT) ?: return
    val exact = Build.VERSION.SDK_INT < Build.VERSION_CODES.S || manager.canScheduleExactAlarms()
    try {
      if (exact) {
        manager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, trigger, pending)
      } else {
        manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, trigger, pending)
      }
      Log.i(TAG, "Reminder scheduled at $trigger; exact=$exact")
    } catch (_: SecurityException) {
      // Permission can be revoked between canScheduleExactAlarms() and scheduling.
      manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, trigger, pending)
      Log.w(TAG, "Exact permission changed; using inexact reminder")
    }
  }

  @Synchronized
  fun cancel(context: Context) {
    val pending = pendingIntent(context.applicationContext, PendingIntent.FLAG_NO_CREATE) ?: return
    context.getSystemService(AlarmManager::class.java)?.cancel(pending)
    pending.cancel()
  }

  private fun pendingIntent(context: Context, flags: Int): PendingIntent? = PendingIntent.getBroadcast(
    context,
    REQUEST_CODE,
    Intent(context, AzamBlockerReceiver::class.java).setAction(ACTION_RECONCILE),
    flags or PendingIntent.FLAG_IMMUTABLE,
  )
}
