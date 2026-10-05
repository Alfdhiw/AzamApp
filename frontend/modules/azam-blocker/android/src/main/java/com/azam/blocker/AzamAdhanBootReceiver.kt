package com.azam.blocker

import android.content.BroadcastReceiver
import android.app.AlarmManager
import android.content.Context
import android.content.Intent

class AzamAdhanBootReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent?) {
    when (intent?.action) {
      Intent.ACTION_BOOT_COMPLETED,
      Intent.ACTION_MY_PACKAGE_REPLACED,
      Intent.ACTION_TIMEZONE_CHANGED,
      Intent.ACTION_TIME_CHANGED,
      AlarmManager.ACTION_SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED -> {
        AzamBlockerScheduler.reconcile(context)
        AzamAccessibilityService.instance?.onBlockerConfigChanged()
        AzamAdhanScheduler.reconcile(context)
        AzamDzikirAlarmScheduler.reconcile(context)
        AzamScheduleWorker.schedule(context)
      }
    }
  }
}
