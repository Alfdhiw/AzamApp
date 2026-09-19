package com.azam.blocker

import android.content.Intent
import android.provider.Settings
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class AzamBlockerModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("AzamBlocker")

    AsyncFunction("configure") { config: Map<String, Any?> ->
      val context = requireNotNull(appContext.reactContext)
      BlockerStore.save(context, config)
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

    AsyncFunction("openAccessibilitySettings") {
      val context = requireNotNull(appContext.reactContext)
      context.startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS).apply {
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      })
    }

    AsyncFunction("completeCheckin") { checkinId: String, completed: Boolean ->
      val context = requireNotNull(appContext.reactContext)
      BlockerStore.setCompleted(context, checkinId, completed)
      if (completed) AzamAdhanPlaybackService.stop(context)
      AzamAdhanScheduler.reconcile(context)
      AzamAccessibilityService.instance?.onNativeCheckin(checkinId, completed)
    }

    AsyncFunction("clearConfig") {
      val context = requireNotNull(appContext.reactContext)
      BlockerStore.clear(context)
      AzamAdhanScheduler.cancel(context)
      AzamScheduleWorker.cancel(context)
      AzamAccessibilityService.instance?.clearOverlay()
    }

    AsyncFunction("previewAdhan") {
      val context = requireNotNull(appContext.reactContext)
      AzamAdhanPlaybackService.preview(context)
    }

    AsyncFunction("stopAdhanPreview") {
      val context = requireNotNull(appContext.reactContext)
      AzamAdhanPlaybackService.stop(context)
    }
  }
}
