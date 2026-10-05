package com.azam.blocker

import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.AccessibilityServiceInfo
import android.content.ComponentName
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.app.KeyguardManager
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.PixelFormat
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock
import android.provider.Settings
import android.util.TypedValue
import android.util.Log
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.view.accessibility.AccessibilityEvent
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import androidx.core.content.res.ResourcesCompat
import java.util.Locale
import kotlin.math.ceil
import kotlin.math.min

class AzamAccessibilityService : AccessibilityService() {
  private var overlay: FrameLayout? = null
  private var overlayStatusText: TextView? = null
  private var overlayEntryId: String? = null
  private var previousPackage: String? = null
  private var activeTargetPackage: String? = null
  private val mainHandler = Handler(Looper.getMainLooper())
  private var cancelHold: (() -> Unit)? = null
  private var openingAzamUntil = 0L
  private var lastForegroundPackage: String? = null
  private var screenReceiverRegistered = false
  private val reminderTick = Runnable {
    AzamBlockerScheduler.reconcile(this)
    onBlockerConfigChanged()
  }
  private val screenReceiver = object : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
      if (intent?.action == Intent.ACTION_SCREEN_OFF) clearOverlay()
      else onBlockerConfigChanged()
    }
  }
  private val finishHandoff = Runnable {
    openingAzamUntil = 0L
    onBlockerConfigChanged()
  }

  override fun onServiceConnected() {
    instance = this
    serviceInfo = serviceInfo.apply {
      eventTypes = AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED
      feedbackType = AccessibilityServiceInfo.FEEDBACK_GENERIC
      notificationTimeout = 100
    }
    val filter = IntentFilter().apply {
      addAction(Intent.ACTION_SCREEN_ON)
      addAction(Intent.ACTION_SCREEN_OFF)
      addAction(Intent.ACTION_USER_PRESENT)
    }
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      registerReceiver(screenReceiver, filter, Context.RECEIVER_NOT_EXPORTED)
    } else {
      @Suppress("DEPRECATION")
      registerReceiver(screenReceiver, filter)
    }
    screenReceiverRegistered = true
    AzamBlockerScheduler.reconcile(this)
    onBlockerConfigChanged()
    Log.i("AzamBlocker", "Accessibility connected; persisted reminder restored")
  }

  /** Runs for an alarm, settings update, unlock, or cached schedule refresh. */
  fun onBlockerConfigChanged() {
    if (Looper.myLooper() != Looper.getMainLooper()) {
      mainHandler.post { onBlockerConfigChanged() }
      return
    }
    mainHandler.removeCallbacks(reminderTick)
    val config = BlockerStore.parse(this)
    val now = System.currentTimeMillis()
    BlockerScheduleResolver.nextBoundaryMillis(config, now)?.let { boundary ->
      // No polling loop: one main-thread callback at the next prayer boundary
      // also keeps a foreground target responsive if Android delays an alarm.
      mainHandler.postDelayed(reminderTick, (boundary - now).coerceAtLeast(1L))
    }
    if (!config.enabled) {
      clearOverlay()
      return
    }
    if (SystemClock.uptimeMillis() < openingAzamUntil) return
    lastForegroundPackage?.let { reconcileForeground(it) }
  }

  override fun onAccessibilityEvent(event: AccessibilityEvent?) {
    // Window-list changes include our own add/removeView operations, not app navigation.
    if (event?.eventType != AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) return
    val foregroundPackage = event?.packageName?.toString() ?: return
    // A View in the overlay also reports Azam's package. Only an actual Azam
    // Activity is a navigation event; never dismiss the overlay for its own UI.
    if (foregroundPackage == packageName() && !isAzamActivity(event.className?.toString())) return
    lastForegroundPackage = foregroundPackage
    if (foregroundPackage == packageName()) {
      openingAzamUntil = 0L
      mainHandler.removeCallbacks(finishHandoff)
    }
    if (SystemClock.uptimeMillis() < openingAzamUntil) return
    reconcileForeground(foregroundPackage)
  }

  private fun reconcileForeground(foregroundPackage: String) {
    val interactive = getSystemService(PowerManager::class.java)?.isInteractive == true
    val locked = getSystemService(KeyguardManager::class.java)?.isKeyguardLocked == true
    if (!interactive || locked) {
      clearOverlay()
      return
    }
    if (foregroundPackage == packageName() || safePackages().contains(foregroundPackage)) {
      clearOverlay()
      return
    }
    val config = BlockerStore.parse(this)
    if (!config.enabled || !config.blockedPackages.contains(foregroundPackage)) {
      clearOverlay()
      return
    }
    val entry = BlockerStore.activeEntry(this)
    if (entry == null) {
      clearOverlay()
      return
    }
    if (overlay != null && (overlayEntryId != entry.id || activeTargetPackage != foregroundPackage)) {
      clearOverlay()
    }
    previousPackage = foregroundPackage
    activeTargetPackage = foregroundPackage
    if (overlay == null) showOverlay(entry, foregroundPackage)
  }

  override fun onInterrupt() {
    lastForegroundPackage = null
    clearOverlay()
  }

  override fun onDestroy() {
    if (screenReceiverRegistered) {
      unregisterReceiver(screenReceiver)
      screenReceiverRegistered = false
    }
    mainHandler.removeCallbacksAndMessages(null)
    clearOverlay()
    if (instance === this) instance = null
    super.onDestroy()
  }

  fun onNativeCheckin(checkinId: String, completed: Boolean, returnToTarget: Boolean) {
    if (Looper.myLooper() != Looper.getMainLooper()) {
      mainHandler.post { onNativeCheckin(checkinId, completed, returnToTarget) }
      return
    }
    if (!completed) {
      onBlockerConfigChanged()
      return
    }
    clearOverlay()
    val target = if (returnToTarget) previousPackage else null
    previousPackage = null
    activeTargetPackage = null
    if (target != null && target != packageName()) {
      runCatching {
        packageManager.getLaunchIntentForPackage(target)?.let {
          startActivity(it.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        }
      }
    }
  }

  fun clearOverlay() {
    if (Looper.myLooper() != Looper.getMainLooper()) {
      mainHandler.post { clearOverlay() }
      return
    }
    cancelHold?.invoke()
    cancelHold = null
    overlay?.let { view ->
      runCatching { (getSystemService(WINDOW_SERVICE) as WindowManager).removeView(view) }
    }
    overlay = null
    overlayStatusText = null
    overlayEntryId = null
    activeTargetPackage = null
  }

  private fun isAzamActivity(className: String?): Boolean {
    if (className == null) return false
    return runCatching {
      packageManager.getActivityInfo(ComponentName(packageName(), className), 0)
      true
    }.getOrDefault(false)
  }

  fun onNativeAdhanStarted(entryId: String) {
    if (overlayEntryId == entryId) overlayStatusText?.text = "Azan berkumandang"
  }

  fun onNativeAdhanFinished(entryId: String) {
    if (overlayEntryId == entryId) overlayStatusText?.text = "Azan selesai · silakan check-in"
  }

  private fun showOverlay(entry: BlockerScheduleEntry, targetPackage: String) {
    val manager = getSystemService(WINDOW_SERVICE) as WindowManager
    val root = FrameLayout(this).apply {
      setBackgroundColor(Color.parseColor("#091F32"))
      // Consume touches outside the card too; the target app must not receive them.
      isClickable = true
      setPadding(dp(20), 0, dp(20), 0)
    }
    val card = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      gravity = Gravity.CENTER_HORIZONTAL
      setPadding(dp(24), dp(28), dp(24), dp(24))
      background = cardBackground()
    }
    val eyebrow = textView("WAKTU UNTUK BERJEDA", 11f, COLOR_GOLD, R.font.plus_jakarta_sans_semibold)
    val title = textView("Saatnya ${entry.prayer}", 28f, Color.WHITE, R.font.plus_jakarta_sans_extrabold)
    val time = textView(entry.time.replace(':', '.'), 32f, COLOR_GOLD, R.font.plus_jakarta_sans_extrabold)
    val description = textView(
      "${applicationLabel(targetPackage)} dijeda sampai kamu selesai dan mencatat salat.",
      14f,
      COLOR_TEXT_SOFT,
      R.font.plus_jakarta_sans_regular,
    ).apply { gravity = Gravity.CENTER }
    val adhanStatus = when {
      BlockerStore.activeAdhanEntryId(this) == entry.id -> "Azan berkumandang"
      BlockerStore.lastAdhanEntryId(this) == entry.id -> "Azan selesai · silakan check-in"
      else -> "Menunggu waktu salat"
    }
    val status = textView(
      adhanStatus,
      12f,
      COLOR_TEXT_SOFT,
      R.font.plus_jakarta_sans_semibold,
    ).apply {
      background = rounded(Color.parseColor("#255D82"), 20)
      setPadding(dp(16), 0, dp(16), 0)
      includeFontPadding = false
    }
    val helper = textView(
      "Tekan dan tahan 5 detik untuk memvalidasi salat.",
      11f,
      COLOR_TEXT_MUTED,
      R.font.plus_jakarta_sans_regular,
    ).apply { gravity = Gravity.CENTER }
    val note = textView(
      "Peringatan: aplikasi target akan kembali dijeda sebelum check-in selesai.",
      11f,
      COLOR_GOLD_SOFT,
      R.font.plus_jakarta_sans_semibold,
    ).apply { gravity = Gravity.CENTER }
    val button = FrameLayout(this).apply {
      background = rounded(COLOR_PRIMARY, 18)
      clipToOutline = true
      isClickable = true
    }
    val progressFill = View(this).apply { background = rounded(COLOR_PROGRESS, 18) }
    button.addView(progressFill, FrameLayout.LayoutParams(0, -1, Gravity.START))
    val ring = HoldProgressView(this)
    val buttonLabel = textView("Tahan 5 Detik untuk Konfirmasi", 15f, Color.WHITE, R.font.plus_jakarta_sans_semibold)
    val buttonContent = LinearLayout(this).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER
      setPadding(dp(12), 0, dp(12), 0)
    }
    buttonContent.addView(ring, LinearLayout.LayoutParams(dp(25), dp(25)).apply { rightMargin = dp(10) })
    buttonContent.addView(buttonLabel, LinearLayout.LayoutParams(-2, -1))
    button.addView(buttonContent, FrameLayout.LayoutParams(-1, -1, Gravity.CENTER))
    val holdHandler = Handler(Looper.getMainLooper())
    val holdDuration = 5_000L
    var holdStartedAt = 0L
    var holdTriggered = false
    lateinit var updateProgress: Runnable
    fun resetHold() {
      holdHandler.removeCallbacks(updateProgress)
      holdStartedAt = 0L
      progressFill.layoutParams = FrameLayout.LayoutParams(0, -1, Gravity.START)
      progressFill.requestLayout()
      ring.progress = 0f
      buttonLabel.text = "Tahan 5 Detik untuk Konfirmasi"
      helper.text = "Tekan dan tahan 5 detik untuk memvalidasi salat."
      helper.setTextColor(COLOR_TEXT_MUTED)
    }
    updateProgress = object : Runnable {
      override fun run() {
        if (holdStartedAt == 0L || overlay !== root) {
          holdStartedAt = 0L
          return
        }
        val ratio = ((SystemClock.uptimeMillis() - holdStartedAt).toFloat() / holdDuration).coerceIn(0f, 1f)
        progressFill.layoutParams = FrameLayout.LayoutParams((button.width * ratio).toInt(), -1, Gravity.START)
        progressFill.requestLayout()
        ring.progress = ratio
        val secondsLeft = ceil((holdDuration - ratio * holdDuration) / 1_000.0).toInt().coerceAtLeast(1)
        buttonLabel.text = "Tahan ${secondsLeft} Detik... Tetap Khusyuk"
        if (ratio >= 1f) {
          holdTriggered = true
          holdStartedAt = 0L
          openAzam(entry, targetPackage)
        } else {
          holdHandler.postDelayed(this, 30L)
        }
      }
    }
    cancelHold = { holdHandler.removeCallbacks(updateProgress); holdStartedAt = 0L }
    button.setOnTouchListener { view, event ->
      when (event.actionMasked) {
        MotionEvent.ACTION_DOWN -> {
          holdStartedAt = SystemClock.uptimeMillis()
          holdTriggered = false
          view.alpha = 0.9f
          buttonLabel.text = "Menahan... Terus Tahan"
          helper.text = "Memvalidasi kehadiran dan kesadaran salat..."
          helper.setTextColor(COLOR_GOLD_SOFT)
          holdHandler.post(updateProgress)
          true
        }
        MotionEvent.ACTION_MOVE -> {
          if (event.x < 0 || event.x > button.width || event.y < 0 || event.y > button.height) resetHold()
          true
        }
        MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
          if (!holdTriggered) resetHold()
          view.alpha = 1f
          true
        }
        else -> true
      }
    }

    card.addView(prayerIcon(entry.prayer), marginLp(dp(82), dp(82), bottomDp = 18))
    card.addView(eyebrow, marginLp(-1, dp(24), bottomDp = 4))
    card.addView(title, marginLp(-1, dp(42), bottomDp = 2))
    card.addView(time, marginLp(-1, dp(50), bottomDp = 8))
    card.addView(description, marginLp(-1, -2, bottomDp = 12))
    card.addView(status, marginLp(-1, dp(34), bottomDp = 18))
    card.addView(button, marginLp(-1, dp(56), bottomDp = 12))
    card.addView(helper, marginLp(-1, -2, bottomDp = 10))
    card.addView(note, marginLp(-1, -2))

    root.addView(card, FrameLayout.LayoutParams(-1, -2, Gravity.CENTER).apply {
      leftMargin = dp(4)
      rightMargin = dp(4)
    })
    val params = WindowManager.LayoutParams(
      -1,
      -1,
      overlayType(),
      WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN or WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE,
      PixelFormat.TRANSLUCENT,
    ).apply { gravity = Gravity.FILL }
    runCatching {
      manager.addView(root, params)
      overlay = root
      overlayStatusText = status
      overlayEntryId = entry.id
      activeTargetPackage = targetPackage
      Log.i("AzamBlocker", "Overlay attached; entry=${entry.id}")
    }.onFailure {
      Log.e("AzamBlocker", "Overlay attachment failed", it)
      clearOverlay()
    }
  }

  private fun prayerIcon(prayer: String): ImageView = ImageView(this).apply {
    val resource = when (prayer.lowercase(Locale.US)) {
      "subuh" -> R.drawable.icon_subuh
      "zuhur", "dzuhur" -> R.drawable.icon_zuhur
      "asar" -> R.drawable.icon_asar
      "magrib", "isya" -> R.drawable.icon_isya
      else -> R.drawable.icon_isya
    }
    setImageResource(resource)
    scaleType = ImageView.ScaleType.FIT_CENTER
    contentDescription = "Ikon salat $prayer"
  }

  private fun openAzam(entry: BlockerScheduleEntry, targetPackage: String) {
    val checkinToken = BlockerStore.issueCheckinToken(this, entry.id) ?: run {
      overlayStatusText?.text = "Tidak dapat membuka check-in. Coba tahan kembali."
      return
    }
    val uri = Uri.Builder().scheme("azam").authority("blocker").path("/")
      .appendQueryParameter("date", entry.date)
      .appendQueryParameter("prayer", entry.prayer)
      .appendQueryParameter("targetPackage", targetPackage)
      .appendQueryParameter("token", checkinToken)
      .build()
    val intent = Intent(Intent.ACTION_VIEW, uri).apply {
      setPackage(packageName())
      addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
    }
    // Removing the overlay can expose one last target event before Azam opens.
    // Keep a bounded handoff so that event cannot immediately recreate it.
    runCatching { startActivity(intent) }.onSuccess {
      openingAzamUntil = SystemClock.uptimeMillis() + 1_500L
      mainHandler.removeCallbacks(finishHandoff)
      mainHandler.postDelayed(finishHandoff, 1_500L)
      clearOverlay()
    }.onFailure {
      BlockerStore.revokeCheckinToken(this, checkinToken)
      cancelHold?.invoke()
      clearOverlay()
      showOverlay(entry, targetPackage)
    }
  }

  private fun safePackages(): Set<String> {
    val result = mutableSetOf(
      packageName(),
      "com.android.systemui",
      "com.android.permissioncontroller",
      "com.google.android.permissioncontroller",
      "com.android.packageinstaller",
    )
    runCatching {
      packageManager.resolveActivity(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME), 0)
        ?.activityInfo?.packageName?.let(result::add)
    }
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
      runCatching { getSystemService(android.telecom.TelecomManager::class.java)?.defaultDialerPackage?.let(result::add) }
    }
    result.add("com.android.settings")
    return result
  }

  private fun applicationLabel(packageName: String): String = runCatching {
    packageManager.getApplicationLabel(packageManager.getApplicationInfo(packageName, 0)).toString()
  }.getOrDefault("Aplikasi ini")

  private fun packageName() = applicationContext.packageName

  private fun overlayType() = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP_MR1) {
    WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY
  } else {
    WindowManager.LayoutParams.TYPE_SYSTEM_ALERT
  }

  private fun rounded(color: Int, radiusDp: Int) = GradientDrawable().apply {
    setColor(color)
    cornerRadius = dp(radiusDp).toFloat()
  }

  private fun cardBackground() = GradientDrawable(
    GradientDrawable.Orientation.TOP_BOTTOM,
    intArrayOf(COLOR_PRIMARY_DARK, COLOR_DEEP_BLUE),
  ).apply {
    cornerRadius = dp(28).toFloat()
    setStroke(dp(1), Color.parseColor("#3A86B7"))
  }

  private fun textView(value: String, size: Float, color: Int, font: Int) = TextView(this).apply {
    text = value
    setTextSize(TypedValue.COMPLEX_UNIT_SP, size)
    setTextColor(color)
    typeface = ResourcesCompat.getFont(this@AzamAccessibilityService, font) ?: typeface
    gravity = Gravity.CENTER
    includeFontPadding = false
  }

  private fun marginLp(width: Int, height: Int, topDp: Int = 0, bottomDp: Int = 0) = LinearLayout.LayoutParams(width, height).apply {
    topMargin = dp(topDp)
    bottomMargin = dp(bottomDp)
  }

  private fun dp(value: Int) = (value * resources.displayMetrics.density).toInt()

  companion object {
    @Volatile var instance: AzamAccessibilityService? = null

    private val COLOR_PRIMARY = Color.parseColor("#2188D9")
    private val COLOR_PROGRESS = Color.parseColor("#166099")
    private val COLOR_PRIMARY_DARK = Color.parseColor("#1768A8")
    private val COLOR_DEEP_BLUE = Color.parseColor("#123F63")
    private val COLOR_GOLD = Color.parseColor("#F5C042")
    private val COLOR_GOLD_SOFT = Color.parseColor("#F6D98B")
    private val COLOR_TEXT_SOFT = Color.parseColor("#D7E9F5")
    private val COLOR_TEXT_MUTED = Color.parseColor("#B7D3E6")

    fun isEnabled(context: Context): Boolean {
      val enabled = Settings.Secure.getString(context.contentResolver, Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES) ?: return false
      val expected = ComponentName(context, AzamAccessibilityService::class.java)
      return enabled.split(':').any { ComponentName.unflattenFromString(it)?.let { component -> component == expected } == true }
    }
  }
}

private class HoldProgressView(context: Context) : View(context) {
  var progress: Float = 0f
    set(value) {
      field = value.coerceIn(0f, 1f)
      invalidate()
    }

  private val trackPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
    color = Color.argb(82, 255, 255, 255)
    style = Paint.Style.STROKE
  }
  private val progressPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
    color = Color.WHITE
    style = Paint.Style.STROKE
    strokeCap = Paint.Cap.ROUND
  }

  override fun onDraw(canvas: Canvas) {
    super.onDraw(canvas)
    val stroke = resources.displayMetrics.density * 3f
    trackPaint.strokeWidth = stroke
    progressPaint.strokeWidth = stroke
    val half = min(width, height) / 2f
    val radius = half - stroke
    val left = width / 2f - radius
    val top = height / 2f - radius
    val right = width / 2f + radius
    val bottom = height / 2f + radius
    canvas.drawCircle(width / 2f, height / 2f, radius, trackPaint)
    canvas.drawArc(left, top, right, bottom, -90f, 360f * progress, false, progressPaint)
  }
}
