package com.ultron.app

import android.app.Notification
import android.content.Context
import android.provider.Settings
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification

/**
 * Collects the phone's notifications while Ultron has notification access, so Ultron can read
 * them aloud after the owner unlocks the phone and says yes. Ongoing notifications and Ultron's
 * own are skipped. Nothing is saved to disk or sent anywhere.
 */
class NotificationReader : NotificationListenerService() {

    data class Item(val app: String, val title: String, val text: String)

    override fun onNotificationPosted(sbn: StatusBarNotification) {
        if (sbn.packageName == packageName || sbn.isOngoing) return
        val extras = sbn.notification.extras ?: return
        val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString()?.trim().orEmpty()
        val text = extras.getCharSequence(Notification.EXTRA_TEXT)?.toString()?.trim().orEmpty()
        if (title.isEmpty() && text.isEmpty()) return
        val app = try {
            packageManager.getApplicationLabel(packageManager.getApplicationInfo(sbn.packageName, 0)).toString()
        } catch (e: Exception) {
            sbn.packageName
        }
        add(Item(app, title.take(120), text.take(300)))
    }

    companion object {
        private const val MAX = 30
        private val queue = ArrayList<Item>()

        @Synchronized
        private fun add(item: Item) {
            queue.add(item)
            while (queue.size > MAX) queue.removeAt(0)
        }

        @Synchronized
        fun count(): Int = queue.size

        @Synchronized
        fun clear() = queue.clear()

        /** What Ultron says when the owner asks for updates. Clears the queue. */
        @Synchronized
        fun spokenSummary(): String {
            if (queue.isEmpty()) return "You have no new notifications."
            val items = queue.toList()
            queue.clear()
            val lines = items.take(10).joinToString(". ") { "From ${it.app}, ${it.title}. ${it.text}" }
            val more = if (items.size > 10) " and ${items.size - 10} more." else ""
            return "You have ${items.size} notification${if (items.size == 1) "" else "s"}. $lines$more"
        }

        /** Whether Ultron has notification access in the system settings. */
        fun hasAccess(ctx: Context): Boolean {
            val enabled = Settings.Secure.getString(ctx.contentResolver, "enabled_notification_listeners")
                ?: return false
            return enabled.split(":").any { it.startsWith(ctx.packageName + "/") }
        }

        /** Reads a spoken answer as yes or no. Anything that is not clearly yes counts as no. */
        fun isYes(answer: String): Boolean =
            Regex("\\b(yes|yeah|yep|yup|haan|han|ha|sure|ok|okay|please|batao|read)\\b")
                .containsMatchIn(answer.lowercase())
    }
}
