package com.azam.blocker

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

class AzamAdhanReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent?) {
    if (intent?.action != AzamAdhanScheduler.ACTION_PLAY_ADHAN) return
    val appContext = context.applicationContext
    val entryId = intent.getStringExtra(AzamAdhanScheduler.EXTRA_ENTRY_ID) ?: return
    val config = BlockerStore.parse(appContext)
    val entry = BlockerStore.findScheduleEntry(appContext, entryId) ?: return
    if (!config.enabled || !config.adhanSound || !config.blockedPrayers.contains(entry.prayer)) return
    if (!AzamAccessibilityService.isEnabled(appContext)) return
    if (config.completedCheckins.contains(entry.id) || BlockerStore.hasAdhanPlayed(appContext, entry.id)) return

    val serviceIntent = Intent(appContext, AzamAdhanPlaybackService::class.java).apply {
      action = AzamAdhanPlaybackService.ACTION_PLAY
      putExtra(AzamAdhanScheduler.EXTRA_ENTRY_ID, entry.id)
      putExtra(AzamAdhanScheduler.EXTRA_PRAYER, entry.prayer)
      putExtra(AzamAdhanScheduler.EXTRA_DATE, entry.date)
      putExtra(AzamAdhanScheduler.EXTRA_TIME, entry.time)
    }
    if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.O) {
      appContext.startForegroundService(serviceIntent)
    } else {
      @Suppress("DEPRECATION")
      appContext.startService(serviceIntent)
    }
  }
}
