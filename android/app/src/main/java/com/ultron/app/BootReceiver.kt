package com.ultron.app

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.provider.Settings

/** Restores the floating orb after reboot, if the user had it on and overlay permission is still granted. */
class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != Intent.ACTION_BOOT_COMPLETED) return
        if (!OrbPrefs.isOrbEnabled(context) || !Settings.canDrawOverlays(context)) return
        try {
            OrbService.start(context)
        } catch (e: Exception) {
            // Android can block foreground-service starts from boot. The orb returns when Ultron is opened.
        }
    }
}
