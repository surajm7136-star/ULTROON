package com.ultron.app

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONObject
import java.util.concurrent.TimeUnit

/**
 * Listens to a private ntfy topic and shows a notification when an approval is waiting.
 * The server sends no details in the ping, so the notification only says to open Ultron.
 * Runs inside OrbService, so it works while the orb is on.
 */
class ApprovalWatcher(private val ctx: Context) {

    companion object {
        private const val CHANNEL_ID = "ultron_approvals"
        private const val NOTIFICATION_ID = 77
        private const val PING = "ULTRON_APPROVAL"
    }

    private val http = OkHttpClient.Builder()
        .readTimeout(0, TimeUnit.MILLISECONDS)
        .build()

    @Volatile private var running = false
    private var thread: Thread? = null

    fun start() {
        if (running || BuildConfig.NTFY_APPROVAL_TOPIC.length < 24) return
        running = true
        thread = Thread { loop() }.apply {
            name = "ultron-approval-watch"
            isDaemon = true
            start()
        }
    }

    fun stop() {
        running = false
        thread?.interrupt()
        thread = null
    }

    private fun loop() {
        var backoffMs = 2_000L
        while (running) {
            try {
                val request = Request.Builder()
                    .url("https://ntfy.sh/${BuildConfig.NTFY_APPROVAL_TOPIC}/json")
                    .build()
                http.newCall(request).execute().use { response ->
                    val source = response.body?.source()
                    if (source != null) {
                        backoffMs = 2_000L
                        while (running && !source.exhausted()) {
                            val line = source.readUtf8Line() ?: break
                            handle(line)
                        }
                    }
                }
            } catch (e: Exception) {
                // Connection dropped. Retry below with backoff.
            }
            if (!running) break
            try {
                Thread.sleep(backoffMs)
            } catch (e: InterruptedException) {
                break
            }
            backoffMs = (backoffMs * 2).coerceAtMost(60_000L)
        }
    }

    private fun handle(line: String) {
        if (line.isBlank()) return
        val obj = try {
            JSONObject(line)
        } catch (e: Exception) {
            return
        }
        if (obj.optString("event") != "message") return
        if (obj.optString("message") != PING) return
        if (!OrbPrefs.approvalAlerts(ctx)) return
        showNotification()
    }

    private fun showNotification() {
        val nm = ctx.getSystemService(NotificationManager::class.java)
        nm.createNotificationChannel(
            NotificationChannel(CHANNEL_ID, "Approvals", NotificationManager.IMPORTANCE_HIGH)
        )
        val open = PendingIntent.getActivity(
            ctx, 2, Intent(ctx, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE
        )
        val notification = Notification.Builder(ctx, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_dialog_alert)
            .setContentTitle("Ultron needs your approval")
            .setContentText("An action is waiting. Open Ultron to review it.")
            .setContentIntent(open)
            .setAutoCancel(true)
            .build()
        nm.notify(NOTIFICATION_ID, notification)
    }
}
