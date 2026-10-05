package com.azam.blocker

/** Pure clock guard: a replayed newer cache is not a fresh online validation. */
internal object ProClockPolicy {
  private const val TOLERANCE = 120000L
  fun permits(now: Long, elapsed: Long, lastWall: Long, lastElapsed: Long,
    issued: Long, lastIssued: Long, invalid: Boolean): Boolean {
    val anchoredNow = if (lastWall == 0L) now else if (elapsed >= lastElapsed) lastWall + elapsed - lastElapsed else lastWall
    val rollback = now < anchoredNow - TOLERANCE
    val freshProof = issued > lastIssued && issued >= anchoredNow - TOLERANCE
    return (!rollback && !invalid) || freshProof
  }
}
