package com.azam.blocker

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.MediaPlayer
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import java.util.Locale

/** Foreground service that plays a custom recording or speaks the selected phrase after an Android alarm fires. */
class AzamDzikirAlarmService : Service() {
  private var tts: TextToSpeech? = null
  private var mediaPlayer: MediaPlayer? = null
  private var audioManager: AudioManager? = null
  private var audioFocusRequest: AudioFocusRequest? = null
  private var token: String? = null
  private var currentPhrase: String? = null
  private var activeAudioUri: String? = null
  private var activeAlarmId: String? = null
  private var activeLabel: String = "Alarm dzikir"
  private var snoozeSeconds: Long = 300L
  private var finishing = false
  private val mainHandler = Handler(Looper.getMainLooper())

  override fun onCreate() {
    super.onCreate()
    createNotificationChannel()
    instance = this
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (intent?.action == ACTION_STOP) {
      finishService()
      return START_NOT_STICKY
    }
    if (intent?.action != ACTION_PLAY) return START_NOT_STICKY
    if (!AzamDzikirAlarmScheduler.isEntitlementActive(this)) {
      finishService()
      return START_NOT_STICKY
    }
    val phrase = intent.getStringExtra(AzamDzikirAlarmScheduler.EXTRA_PHRASE)?.trim().orEmpty()
    if (phrase.isEmpty()) {
      finishService()
      return START_NOT_STICKY
    }
    finishSpeechOnly()
    val label = intent.getStringExtra(AzamDzikirAlarmScheduler.EXTRA_LABEL).orEmpty().ifBlank { "Alarm dzikir" }
    activeAlarmId = intent.getStringExtra(AzamDzikirAlarmScheduler.EXTRA_ALARM_ID)
    activeLabel = label
    snoozeSeconds = intent.getLongExtra(AzamDzikirAlarmScheduler.EXTRA_SNOOZE_SECONDS, 300L)
    currentPhrase = phrase
    activeAudioUri = intent.getStringExtra(AzamDzikirAlarmScheduler.EXTRA_AUDIO_URI)?.trim()?.ifBlank { null }
    startForeground(NOTIFICATION_ID, notification(label, phrase))
    if (!requestAudioFocus()) {
      finishService()
      return START_NOT_STICKY
    }
    val nextToken = "azam-dzikir-${System.currentTimeMillis()}"
    token = nextToken
    scheduleEntitlementGuard(nextToken)
    if (activeAudioUri != null && !playCustomAudio(activeAudioUri!!, nextToken, phrase)) {
      startTts(phrase, nextToken)
    } else if (activeAudioUri == null) {
      startTts(phrase, nextToken)
    }
    return START_NOT_STICKY
  }

  /** Plays a user recording in the same foreground service as native TTS. */
  private fun playCustomAudio(uri: String, expectedToken: String, fallbackPhrase: String): Boolean {
    return try {
      val player = MediaPlayer()
      mediaPlayer = player
      player.setAudioAttributes(AudioAttributes.Builder()
        .setUsage(AudioAttributes.USAGE_ASSISTANCE_ACCESSIBILITY)
        .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
        .build())
      player.setDataSource(applicationContext, Uri.parse(uri))
      player.isLooping = true
      player.setOnPreparedListener { prepared ->
        if (!finishing && token == expectedToken && mediaPlayer === prepared) prepared.start()
        else prepared.release()
      }
      player.setOnErrorListener { failed, _, _ ->
        if (mediaPlayer === failed) {
          runCatching { failed.reset() }
          runCatching { failed.release() }
          mediaPlayer = null
          activeAudioUri = null
        }
        if (!finishing && token == expectedToken) startTts(fallbackPhrase, expectedToken)
        true
      }
      player.prepareAsync()
      true
    } catch (_: Exception) {
      mediaPlayer?.runCatching { reset(); release() }
      mediaPlayer = null
      activeAudioUri = null
      false
    }
  }

  private fun startTts(phrase: String, expectedToken: String) {
    if (finishing || token != expectedToken) return
    tts?.stop()
    tts?.shutdown()
    tts = TextToSpeech(applicationContext) { status ->
      if (status != TextToSpeech.SUCCESS || token != expectedToken) {
        if (token == expectedToken) finishService()
      } else {
        val engine = tts
        if (engine == null) {
          finishService()
        } else {
          val requested = engine.setLanguage(Locale("id", "ID"))
          if (requested == TextToSpeech.LANG_MISSING_DATA || requested == TextToSpeech.LANG_NOT_SUPPORTED) {
            engine.setLanguage(Locale.US)
          }
          engine.setSpeechRate(0.82f)
          engine.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
            override fun onStart(utteranceId: String?) = Unit
            override fun onDone(utteranceId: String?) { if (utteranceId == token) scheduleRepeat(expectedToken) }
            @Suppress("OVERRIDE_DEPRECATION")
            override fun onError(utteranceId: String?) { if (utteranceId == token) mainHandler.post { finishService() } }
          })
          val params = Bundle().apply { putString(TextToSpeech.Engine.KEY_PARAM_UTTERANCE_ID, expectedToken) }
          engine.speak(phrase, TextToSpeech.QUEUE_FLUSH, params, expectedToken)
        }
      }
    }
  }

  private fun requestAudioFocus(): Boolean {
    val manager = getSystemService(AUDIO_SERVICE) as AudioManager
    audioManager = manager
    val attributes = AudioAttributes.Builder()
      .setUsage(AudioAttributes.USAGE_ASSISTANCE_ACCESSIBILITY)
      .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
      .build()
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

  private fun finishSpeechOnly() {
    mainHandler.removeCallbacksAndMessages(null)
    mediaPlayer?.runCatching {
      setOnPreparedListener(null)
      setOnCompletionListener(null)
      setOnErrorListener(null)
      if (isPlaying) stop()
      release()
    }
    mediaPlayer = null
    activeAudioUri = null
    tts?.stop()
    tts?.shutdown()
    tts = null
    token = null
    currentPhrase = null
    abandonAudioFocus()
  }

  private fun scheduleRepeat(expectedToken: String) {
    mainHandler.postDelayed({
      if (!finishing && token == expectedToken) {
        val engine = tts
        val phrase = currentPhrase
        if (engine != null && phrase != null) {
          val params = Bundle().apply { putString(TextToSpeech.Engine.KEY_PARAM_UTTERANCE_ID, expectedToken) }
          engine.speak(phrase, TextToSpeech.QUEUE_FLUSH, params, expectedToken)
        }
      }
    }, REPEAT_DELAY_MILLIS)
  }

  private fun scheduleEntitlementGuard(expectedToken: String) {
    mainHandler.postDelayed({
      if (!finishing && token == expectedToken) {
        if (!AzamDzikirAlarmScheduler.isEntitlementActive(this)) finishService()
        else scheduleEntitlementGuard(expectedToken)
      }
    }, 1000L)
  }

  private fun finishService() {
    if (finishing) return
    finishing = true
    finishSpeechOnly()
    stopForeground(STOP_FOREGROUND_REMOVE)
    stopSelf()
    finishing = false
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

  private fun createNotificationChannel() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val channel = NotificationChannel(CHANNEL_ID, "Alarm dzikir TTS", NotificationManager.IMPORTANCE_LOW).apply {
      setSound(null, null)
      enableVibration(false)
      description = "Pemutaran dzikir pilihan dari Azam"
    }
    getSystemService(NotificationManager::class.java)?.createNotificationChannel(channel)
  }

  private fun notification(label: String, phrase: String): Notification {
    val text = "$label · $phrase"
    return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      Notification.Builder(this, CHANNEL_ID)
        .setContentTitle("Alarm dzikir")
        .setContentText(text)
        .setSubText("Diulang sampai Tunda atau Matikan")
        .setContentIntent(stopPendingIntent())
        .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
        .setOngoing(true)
        .setCategory(Notification.CATEGORY_ALARM)
        .addAction(android.R.drawable.ic_media_pause, "Tunda", snoozePendingIntent())
        .addAction(android.R.drawable.ic_menu_close_clear_cancel, "Matikan", stopPendingIntent())
        .build()
    } else {
      @Suppress("DEPRECATION")
      Notification.Builder(this)
        .setContentTitle("Alarm dzikir")
        .setContentText(text)
        .setSubText("Diulang sampai Tunda atau Matikan")
        .setContentIntent(stopPendingIntent())
        .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
        .setOngoing(true)
        .setCategory(Notification.CATEGORY_ALARM)
        .addAction(android.R.drawable.ic_media_pause, "Tunda", snoozePendingIntent())
        .addAction(android.R.drawable.ic_menu_close_clear_cancel, "Matikan", stopPendingIntent())
        .build()
    }
  }

  private fun stopPendingIntent(): PendingIntent {
    val intent = Intent(this, AzamDzikirAlarmReceiver::class.java).apply {
      action = ACTION_STOP_NOTIFICATION
    }
    return PendingIntent.getBroadcast(
      this,
      STOP_REQUEST_CODE,
      intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
  }

  private fun snoozePendingIntent(): PendingIntent {
    val intent = Intent(this, AzamDzikirAlarmReceiver::class.java).apply {
      action = ACTION_SNOOZE_NOTIFICATION
      putExtra(AzamDzikirAlarmScheduler.EXTRA_ALARM_ID, activeAlarmId)
      putExtra(AzamDzikirAlarmScheduler.EXTRA_LABEL, activeLabel)
      putExtra(AzamDzikirAlarmScheduler.EXTRA_PHRASE, currentPhrase)
      putExtra(AzamDzikirAlarmScheduler.EXTRA_AUDIO_URI, activeAudioUri.orEmpty())
      putExtra(AzamDzikirAlarmScheduler.EXTRA_SNOOZE_SECONDS, snoozeSeconds)
    }
    return PendingIntent.getBroadcast(
      this,
      SNOOZE_REQUEST_CODE,
      intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
  }

  override fun onDestroy() {
    if (!finishing) finishSpeechOnly()
    if (instance === this) instance = null
    super.onDestroy()
  }

  override fun onBind(intent: Intent?): IBinder? = null

  companion object {
    const val ACTION_PLAY = "com.azam.blocker.PLAY_DZIKIR"
    const val ACTION_STOP = "com.azam.blocker.STOP_DZIKIR"
    const val ACTION_STOP_NOTIFICATION = "com.azam.blocker.STOP_DZIKIR_NOTIFICATION"
    const val ACTION_SNOOZE_NOTIFICATION = "com.azam.blocker.SNOOZE_DZIKIR_NOTIFICATION"
    private const val CHANNEL_ID = "azam-dzikir-tts"
    private const val NOTIFICATION_ID = 9042
    private const val STOP_REQUEST_CODE = 9043
    private const val SNOOZE_REQUEST_CODE = 9044
    private const val REPEAT_DELAY_MILLIS = 1200L
    @Volatile private var instance: AzamDzikirAlarmService? = null

    fun stop(context: Context) {
      instance?.finishService()
      if (instance == null) context.stopService(Intent(context, AzamDzikirAlarmService::class.java))
    }
  }
}
