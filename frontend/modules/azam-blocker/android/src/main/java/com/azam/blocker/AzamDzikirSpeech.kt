package com.azam.blocker

import android.content.Context
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import java.util.Locale

/** Device TTS fallback so every selectable dhikr can be previewed without shipping many recordings. */
object AzamDzikirSpeech {
  private var engine: TextToSpeech? = null
  private var pendingText: String? = null
  @Volatile private var active = false
  @Volatile private var speaking = false

  @Synchronized
  fun speak(context: Context, text: String) {
    val phrase = text.trim()
    if (phrase.isEmpty()) return
    active = true
    speaking = false
    val current = engine
    if (current != null) {
      speakNow(current, phrase)
      return
    }
    pendingText = phrase
    engine = TextToSpeech(context.applicationContext) { status ->
      if (status != TextToSpeech.SUCCESS) {
        pendingText = null
        active = false
        speaking = false
      } else {
        val ready = engine
        if (ready != null) {
          ready.setLanguage(Locale("id", "ID"))
          ready.setSpeechRate(0.82f)
          val queued = pendingText
          pendingText = null
          if (queued != null) speakNow(ready, queued)
        }
      }
    }
  }

  @Synchronized
  fun stop() {
    pendingText = null
    engine?.stop()
    active = false
    speaking = false
  }

  fun status(): Map<String, Any> = mapOf("active" to active, "speaking" to speaking)

  @Suppress("DEPRECATION")
  private fun speakNow(tts: TextToSpeech, phrase: String) {
    tts.stop()
    tts.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
      override fun onStart(utteranceId: String?) { active = true; speaking = true }
      override fun onDone(utteranceId: String?) { active = false; speaking = false }
      override fun onError(utteranceId: String?) { active = false; speaking = false }
    })
    tts.speak(phrase, TextToSpeech.QUEUE_FLUSH, null, "azam-dzikir")
  }
}
