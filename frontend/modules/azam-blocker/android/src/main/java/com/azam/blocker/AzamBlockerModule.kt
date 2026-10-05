package com.azam.blocker

import android.content.Intent
import android.provider.Settings
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class AzamBlockerModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("AzamBlocker")

    AsyncFunction("validateProEntitlement") { proof: String, userId: String ->
      AzamProEntitlement.validate(requireNotNull(appContext.reactContext), proof, userId)
    }

    AsyncFunction("configure") { config: Map<String, Any?> ->
      val context = requireNotNull(appContext.reactContext)
      BlockerStore.save(context, config)
      AzamBlockerScheduler.reconcile(context)
      AzamAccessibilityService.instance?.onBlockerConfigChanged()
      AzamScheduleWorker.schedule(context)
      AzamAdhanScheduler.reconcile(context)
    }

    AsyncFunction("getStatus") {
      val context = requireNotNull(appContext.reactContext)
      mapOf(
        "supported" to true,
        "enabled" to BlockerStore.isEnabled(context),
        "serviceEnabled" to AzamAccessibilityService.isEnabled(context),
      )
    }

    AsyncFunction("getAlarmTimingStatus") {
      val context = requireNotNull(appContext.reactContext)
      AzamDzikirAlarmScheduler.timingStatus(context)
    }

    AsyncFunction("openExactAlarmSettings") {
      val context = requireNotNull(appContext.reactContext)
      AzamDzikirAlarmScheduler.openExactAlarmSettings(context)
    }

    AsyncFunction("openAccessibilitySettings") {
      val context = requireNotNull(appContext.reactContext)
      context.startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS).apply {
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      })
    }

    AsyncFunction("completeCheckin") { checkinId: String, completed: Boolean, returnToTarget: Boolean ->
      val context = requireNotNull(appContext.reactContext)
      BlockerStore.setCompleted(context, checkinId, completed)
      AzamBlockerScheduler.reconcile(context)
      if (completed) AzamAdhanPlaybackService.stop(context)
      AzamAdhanScheduler.reconcile(context)
      AzamAccessibilityService.instance?.onNativeCheckin(checkinId, completed, returnToTarget)
    }

    AsyncFunction("consumeCheckinToken") { checkinId: String, token: String ->
      val context = requireNotNull(appContext.reactContext)
      BlockerStore.consumeCheckinToken(context, checkinId, token)
    }

    AsyncFunction("clearConfig") {
      val context = requireNotNull(appContext.reactContext)
      BlockerStore.clear(context)
      AzamBlockerScheduler.cancel(context)
      AzamAdhanScheduler.cancel(context)
      AzamDzikirAlarmScheduler.clear(context)
      AzamScheduleWorker.cancel(context)
      AzamAccessibilityService.instance?.onBlockerConfigChanged()
    }

    AsyncFunction("previewAdhan") {
      val context = requireNotNull(appContext.reactContext)
      AzamAdhanPlaybackService.preview(context)
    }

    AsyncFunction("stopAdhanPreview") {
      val context = requireNotNull(appContext.reactContext)
      AzamAdhanPlaybackService.stop(context)
    }

    AsyncFunction("pauseAdhanPreview") {
      val context = requireNotNull(appContext.reactContext)
      AzamAdhanPlaybackService.pausePreview(context)
    }

    AsyncFunction("resumeAdhanPreview") {
      val context = requireNotNull(appContext.reactContext)
      AzamAdhanPlaybackService.resumePreview(context)
    }

    AsyncFunction("getAdhanPreviewStatus") {
      val context = requireNotNull(appContext.reactContext)
      AzamAdhanPlaybackService.previewStatus(context)
    }

    AsyncFunction("speakDzikir") { text: String ->
      val context = requireNotNull(appContext.reactContext)
      AzamDzikirSpeech.speak(context, text)
    }

    AsyncFunction("stopDzikir") {
      AzamDzikirSpeech.stop()
    }

    AsyncFunction("getDzikirSpeechStatus") {
      AzamDzikirSpeech.status()
    }

    AsyncFunction("configureDzikirAlarms") { payload: String ->
      val context = requireNotNull(appContext.reactContext)
      AzamDzikirAlarmScheduler.configure(context, payload)
    }

    AsyncFunction("scheduleDzikirSnooze") { alarmId: String, label: String, phrase: String, audioUri: String, seconds: Long ->
      val context = requireNotNull(appContext.reactContext)
      AzamDzikirAlarmScheduler.scheduleSnooze(context, alarmId, label, phrase, audioUri, seconds)
    }

    AsyncFunction("stopDzikirAlarm") {
      val context = requireNotNull(appContext.reactContext)
      AzamDzikirAlarmService.stop(context)
    }

    AsyncFunction("clearDzikirAlarms") {
      val context = requireNotNull(appContext.reactContext)
      AzamDzikirAlarmScheduler.clear(context)
    }
  }
}
