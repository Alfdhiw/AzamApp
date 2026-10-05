package com.azam.blocker

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import org.json.JSONArray
import org.json.JSONObject
import java.text.ParsePosition
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Locale

/** Schedules selected dhikr alarms so Android can play a local recording or native TTS while Azam is closed. */
object AzamDzikirAlarmScheduler {
  private const val PREFS = "azam_dzikir_alarms"
  private const val CONFIG = "config"
  private const val ALARM_IDS = "alarm_ids"
  private const val SNOOZE_IDS = "snooze_ids"
  private const val REQUEST_CODE_OFFSET = 0x3D000000

  const val ACTION_PLAY = "com.azam.blocker.PLAY_DZIKIR_ALARM"
  const val EXTRA_ALARM_ID = "alarmId"
  const val EXTRA_LABEL = "label"
  const val EXTRA_PHRASE = "phrase"
  const val EXTRA_AUDIO_URI = "audioUri"
  const val EXTRA_SNOOZE = "snooze"
  const val EXTRA_SNOOZE_SECONDS = "snoozeSeconds"

  fun timingStatus(context: Context): Map<String, Any> {
    val supported = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S
    val alarmManager = context.applicationContext.getSystemService(AlarmManager::class.java)
    val exactGranted = !supported || (alarmManager?.canScheduleExactAlarms() == true)
    return mapOf("supported" to supported, "exactGranted" to exactGranted, "usingExact" to exactGranted)
  }

  fun openExactAlarmSettings(context: Context) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return
    context.applicationContext.startActivity(Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM).apply {
      data = Uri.parse("package:${context.packageName}")
      addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    })
  }

  fun configure(context: Context, payload: String) {
    val appContext = context.applicationContext
    cancelScheduled(appContext)
    val safePayload = runCatching { JSONObject(payload) }.getOrNull() ?: JSONObject().apply { put("enabled", false) }
    val previous = readConfig(appContext)
    if (previous.optString("userId") != safePayload.optString("userId") ||
      previous.optJSONArray("alarms")?.toString() != safePayload.optJSONArray("alarms")?.toString()) {
      AzamDzikirAlarmService.stop(appContext)
    }
    preferences(appContext).edit().putString(CONFIG, safePayload.toString()).apply()
    reconcile(appContext)
  }

  /** Native entitlement gate used immediately before every background playback. */
  fun isEntitlementActive(context: Context, now: Long = System.currentTimeMillis()): Boolean {
    val config = readConfig(context.applicationContext)
    val expiresAt = AzamProEntitlement.expiresAt(context, config.optString("proProof"), config.optString("userId"), now)
    return config.optBoolean("enabled", false) && expiresAt > now
  }

  private fun disableExpiredConfig(context: Context) {
    val appContext = context.applicationContext
    cancelScheduled(appContext)
    AzamDzikirAlarmService.stop(appContext)
    val config = readConfig(appContext)
    config.put("enabled", false)
    preferences(appContext).edit().putString(CONFIG, config.toString()).apply()
  }

  fun reconcile(context: Context) {
    val appContext = context.applicationContext
    cancelScheduled(appContext)
    val config = readConfig(appContext)
    val now = System.currentTimeMillis()
    val expiresAt = AzamProEntitlement.expiresAt(context, config.optString("proProof"), config.optString("userId"), now)
    if (!config.optBoolean("enabled", false) || expiresAt <= now) {
      disableExpiredConfig(appContext)
      return
    }
    val alarmManager = appContext.getSystemService(AlarmManager::class.java) ?: return
    val scheduled = mutableSetOf<String>()
    val alarms = config.optJSONArray("alarms") ?: JSONArray()
    for (index in 0 until alarms.length()) {
      val alarm = alarms.optJSONObject(index) ?: continue
      if (!alarm.optBoolean("enabled", true)) continue
      val id = alarm.optString("id", "").trim()
      if (id.isEmpty()) continue
      val trigger = nextTriggerMillis(alarm, now) ?: continue
      if (trigger <= now || trigger >= expiresAt) continue
      schedule(alarmManager, trigger, pendingIntent(appContext, alarm, false))
      scheduled.add(id)
    }
    preferences(appContext).edit().putStringSet(ALARM_IDS, scheduled).apply()
  }

  fun scheduleSnooze(context: Context, alarmId: String, label: String, phrase: String, audioUri: String, seconds: Long) {
    val appContext = context.applicationContext
    if (!isEntitlementActive(appContext)) {
      disableExpiredConfig(appContext)
      return
    }
    val alarmManager = appContext.getSystemService(AlarmManager::class.java) ?: return
    val safeSeconds = seconds.coerceIn(1L, 24L * 60L * 60L)
    val config = readConfig(appContext)
    val expiry = AzamProEntitlement.expiresAt(appContext, config.optString("proProof"), config.optString("userId"))
    if (System.currentTimeMillis() + safeSeconds * 1000L >= expiry) return
    val snoozeId = "$alarmId:snooze:${System.currentTimeMillis()}"
    val intent = Intent(appContext, AzamDzikirAlarmReceiver::class.java).apply {
      action = ACTION_PLAY
      putExtra(EXTRA_ALARM_ID, snoozeId)
      putExtra(EXTRA_LABEL, label)
      putExtra(EXTRA_PHRASE, phrase)
      putExtra(EXTRA_AUDIO_URI, audioUri)
      putExtra(EXTRA_SNOOZE, true)
    }
    schedule(alarmManager, System.currentTimeMillis() + safeSeconds * 1000L, pendingIntent(appContext, snoozeId, intent))
    val current = preferences(appContext).getStringSet(SNOOZE_IDS, emptySet()).orEmpty().toMutableSet()
    current.add(snoozeId)
    preferences(appContext).edit().putStringSet(SNOOZE_IDS, current).apply()
  }

  fun clear(context: Context) {
    val appContext = context.applicationContext
    cancelScheduled(appContext)
    preferences(appContext).edit().clear().apply()
    AzamDzikirAlarmService.stop(appContext)
  }

  fun onFired(context: Context, alarmId: String): Boolean {
    val appContext = context.applicationContext
    val alarm = findAlarm(appContext, alarmId) ?: return false
    val now = System.currentTimeMillis()
    if (!isEntitlementActive(appContext, now) || !alarm.optBoolean("enabled", true)) {
      disableExpiredConfig(appContext)
      return false
    }
    if (alarm.optString("repeat", "once") == "once") return true
    val alarmManager = appContext.getSystemService(AlarmManager::class.java) ?: return true
    val next = nextTriggerMillis(alarm, now) ?: return true
    val config = readConfig(appContext)
    val expiry = AzamProEntitlement.expiresAt(appContext, config.optString("proProof"), config.optString("userId"), now)
    if (next >= expiry) return true
    schedule(alarmManager, next, pendingIntent(appContext, alarm, false))
    return true
  }

  fun findAlarm(context: Context, alarmId: String): JSONObject? {
    val alarms = readConfig(context).optJSONArray("alarms") ?: return null
    for (index in 0 until alarms.length()) {
      val alarm = alarms.optJSONObject(index) ?: continue
      if (alarm.optString("id", "") == alarmId) return alarm
    }
    return null
  }

  private fun readConfig(context: Context): JSONObject {
    val raw = preferences(context).getString(CONFIG, null) ?: return JSONObject()
    return runCatching { JSONObject(raw) }.getOrElse { JSONObject() }
  }

  private fun preferences(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  private fun cancelScheduled(context: Context) {
    val alarmManager = context.getSystemService(AlarmManager::class.java) ?: return
    val prefs = preferences(context)
    prefs.getStringSet(ALARM_IDS, emptySet()).orEmpty().forEach { id ->
      alarmManager.cancel(pendingIntent(context, id, null))
    }
    prefs.getStringSet(SNOOZE_IDS, emptySet()).orEmpty().forEach { id ->
      alarmManager.cancel(pendingIntent(context, id, null))
    }
    prefs.edit().remove(ALARM_IDS).remove(SNOOZE_IDS).apply()
  }

  private fun schedule(alarmManager: AlarmManager, triggerAtMillis: Long, intent: PendingIntent) {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && alarmManager.canScheduleExactAlarms()) {
      alarmManager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMillis, intent)
    } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
      alarmManager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMillis, intent)
    } else {
      @Suppress("DEPRECATION")
      alarmManager.setExact(AlarmManager.RTC_WAKEUP, triggerAtMillis, intent)
    }
  }

  private fun pendingIntent(context: Context, alarm: JSONObject, snooze: Boolean): PendingIntent {
    val intent = Intent(context, AzamDzikirAlarmReceiver::class.java).apply {
      action = ACTION_PLAY
      putExtra(EXTRA_ALARM_ID, alarm.optString("id", ""))
      putExtra(EXTRA_LABEL, alarm.optString("label", "Alarm dzikir"))
      putExtra(EXTRA_PHRASE, alarm.optString("phrase", "Alhamdulillah"))
      putExtra(EXTRA_AUDIO_URI, alarm.optString("audioUri", ""))
      putExtra(EXTRA_SNOOZE, snooze)
      val snoozeMinutes = alarm.optLong("snoozeMinutes", alarm.optLong("snooze_minutes", 5L))
      putExtra(EXTRA_SNOOZE_SECONDS, snoozeMinutes.coerceIn(1L, 24L * 60L) * 60L)
    }
    return pendingIntent(context, alarm.optString("id", ""), intent)
  }

  private fun pendingIntent(context: Context, id: String, intent: Intent?): PendingIntent {
    val value = intent ?: Intent(context, AzamDzikirAlarmReceiver::class.java).apply {
      action = ACTION_PLAY
      putExtra(EXTRA_ALARM_ID, id)
    }
    return PendingIntent.getBroadcast(
      context,
      REQUEST_CODE_OFFSET + (id.hashCode() and 0x00FFFFFF),
      value,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
  }

  private fun nextTriggerMillis(alarm: JSONObject, now: Long): Long? {
    val time = alarm.optString("time", "")
    val parts = time.split(":")
    val hour = parts.getOrNull(0)?.toIntOrNull() ?: return null
    val minute = parts.getOrNull(1)?.toIntOrNull() ?: return null
    if (hour !in 0..23 || minute !in 0..59) return null
    val repeat = alarm.optString("repeat", "once")
    return when (repeat) {
      "daily" -> nextDaily(hour, minute, now)
      "weekly" -> nextWeekly(hour, minute, alarm.optJSONArray("weekdays"), now)
      else -> nextOnce(alarm.optString("date", ""), hour, minute, now)
    }
  }

  private fun nextDaily(hour: Int, minute: Int, now: Long): Long {
    val calendar = Calendar.getInstance().apply {
      timeInMillis = now
      set(Calendar.HOUR_OF_DAY, hour)
      set(Calendar.MINUTE, minute)
      set(Calendar.SECOND, 0)
      set(Calendar.MILLISECOND, 0)
      if (timeInMillis <= now) add(Calendar.DAY_OF_YEAR, 1)
    }
    return calendar.timeInMillis
  }

  private fun nextWeekly(hour: Int, minute: Int, weekdays: JSONArray?, now: Long): Long? {
    val selected = buildSet {
      if (weekdays == null) return@buildSet
      for (index in 0 until weekdays.length()) {
        val day = weekdays.optInt(index, -1)
        if (day in 0..6) add(day)
      }
    }
    if (selected.isEmpty()) return null
    for (offset in 0..7) {
      val calendar = Calendar.getInstance().apply {
        timeInMillis = now
        add(Calendar.DAY_OF_YEAR, offset)
        set(Calendar.HOUR_OF_DAY, hour)
        set(Calendar.MINUTE, minute)
        set(Calendar.SECOND, 0)
        set(Calendar.MILLISECOND, 0)
      }
      val sundayBasedDay = calendar.get(Calendar.DAY_OF_WEEK) - 1
      if (sundayBasedDay in selected && calendar.timeInMillis > now) return calendar.timeInMillis
    }
    return null
  }

  private fun nextOnce(date: String, hour: Int, minute: Int, now: Long): Long? {
    if (date.isBlank()) return null
    val format = SimpleDateFormat("yyyy-MM-dd HH:mm", Locale.US).apply { isLenient = false }
    val value = "$date %02d:%02d".format(Locale.US, hour, minute)
    val position = ParsePosition(0)
    val parsed = format.parse(value, position) ?: return null
    if (position.index != value.length || parsed.time <= now) return null
    return parsed.time
  }
}
