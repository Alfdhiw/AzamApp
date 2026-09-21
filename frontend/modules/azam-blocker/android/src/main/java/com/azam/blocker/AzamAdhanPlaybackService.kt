package com.azam.blocker

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.MediaPlayer
import android.os.Build
import android.os.IBinder

class AzamAdhanPlaybackService : Service() {
  private var mediaPlayer: MediaPlayer? = null
  private var audioManager: AudioManager? = null
  private var audioFocusRequest: AudioFocusRequest? = null
  private var playingEntryId: String? = null
  private var previewing = false
  private var finishing = false

  override fun onCreate() {
    super.onCreate()
    instance = this
    createNotificationChannel()
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (intent?.action == ACTION_STOP) {
      stopPlayback()
      return START_NOT_STICKY
    }
    if (intent?.action == ACTION_PREVIEW) {
      startPreview()
      return START_NOT_STICKY
    }
    if (intent?.action != ACTION_PLAY) return START_NOT_STICKY

    val entryId = intent.getStringExtra(AzamAdhanScheduler.EXTRA_ENTRY_ID) ?: return START_NOT_STICKY
    if (playingEntryId == entryId) return START_NOT_STICKY
    if (playingEntryId != null) stopPlayback()

    val config = BlockerStore.parse(this)
    val entry = BlockerStore.findScheduleEntry(this, entryId)
    if (!config.enabled || !config.adhanSound || entry == null ||
      !config.blockedPrayers.contains(entry.prayer) || config.completedCheckins.contains(entry.id) ||
      !AzamAccessibilityService.isEnabled(this) || BlockerStore.hasAdhanPlayed(this, entry.id)
    ) {
      stopSelf()
      return START_NOT_STICKY
    }

    startForeground(NOTIFICATION_ID, notification(entry.prayer))
    playingEntryId = entry.id
    BlockerStore.markAdhanStarted(this, entry.id)
    AzamAccessibilityService.instance?.onNativeAdhanStarted(entry.id)
    if (!requestAudioFocus()) {
      finishPlayback(entry.id)
      return START_NOT_STICKY
    }

    try {
      val player = MediaPlayer().apply {
        setAudioAttributes(audioAttributes())
        setOnCompletionListener { finishPlayback(entry.id) }
        setOnErrorListener { _, _, _ -> finishPlayback(entry.id); true }
        resources.openRawResourceFd(R.raw.adhan).use { descriptor ->
          setDataSource(descriptor.fileDescriptor, descriptor.startOffset, descriptor.length)
        }
        prepare()
        start()
      }
      mediaPlayer = player
    } catch (_: Exception) {
      finishPlayback(entry.id)
    }
    return START_NOT_STICKY
  }

  private fun startPreview() {
    if (playingEntryId != null || previewing) stopPlayback()
    startForeground(NOTIFICATION_ID, previewNotification())
    previewing = true
    if (!requestAudioFocus()) {
      finishPreview()
      return
    }
    try {
      val player = MediaPlayer().apply {
        setAudioAttributes(audioAttributes())
        setOnCompletionListener { finishPreview() }
        setOnErrorListener { _, _, _ -> finishPreview(); true }
        resources.openRawResourceFd(R.raw.adhan).use { descriptor ->
          setDataSource(descriptor.fileDescriptor, descriptor.startOffset, descriptor.length)
        }
        prepare()
        start()
      }
      mediaPlayer = player
    } catch (_: Exception) {
      finishPreview()
    }
  }

  private fun requestAudioFocus(): Boolean {
    val manager = getSystemService(AUDIO_SERVICE) as AudioManager
    audioManager = manager
    val attributes = audioAttributes()
    val result = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val request = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK)
        .setAudioAttributes(attributes)
        .setOnAudioFocusChangeListener { }
        .build()
      audioFocusRequest = request
      manager.requestAudioFocus(request)
    } else {
      @Suppress("DEPRECATION")
      manager.requestAudioFocus(null, AudioManager.STREAM_MUSIC, AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK)
    }
    return result == AudioManager.AUDIOFOCUS_REQUEST_GRANTED
  }

  private fun abandonAudioFocus() {
    val manager = audioManager ?: return
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      audioFocusRequest?.let { manager.abandonAudioFocusRequest(it) }
    } else {
      @Suppress("DEPRECATION")
      manager.abandonAudioFocus(null)
    }
    audioFocusRequest = null
    audioManager = null
  }

  private fun finishPlayback(entryId: String) {
    if (finishing) return
    finishing = true
    mediaPlayer?.let { player ->
      runCatching { player.stop() }
      player.release()
    }
    mediaPlayer = null
    abandonAudioFocus()
    BlockerStore.markAdhanFinished(this, entryId)
    AzamAccessibilityService.instance?.onNativeAdhanFinished(entryId)
    playingEntryId = null
    stopForeground(STOP_FOREGROUND_REMOVE)
    stopSelf()
    finishing = false
  }

  private fun finishPreview() {
    if (finishing) return
    finishing = true
    mediaPlayer?.let { player ->
      runCatching { player.stop() }
      player.release()
    }
    mediaPlayer = null
    abandonAudioFocus()
    previewing = false
    stopForeground(STOP_FOREGROUND_REMOVE)
    stopSelf()
    finishing = false
  }

  private fun stopPlayback() {
    val entryId = playingEntryId
    when {
      entryId != null -> finishPlayback(entryId)
      previewing -> finishPreview()
      else -> stopSelf()
    }
  }

  private fun pausePreviewPlayback() {
    if (previewing) runCatching { mediaPlayer?.pause() }
  }

  private fun resumePreviewPlayback() {
    if (previewing) runCatching { mediaPlayer?.start() }
  }

  private fun audioAttributes() = AudioAttributes.Builder()
    .setUsage(AudioAttributes.USAGE_MEDIA)
    .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
    .build()

  private fun createNotificationChannel() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val channel = NotificationChannel(
      CHANNEL_ID,
      "Azan sedang berkumandang",
      NotificationManager.IMPORTANCE_LOW,
    ).apply { setSound(null, null); enableVibration(false); description = "Pemutaran adzan dari blocker Azam" }
    getSystemService(NotificationManager::class.java)?.createNotificationChannel(channel)
  }

  private fun notification(prayer: String): Notification {
    return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      Notification.Builder(this, CHANNEL_ID)
        .setContentTitle("Azan $prayer berkumandang")
        .setContentText("Jeda sejenak dan dekatkan hati.")
        .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
        .setOngoing(true)
        .setCategory(Notification.CATEGORY_SERVICE)
        .build()
    } else {
      @Suppress("DEPRECATION")
      Notification.Builder(this)
        .setContentTitle("Azan $prayer berkumandang")
        .setContentText("Jeda sejenak dan dekatkan hati.")
        .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
        .setOngoing(true)
        .build()
    }
  }

  private fun previewNotification(): Notification {
    return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      Notification.Builder(this, CHANNEL_ID)
        .setContentTitle("Tes suara azan")
        .setContentText("Preview adzan Azam sedang diputar.")
        .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
        .setOngoing(true)
        .setCategory(Notification.CATEGORY_SERVICE)
        .build()
    } else {
      @Suppress("DEPRECATION")
      Notification.Builder(this)
        .setContentTitle("Tes suara azan")
        .setContentText("Preview adzan Azam sedang diputar.")
        .setOngoing(true)
        .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
        .setCategory(Notification.CATEGORY_SERVICE)
        .build()
    }
  }

  override fun onDestroy() {
    if (!finishing) {
      mediaPlayer?.let { player ->
        runCatching { player.stop() }
        player.release()
      }
      mediaPlayer = null
      abandonAudioFocus()
      playingEntryId?.let { entryId ->
        BlockerStore.markAdhanFinished(this, entryId)
        AzamAccessibilityService.instance?.onNativeAdhanFinished(entryId)
      }
      playingEntryId = null
      previewing = false
    }
    if (instance === this) instance = null
    super.onDestroy()
  }

  override fun onBind(intent: Intent?): IBinder? = null

  companion object {
    const val ACTION_PLAY = "com.azam.blocker.PLAY"
    const val ACTION_STOP = "com.azam.blocker.STOP"
    const val ACTION_PREVIEW = "com.azam.blocker.PREVIEW"
    private const val CHANNEL_ID = "azam-adhan-playback"
    private const val NOTIFICATION_ID = 9041

    @Volatile private var instance: AzamAdhanPlaybackService? = null

    fun preview(context: Context) {
      val intent = Intent(context, AzamAdhanPlaybackService::class.java).apply { action = ACTION_PREVIEW }
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) context.startForegroundService(intent) else context.startService(intent)
    }

    fun stop(context: Context) {
      instance?.stopPlayback()
      if (instance == null) context.stopService(Intent(context, AzamAdhanPlaybackService::class.java))
    }

    fun pausePreview(context: Context) {
      instance?.pausePreviewPlayback()
    }

    fun resumePreview(context: Context) {
      instance?.resumePreviewPlayback()
    }

    fun previewStatus(context: Context): Map<String, Boolean> {
      val service = instance
      val active = service?.previewing == true
      val playing = active && runCatching { service?.mediaPlayer?.isPlaying == true }.getOrDefault(false)
      return mapOf("active" to active, "playing" to playing, "paused" to (active && !playing))
    }
  }
}
