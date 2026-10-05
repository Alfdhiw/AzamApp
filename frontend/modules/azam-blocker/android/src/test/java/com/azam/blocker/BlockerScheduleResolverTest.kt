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

  @Test
  fun reminderStartsExactlyFiveMinutesBeforePrayerWithoutAnAppNavigationEvent() {
    val magrib = entry("Magrib", "17:50")
    val config = config(schedule = listOf(magrib))
    val boundary = instant("2026-10-01 17:45")
    assertEquals(boundary, BlockerScheduleResolver.nextBoundaryMillis(config, boundary - 1))
    assertNull(BlockerScheduleResolver.activeEntry(config, boundary - 1))
    assertEquals(magrib, BlockerScheduleResolver.activeEntry(config, boundary))
    assertNull(BlockerScheduleResolver.nextBoundaryMillis(config, boundary))
  }

  @Test
  fun nativeReminderDoesNotRequireAdhanSound() {
    val config = config(schedule = listOf(entry("Magrib", "17:50")))
    assertEquals(false, config.adhanSound)
    assertEquals(instant("2026-10-01 17:45"), BlockerScheduleResolver.nextBoundaryMillis(config, instant("2026-10-01 17:00")))
  }

  @Test
  fun disabledOrUnconfiguredBlockerHasNoReminder() {
    val config = config(schedule = listOf(entry("Magrib", "17:50")))
    val now = instant("2026-10-01 17:00")
    assertNull(BlockerScheduleResolver.nextBoundaryMillis(config.copy(enabled = false), now))
    assertNull(BlockerScheduleResolver.nextBoundaryMillis(config.copy(blockedPackages = emptySet()), now))
    assertNull(BlockerScheduleResolver.nextBoundaryMillis(config.copy(blockedPrayers = emptySet()), now))
  }

  @Test
  fun malformedAndUnselectedEntriesDoNotCreateReminders() {
    val config = config(schedule = listOf(entry("Magrib", "99:99"), entry("Zuhur", "17:30")))
    assertNull(BlockerScheduleResolver.nextBoundaryMillis(config, instant("2026-10-01 17:00")))
  }

  @Test
  fun completedFutureWindowStillSupersedesOlderUnfinishedPrayer() {
    val magrib = entry("Magrib", "17:50")
    val config = config(schedule = listOf(entry("Asar", "15:01"), magrib), completed = setOf(magrib.id))
    val now = instant("2026-10-01 17:00")
    assertEquals(instant("2026-10-01 17:45"), BlockerScheduleResolver.nextBoundaryMillis(config, now))
    assertNull(BlockerScheduleResolver.activeEntry(config, instant("2026-10-01 17:45")))
  }

  @Test
  fun offlineReminderCoversFourteenDaysAndRejectsLaterCachedDays() {
    val last = BlockerScheduleEntry("2026-10-14:Magrib", "2026-10-14", "Magrib", "17:50")
    val outside = last.copy(id = "2026-10-15:Magrib", date = "2026-10-15")
    val now = instant("2026-10-01 17:00")
    assertEquals(instant("2026-10-14 17:45"), BlockerScheduleResolver.nextBoundaryMillis(config(listOf(last, outside)), now))
    assertNull(BlockerScheduleResolver.nextBoundaryMillis(config(listOf(outside)), now))
  }

  @Test
  fun reminderUsesConfiguredTimezoneInsteadOfDeviceTimezone() {
    val config = config(schedule = listOf(entry("Magrib", "17:50"))).copy(timezone = "Asia/Makassar")
    assertEquals(instant("2026-10-01 16:45"), BlockerScheduleResolver.nextBoundaryMillis(config, instant("2026-10-01 16:00")))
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
