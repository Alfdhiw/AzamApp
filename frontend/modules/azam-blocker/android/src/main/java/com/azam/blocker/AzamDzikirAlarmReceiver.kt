package com.azam.blocker

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

class AzamDzikirAlarmReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent?) {
    if (intent?.action == AzamDzikirAlarmService.ACTION_STOP_NOTIFICATION) {
      AzamDzikirAlarmService.stop(context.applicationContext)
      return
    }
    if (intent?.action == AzamDzikirAlarmService.ACTION_SNOOZE_NOTIFICATION) {
      val appContext = context.applicationContext
      if (!AzamDzikirAlarmScheduler.isEntitlementActive(appContext)) {
        AzamDzikirAlarmScheduler.clear(appContext)
        return
      }
      val alarmId = intent.getStringExtra(AzamDzikirAlarmScheduler.EXTRA_ALARM_ID) ?: return
      val label = intent.getStringExtra(AzamDzikirAlarmScheduler.EXTRA_LABEL) ?: "Alarm dzikir"
      val phrase = intent.getStringExtra(AzamDzikirAlarmScheduler.EXTRA_PHRASE) ?: return
      val audioUri = intent.getStringExtra(AzamDzikirAlarmScheduler.EXTRA_AUDIO_URI).orEmpty()
      val seconds = intent.getLongExtra(AzamDzikirAlarmScheduler.EXTRA_SNOOZE_SECONDS, 300L)
      AzamDzikirAlarmScheduler.scheduleSnooze(appContext, alarmId, label, phrase, audioUri, seconds)
      AzamDzikirAlarmService.stop(appContext)
      return
    }
    if (intent?.action != AzamDzikirAlarmScheduler.ACTION_PLAY) return
    val appContext = context.applicationContext
    if (!AzamDzikirAlarmScheduler.isEntitlementActive(appContext)) {
      AzamDzikirAlarmScheduler.clear(appContext)
      return
    }
    val alarmId = intent.getStringExtra(AzamDzikirAlarmScheduler.EXTRA_ALARM_ID) ?: return
    val snooze = intent.getBooleanExtra(AzamDzikirAlarmScheduler.EXTRA_SNOOZE, false)
    val alarm = if (snooze) null else AzamDzikirAlarmScheduler.findAlarm(appContext, alarmId)
    val phrase = alarm?.optString("phrase", "Alhamdulillah")
      ?: intent.getStringExtra(AzamDzikirAlarmScheduler.EXTRA_PHRASE)
      ?: return
    val label = alarm?.optString("label", "Alarm dzikir")
      ?: intent.getStringExtra(AzamDzikirAlarmScheduler.EXTRA_LABEL)
      ?: "Alarm dzikir"
    val audioUri = alarm?.optString("audioUri", "")
      ?: intent.getStringExtra(AzamDzikirAlarmScheduler.EXTRA_AUDIO_URI).orEmpty()
    if (!snooze && !AzamDzikirAlarmScheduler.onFired(appContext, alarmId)) return
    val serviceIntent = Intent(appContext, AzamDzikirAlarmService::class.java).apply {
      action = AzamDzikirAlarmService.ACTION_PLAY
      putExtra(AzamDzikirAlarmScheduler.EXTRA_ALARM_ID, alarmId)
      putExtra(AzamDzikirAlarmScheduler.EXTRA_LABEL, label)
      putExtra(AzamDzikirAlarmScheduler.EXTRA_PHRASE, phrase)
      putExtra(AzamDzikirAlarmScheduler.EXTRA_AUDIO_URI, audioUri)
    }
    if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.O) {
      appContext.startForegroundService(serviceIntent)
    } else {
      @Suppress("DEPRECATION")
      appContext.startService(serviceIntent)
    }
  }
}
