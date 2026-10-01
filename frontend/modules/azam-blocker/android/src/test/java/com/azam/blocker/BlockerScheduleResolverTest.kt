package com.azam.blocker

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.text.SimpleDateFormat
import java.util.Locale
import java.util.TimeZone

class BlockerScheduleResolverTest {
  private val timezone = TimeZone.getTimeZone("Asia/Jakarta")

  @Test
  fun completedLatestPrayerDoesNotReactivateAnOlderMissedPrayer() {
    val asar = entry("Asar", "15:01")
    val magrib = entry("Magrib", "17:50")
    val config = config(
      schedule = listOf(asar, magrib),
      completed = setOf(magrib.id),
    )

    assertNull(BlockerScheduleResolver.activeEntry(config, instant("2026-10-01 18:00")))
  }

  @Test
  fun newestDuePrayerRemainsTheOnlyActiveBlocker() {
    val asar = entry("Asar", "15:01")
    val magrib = entry("Magrib", "17:50")
    val config = config(schedule = listOf(asar, magrib))

    assertEquals(magrib, BlockerScheduleResolver.activeEntry(config, instant("2026-10-01 18:00")))
  }

  @Test
  fun futurePrayerDoesNotReplaceAnEarlierUnfinishedWindowBeforeItsReminder() {
    val asar = entry("Asar", "15:01")
    val magrib = entry("Magrib", "17:50")
    val config = config(schedule = listOf(asar, magrib))

    assertEquals(asar, BlockerScheduleResolver.activeEntry(config, instant("2026-10-01 17:40")))
  }

  private fun config(
    schedule: List<BlockerScheduleEntry>,
    completed: Set<String> = emptySet(),
  ) = BlockerConfig(
    enabled = true,
    adhanSound = false,
    backendUrl = "",
    timezone = "Asia/Jakarta",
    latitude = null,
    longitude = null,
    blockedPackages = setOf("com.instagram.android"),
    blockedPrayers = setOf("Asar", "Magrib"),
    reminderMinutes = 5,
    schedule = schedule,
    completedCheckins = completed,
  )

  private fun entry(prayer: String, time: String) =
    BlockerScheduleEntry("2026-10-01:$prayer", "2026-10-01", prayer, time)

  private fun instant(value: String): Long = SimpleDateFormat("yyyy-MM-dd HH:mm", Locale.US).apply {
    timeZone = timezone
    isLenient = false
  }.parse(value)!!.time
}
