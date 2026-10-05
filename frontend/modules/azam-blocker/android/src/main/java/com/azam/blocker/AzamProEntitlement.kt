package com.azam.blocker

import android.content.Context
import android.os.SystemClock
import android.util.Base64
import org.json.JSONObject
import java.security.KeyFactory
import java.security.Signature
import java.security.spec.X509EncodedKeySpec

/** Offline access must be signed by Azam, bound to the user and not expired. */
object AzamProEntitlement {
  private const val PREFS = "azam_pro_clock"
  private const val TOLERANCE = 120000L

  fun validate(context: Context, proof: String, userId: String, now: Long = System.currentTimeMillis()): Map<String, Any> {
    val expiry = expiresAt(context, proof, userId, now)
    return mapOf("active" to (expiry > now), "expiresAt" to expiry)
  }

  @Synchronized
  fun expiresAt(context: Context, proof: String, userId: String, now: Long = System.currentTimeMillis()): Long {
    if (proof.length > 8192 || userId.isBlank()) return 0L
    return runCatching {
      val parts = proof.split('.')
      require(parts.size == 3)
      val flags = Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING
      val header = JSONObject(String(Base64.decode(parts[0], flags), Charsets.UTF_8))
      val claims = JSONObject(String(Base64.decode(parts[1], flags), Charsets.UTF_8))
      require(header.optString("alg") == "RS256")
      require(claims.optString("sub") == userId && claims.optString("aud") == context.packageName && claims.optString("iss") == "azam-pro")
      val resourceId = context.resources.getIdentifier("azam_pro_public_key", "string", context.packageName)
      require(resourceId != 0)
      val pem = context.getString(resourceId).replace("-----BEGIN PUBLIC KEY-----", "").replace("-----END PUBLIC KEY-----", "").replace(Regex("\\s"), "")
      val key = KeyFactory.getInstance("RSA").generatePublic(X509EncodedKeySpec(Base64.decode(pem, Base64.DEFAULT)))
      val verifier = Signature.getInstance("SHA256withRSA")
      verifier.initVerify(key)
      verifier.update("${parts[0]}.${parts[1]}".toByteArray(Charsets.UTF_8))
      require(verifier.verify(Base64.decode(parts[2], flags)))
      val expiry = claims.optLong("exp", 0L) * 1000L
      val issued = claims.optLong("iat", 0L) * 1000L
      require(expiry > now && issued > 0L && issued <= now + TOLERANCE)
      val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
      val elapsed = SystemClock.elapsedRealtime()
      val lastWall = prefs.getLong("wall", 0L)
      val lastElapsed = prefs.getLong("elapsed", 0L)
      if (!ProClockPolicy.permits(now, elapsed, lastWall, lastElapsed, issued,
          prefs.getLong("issued", 0L), prefs.getBoolean("invalid", false))) {
        prefs.edit().putBoolean("invalid", true).apply()
        return 0L
      }
      prefs.edit().putLong("wall", now).putLong("elapsed", elapsed)
        .putLong("issued", maxOf(issued, prefs.getLong("issued", 0L))).putBoolean("invalid", false).apply()
      expiry
    }.getOrDefault(0L)
  }
}
