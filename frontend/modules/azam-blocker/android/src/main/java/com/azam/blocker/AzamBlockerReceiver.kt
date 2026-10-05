package com.azam.blocker

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log

class AzamBlockerReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent?) {
    if (intent?.action != AzamBlockerScheduler.ACTION_RECONCILE) return
    // Re-read persisted settings/check-ins, rather than trust stale alarm extras.
    Log.i("AzamBlockerScheduler", "Reminder received; serviceConnected=${AzamAccessibilityService.instance != null}")
    AzamAccessibilityService.instance?.onBlockerConfigChanged()
    AzamBlockerScheduler.reconcile(context)
  }
}
