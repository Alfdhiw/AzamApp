package com.azam.blocker

import android.content.Context
import android.net.Uri
import androidx.work.Constraints
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Locale
import java.util.TimeZone
import java.util.concurrent.TimeUnit

class AzamScheduleWorker(context: Context, params: WorkerParameters) : Worker(context, params) {
  override fun doWork(): Result {
    val config = BlockerStore.parse(applicationContext)
    AzamBlockerScheduler.reconcile(applicationContext)
    AzamAdhanScheduler.reconcile(applicationContext)
    val base = config.backendUrl
    val latitude = config.latitude
    val longitude = config.longitude
    if (base.isBlank() || latitude == null || longitude == null) return Result.success()
    val zone = timeZone(config.timezone)
    val dateFormat = SimpleDateFormat("yyyy-MM-dd", Locale.US).apply { timeZone = zone }
    val origin = Calendar.getInstance(zone)
    val dates = (0 until BlockerStore.SCHEDULE_WINDOW_DAYS).map { offset ->
      val date = (origin.clone() as Calendar).apply { add(Calendar.DAY_OF_YEAR, offset) }
      dateFormat.format(date.time).toString()
    }
    val entries = mutableListOf<BlockerScheduleEntry>()
    for (date in dates) {
      val response = fetch(base, latitude, longitude, date) ?: continue
      val data = response.optJSONObject("data") ?: response
      val prayers = data.optJSONArray("prayers") ?: continue
      for (index in 0 until prayers.length()) {
        val prayer = prayers.optJSONObject(index) ?: continue
        val name = prayer.optString("name").trim()
        val time = prayer.optString("time").trim().take(5)
        if (name.isNotEmpty() && time.matches(Regex("\\d{2}:\\d{2}"))) {
          entries.add(BlockerScheduleEntry("$date:$name", date, name, time))
        }
      }
    }
    if (entries.isNotEmpty()) {
      val firstDate = dates.first()
      val lastDate = dates.last()
      val fetchedDates = entries.map { it.date }.toSet()
      val retained = BlockerStore.parse(applicationContext).schedule.filter {
        it.date in firstDate..lastDate && !fetchedDates.contains(it.date)
      }
      BlockerStore.updateSchedule(applicationContext, retained + entries)
    }
    AzamAdhanScheduler.reconcile(applicationContext)
    AzamBlockerScheduler.reconcile(applicationContext)
    AzamAccessibilityService.instance?.onBlockerConfigChanged()
    return Result.success()
  }

  private fun timeZone(value: String): TimeZone {
    val zone = value.trim()
    return if (zone in TimeZone.getAvailableIDs()) TimeZone.getTimeZone(zone) else TimeZone.getTimeZone("Asia/Jakarta")
  }

  private fun fetch(base: String, latitude: Double, longitude: Double, date: String): JSONObject? {
    val uri = Uri.parse("$base/api/prayers").buildUpon()
      .appendQueryParameter("latitude", latitude.toString())
      .appendQueryParameter("longitude", longitude.toString())
      .appendQueryParameter("day", date)
      .build()
    return try {
      val connection = URL(uri.toString()).openConnection() as HttpURLConnection
      connection.connectTimeout = 10_000
      connection.readTimeout = 10_000
      connection.requestMethod = "GET"
      connection.setRequestProperty("Accept", "application/json")
      connection.inputStream.bufferedReader().use { reader ->
        if (connection.responseCode in 200..299) JSONObject(reader.readText()) else null
      }.also { connection.disconnect() }
    } catch (_: Exception) { null }
  }

  companion object {
    private const val WORK_NAME = "azam-prayer-schedule-refresh"

    fun schedule(context: Context) {
      val constraints = Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()
      val request = PeriodicWorkRequestBuilder<AzamScheduleWorker>(12, TimeUnit.HOURS)
        .setConstraints(constraints)
        .build()
      WorkManager.getInstance(context).enqueueUniquePeriodicWork(WORK_NAME, ExistingPeriodicWorkPolicy.UPDATE, request)
    }

    fun cancel(context: Context) {
      WorkManager.getInstance(context).cancelUniqueWork(WORK_NAME)
    }
  }
}
