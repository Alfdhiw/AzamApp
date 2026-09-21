package com.azam.blocker

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

class AzamAdhanBootReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent?) {
    when (intent?.action) {
      Intent.ACTION_BOOT_COMPLETED,
      Intent.ACTION_MY_PACKAGE_REPLACED,
      Intent.ACTION_TIMEZONE_CHANGED,
      Intent.ACTION_TIME_CHANGED -> {
        AzamAdhanScheduler.reconcile(context)
        AzamDzikirAlarmScheduler.reconcile(context)
        AzamScheduleWorker.schedule(context)
      }
    }
  }
}
