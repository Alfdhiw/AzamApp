package com.azam.blocker

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ProClockPolicyTest {
  private val day = 86400000L
  @Test fun normalClockKeepsVerifiedProof() {
    assertTrue(ProClockPolicy.permits(5 * day, 2000, 5 * day - 1000, 1000, 4 * day, 4 * day, false))
  }
  @Test fun rollbackRejectsSameProof() {
    assertFalse(ProClockPolicy.permits(3 * day, 2000, 5 * day, 1000, 2 * day, 2 * day, false))
  }
  @Test fun newerButOldCachedProofCannotClearRollback() {
    assertFalse(ProClockPolicy.permits(3 * day, 2000, 5 * day, 1000, 3 * day, 2 * day, true))
  }
  @Test fun invalidClockNeedsFreshServerProof() {
    assertFalse(ProClockPolicy.permits(5 * day, 2000, 5 * day, 1000, 4 * day, 4 * day, true))
    assertTrue(ProClockPolicy.permits(5 * day, 2000, 5 * day, 1000, 5 * day, 4 * day, true))
  }
  @Test fun rebootStillChecksLastWall() {
    assertFalse(ProClockPolicy.permits(3 * day, 100, 5 * day, 100000, 2 * day, 2 * day, false))
    assertTrue(ProClockPolicy.permits(5 * day, 100, 5 * day, 100000, 2 * day, 2 * day, false))
  }
  @Test fun firstInstallDoesNotConfuseDeviceUptimeWithWallClock() {
    assertTrue(ProClockPolicy.permits(day, 999999999L, 0, 0, day, 0, false))
  }
}
