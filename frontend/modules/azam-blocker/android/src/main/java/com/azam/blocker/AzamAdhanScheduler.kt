package com.azam.blocker

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Locale
import java.util.TimeZone

/** Owns the exact prayer-time alarms used by the native adhan player. */
object AzamAdhanScheduler {
  private const val PREFS = "azam_adhan_scheduler"
  private const val ALARM_IDS = "alarm_entry_ids"
  private const val REQUEST_CODE_OFFSET = 0x5A000000

  const val ACTION_PLAY_ADHAN = "com.azam.blocker.PLAY_ADHAN"
  const val EXTRA_ENTRY_ID = "entryId"
  const val EXTRA_PRAYER = "prayer"
  const val EXTRA_DATE = "date"
  const val EXTRA_TIME = "time"

  fun reconcile(context: Context) {
    val appContext = context.applicationContext
    cancelAlarms(appContext)
    val config = BlockerStore.parse(appContext)
    if (!config.enabled || !config.adhanSound) {
      AzamAdhanPlaybackService.stop(appContext)
      return
    }
    val activeEntryId = BlockerStore.activeAdhanEntryId(appContext)
    val activeEntry = if (activeEntryId.isBlank()) null else BlockerStore.findScheduleEntry(appContext, activeEntryId)
    if (activeEntryId.isNotBlank() && (activeEntry == null || !config.blockedPrayers.contains(activeEntry.prayer) || config.completedCheckins.contains(activeEntry.id))) {
      AzamAdhanPlaybackService.stop(appContext)
    }

    val alarmManager = appContext.getSystemService(AlarmManager::class.java) ?: return
    val now = System.currentTimeMillis()
    val allowedDates = dateWindow(config.timezone)
    val alarmIds = mutableSetOf<String>()
    config.schedule
      .asSequence()
      .filter { allowedDates.contains(it.date) }
      .filter { config.blockedPrayers.contains(it.prayer) }
      .filterNot { config.completedCheckins.contains(it.id) }
      .mapNotNull { entry -> BlockerStore.prayerMillis(appContext, entry)?.let { entry to it } }
      .filter { (_, prayerMillis) -> prayerMillis > now }
      .forEach { (entry, prayerMillis) ->
        val pendingIntent = pendingIntent(appContext, entry)
        schedule(alarmManager, prayerMillis, pendingIntent)
        alarmIds.add(entry.id)
      }
    appContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
      .edit()
      .putStringSet(ALARM_IDS, alarmIds)
      .apply()
  }

  fun cancel(context: Context) {
    val appContext = context.applicationContext
    cancelAlarms(appContext)
    AzamAdhanPlaybackService.stop(appContext)
  }

  private fun schedule(alarmManager: AlarmManager, triggerAtMillis: Long, pendingIntent: PendingIntent) {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && alarmManager.canScheduleExactAlarms()) {
      alarmManager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMillis, pendingIntent)
    } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
      alarmManager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMillis, pendingIntent)
    } else {
      @Suppress("DEPRECATION")
      alarmManager.setExact(AlarmManager.RTC_WAKEUP, triggerAtMillis, pendingIntent)
    }
  }

  private fun cancelAlarms(context: Context) {
    val alarmManager = context.getSystemService(AlarmManager::class.java) ?: return
    val preferences = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    val ids = preferences.getStringSet(ALARM_IDS, emptySet()).orEmpty()
    ids.forEach { entryId ->
      alarmManager.cancel(pendingIntent(context, BlockerScheduleEntry(entryId, "", "", "")))
    }
    preferences.edit().remove(ALARM_IDS).apply()
  }

  private fun pendingIntent(context: Context, entry: BlockerScheduleEntry): PendingIntent {
    val intent = Intent(context, AzamAdhanReceiver::class.java).apply {
      action = ACTION_PLAY_ADHAN
      putExtra(EXTRA_ENTRY_ID, entry.id)
      putExtra(EXTRA_PRAYER, entry.prayer)
      putExtra(EXTRA_DATE, entry.date)
      putExtra(EXTRA_TIME, entry.time)
    }
    return PendingIntent.getBroadcast(
      context,
      requestCode(entry.id),
      intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
  }

  private fun requestCode(entryId: String): Int =
    REQUEST_CODE_OFFSET + (entryId.hashCode() and 0x00FFFFFF)

  private fun dateWindow(value: String): Set<String> {
    val zoneName = value.trim()
    val zone = if (zoneName in TimeZone.getAvailableIDs()) TimeZone.getTimeZone(zoneName) else TimeZone.getTimeZone("Asia/Jakarta")
    val format = SimpleDateFormat("yyyy-MM-dd", Locale.US).apply { timeZone = zone }
    val origin = Calendar.getInstance(zone)
    return (0 until BlockerStore.SCHEDULE_WINDOW_DAYS).map { offset ->
      (origin.clone() as Calendar).apply { add(Calendar.DAY_OF_YEAR, offset) }.let { format.format(it.time) }
    }.toSet()
  }
}
