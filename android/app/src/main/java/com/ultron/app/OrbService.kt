package com.ultron.app

import android.animation.ValueAnimator
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.provider.Settings
import android.util.DisplayMetrics
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.ViewConfiguration
import android.view.ViewGroup
import android.view.WindowManager
import android.view.animation.DecelerateInterpolator
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import kotlin.math.abs
import kotlin.math.max

enum class OrbState(val label: String, val color: Int) {
    IDLE("Ready", 0xFF4F8CFF.toInt()),
    LISTENING("Listening", 0xFF22C7C7.toInt()),
    PROCESSING("Processing", 0xFF9B7BFF.toInt()),
    APPROVED("Approved", 0xFF2ECC71.toInt()),
    REJECTED("Rejected", 0xFFE74C3C.toInt()),
    LOCKED("Locked", 0xFF6B7280.toInt())
}

/**
 * Foreground service that draws the floating orb over other apps.
 * Drag to move (position is saved and snapped to the nearest edge).
 * A single tap wakes Ultron and starts listening. Holding the orb opens its menu.
 */
class OrbService : Service() {

    companion object {
        const val ACTION_START = "com.ultron.app.orb.START"
        const val ACTION_STOP = "com.ultron.app.orb.STOP"
        const val ACTION_STATE = "com.ultron.app.orb.STATE"
        const val ACTION_REFRESH = "com.ultron.app.orb.REFRESH"
        const val EXTRA_STATE = "state"
        /** Extra on the intent that opens the app: start listening once it is unlocked. */
        const val WAKE_EXTRA = "ultron_wake"
        private const val CHANNEL_ID = "ultron_orb"
        private const val NOTIFICATION_ID = 42
        private const val ORB_DP = 96
        private const val PANEL_DP = 260
        private const val HOLD_MS = 450L

        fun start(ctx: Context) {
            ctx.startForegroundService(Intent(ctx, OrbService::class.java).setAction(ACTION_START))
        }

        fun stop(ctx: Context) {
            ctx.startService(Intent(ctx, OrbService::class.java).setAction(ACTION_STOP))
        }

        /** Updates the orb's animation state. Does nothing if the orb is turned off. */
        fun setState(ctx: Context, state: OrbState) {
            if (!OrbPrefs.isOrbEnabled(ctx)) return
            try {
                ctx.startService(
                    Intent(ctx, OrbService::class.java)
                        .setAction(ACTION_STATE)
                        .putExtra(EXTRA_STATE, state.name)
                )
            } catch (e: Exception) {
                // The service may be unavailable in the background. The next app open refreshes it.
            }
        }

        /** Re-applies opacity and menu settings to a running orb. Does nothing if the orb is off. */
        fun refresh(ctx: Context) {
            if (!OrbPrefs.isOrbEnabled(ctx)) return
            try {
                ctx.startService(Intent(ctx, OrbService::class.java).setAction(ACTION_REFRESH))
            } catch (e: Exception) {
                // Applied the next time the orb starts.
            }
        }
    }

    private lateinit var windowManager: WindowManager
    private var overlayParams: WindowManager.LayoutParams? = null
    private var root: LinearLayout? = null
    private var orb: OrbView? = null
    private var panel: LinearLayout? = null
    private var statusText: TextView? = null
    private var expanded = false
    private var state = OrbState.IDLE
    private var revert: Runnable? = null
    private val main = Handler(Looper.getMainLooper())
    private val dragSlop by lazy { ViewConfiguration.get(this).scaledTouchSlop }
    private val approvalWatcher by lazy { ApprovalWatcher(this) }
    private var assistView: TextView? = null
    private var approvalBox: LinearLayout? = null
    private val pendingApprovals = ArrayList<OrbApproval>()
    private val net = java.util.concurrent.Executors.newSingleThreadExecutor()
    private var assistLine = ""

    private val assistantListener = object : OrbAssistant.Listener {
        override fun onStateChanged(state: OrbState) {
            setOrbState(if (state == OrbState.IDLE) restingState() else state)
        }
        override fun onHeard(text: String) = showAssist("“$text”")
        override fun onReply(text: String) {
            showAssist(text)
            expand()
        }
        override fun onMessage(text: String) = showAssist(text)
        override fun onApprovals(items: List<OrbApproval>) {
            pendingApprovals.addAll(items)
            renderApprovals()
            expand()
        }
    }
    private val assistant by lazy { OrbAssistant(this, assistantListener) }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_STOP -> {
                OrbPrefs.setOrbEnabled(this, false)
                stopSelf()
                return START_NOT_STICKY
            }
            ACTION_STATE -> {
                val name = intent.getStringExtra(EXTRA_STATE) ?: ""
                val next = runCatching { OrbState.valueOf(name) }.getOrDefault(OrbState.IDLE)
                if (root != null) setOrbState(next)
                return START_STICKY
            }
            ACTION_REFRESH -> {
                if (root != null) applyPrefs() else stopSelf()
                return START_STICKY
            }
        }

        // Must call startForeground promptly after a foreground-service start request.
        startAsForeground()

        if (!Settings.canDrawOverlays(this)) {
            OrbPrefs.setOrbEnabled(this, false)
            stopSelf()
            return START_NOT_STICKY
        }
        if (root == null) addOverlay()
        return START_STICKY
    }

    // ---- foreground notification ----

    @Suppress("DEPRECATION")
    private fun startAsForeground() {
        val nm = getSystemService(NotificationManager::class.java)
        nm.createNotificationChannel(
            NotificationChannel(CHANNEL_ID, "Ultron orb", NotificationManager.IMPORTANCE_LOW)
        )
        val open = PendingIntent.getActivity(
            this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE
        )
        val hide = PendingIntent.getService(
            this, 1,
            Intent(this, OrbService::class.java).setAction(ACTION_STOP),
            PendingIntent.FLAG_IMMUTABLE
        )
        val notification = Notification.Builder(this, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentTitle("Ultron is floating")
            .setContentText("Tap the orb to talk to Ultron. Hold it for the menu.")
            .setContentIntent(open)
            .addAction(0, "Hide orb", hide)
            .setOngoing(true)
            .build()

        if (Build.VERSION.SDK_INT >= 34) {
            // The microphone type lets the orb hear commands while another app is open.
            val special = ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE
            val hasMic = checkSelfPermission(android.Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
            try {
                startForeground(
                    NOTIFICATION_ID, notification,
                    if (hasMic) special or ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE else special
                )
            } catch (e: Exception) {
                // Android can refuse the microphone type from some states. The orb still runs without it.
                startForeground(NOTIFICATION_ID, notification, special)
            }
        } else {
            startForeground(NOTIFICATION_ID, notification)
        }
    }

    // ---- sizing helpers ----

    private fun dp(v: Int) = (v * resources.displayMetrics.density).toInt()

    @Suppress("DEPRECATION")
    private fun screenSize(): Pair<Int, Int> {
        if (Build.VERSION.SDK_INT >= 30) {
            val b = windowManager.currentWindowMetrics.bounds
            return b.width() to b.height()
        }
        val dm = DisplayMetrics()
        windowManager.defaultDisplay.getRealMetrics(dm)
        return dm.widthPixels to dm.heightPixels
    }

    private fun screenWidth() = screenSize().first
    private fun screenHeight() = screenSize().second

    // ---- overlay construction ----

    private fun addOverlay() {
        windowManager = getSystemService(WINDOW_SERVICE) as WindowManager
        val (savedX, savedY) = OrbPrefs.position(this)

        val params = WindowManager.LayoutParams(
            WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE,
            PixelFormat.TRANSLUCENT
        ).apply {
            gravity = Gravity.TOP or Gravity.START
            x = savedX.coerceIn(0, max(0, screenWidth() - dp(ORB_DP)))
            y = savedY.coerceIn(0, max(0, screenHeight() - dp(ORB_DP)))
        }
        overlayParams = params

        val orbView = OrbView(this).apply {
            setOnTouchListener(DragListener())
        }

        // Menu panel in the Ultron dashboard style: dark glass, orange and cyan accents.
        val popupPanel = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(14), dp(12), dp(14), dp(12))
            background = panelBackground()
            visibility = View.GONE
        }
        panel = popupPanel
        populateMenu()

        val container = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.START
            alpha = OrbPrefs.orbOpacity(this@OrbService) / 100f
            addView(orbView, LinearLayout.LayoutParams(dp(ORB_DP), dp(ORB_DP)))
            addView(popupPanel, LinearLayout.LayoutParams(dp(PANEL_DP), ViewGroup.LayoutParams.WRAP_CONTENT))
        }

        root = container
        orb = orbView
        windowManager.addView(container, params)
        approvalWatcher.start()
        applySide()
        setOrbState(if (OrbPrefs.isRegistered(this)) OrbState.IDLE else OrbState.LOCKED)
    }

    /** Builds the menu rows from the saved layout: only the items that are switched on, in order. */
    private fun populateMenu() {
        val p = panel ?: return
        p.removeAllViews()
        val header = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(0, 0, 0, dp(6))
        }
        header.addView(TextView(this).apply {
            text = "ULTRON"
            setTextColor(0xFFFF7A1A.toInt())
            textSize = 13f
            typeface = Typeface.DEFAULT_BOLD
            letterSpacing = 0.14f
        }, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        header.addView(TextView(this).apply {
            text = "✕"
            contentDescription = "Close menu"
            setTextColor(0xFFEEF3FF.toInt())
            textSize = 16f
            gravity = Gravity.CENTER
            setPadding(dp(10), dp(2), dp(4), dp(2))
            setOnClickListener { collapse() }
        })
        p.addView(header, widthMatch())
        assistView = TextView(this).apply {
            setTextColor(0xFFEEF3FF.toInt())
            textSize = 14f
            maxLines = 12
            ellipsize = android.text.TextUtils.TruncateAt.END
            setLineSpacing(0f, 1.15f)
            background = GradientDrawable().apply {
                cornerRadius = dp(12).toFloat()
                setColor(0x661A2440)
            }
            setPadding(dp(10), dp(8), dp(10), dp(8))
            text = assistLine
            visibility = if (assistLine.isEmpty()) View.GONE else View.VISIBLE
        }
        p.addView(assistView, widthMatch().apply { bottomMargin = dp(8) })
        approvalBox = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        p.addView(approvalBox, widthMatch())
        renderApprovals()
        statusText = TextView(this).apply {
            setTextColor(0xFFBFD0F0.toInt())
            textSize = 13f
            setPadding(0, 0, 0, dp(8))
        }
        p.addView(statusText, widthMatch())
        refreshStatus()
        for ((id, on) in OrbPrefs.menuItems(this)) {
            if (on) p.addView(menuButton(id), widthMatch())
        }
    }

    private fun menuButton(id: String): Button = when (id) {
        "ask" -> actionButton("Ask Ultron") {
            collapse()
            onOrbTap()
        }
        "approvals" -> actionButton("Review approvals", primary = true) { openApp() }
        "web" -> actionButton("Open web chat") { openWeb() }
        else -> actionButton("Hide orb") {
            OrbPrefs.setOrbEnabled(this@OrbService, false)
            stopSelf()
        }
    }

    /** Applies saved opacity and menu layout to the running orb. */
    private fun applyPrefs() {
        root?.alpha = OrbPrefs.orbOpacity(this) / 100f
        panel?.background = panelBackground()
        populateMenu()
        if (expanded) relayout()
    }

    /** Menu background in the dashboard's dark glass colour. Its solid part follows the Settings slider. */
    private fun panelBackground() = GradientDrawable().apply {
        cornerRadius = dp(20).toFloat()
        val alpha = OrbPrefs.panelOpacity(this@OrbService) * 255 / 100
        setColor((alpha shl 24) or 0x080C16)
        setStroke(dp(1), 0x553CC8FF)
    }

    /** Shows each action waiting for approval, with Approve and Cancel. Phone actions run in the app. */
    private fun renderApprovals() {
        val box = approvalBox ?: return
        box.removeAllViews()
        for (item in pendingApprovals) {
            box.addView(TextView(this).apply {
                text = item.label
                setTextColor(0xFFFFB067.toInt())
                textSize = 13f
                typeface = Typeface.DEFAULT_BOLD
                setPadding(0, dp(4), 0, dp(4))
            }, widthMatch())
            if (item.approvalId == null) {
                box.addView(TextView(this).apply {
                    text = "Phone actions run in the Ultron app. Open it to approve."
                    setTextColor(0xFFBFD0F0.toInt())
                    textSize = 12f
                    setPadding(0, 0, 0, dp(6))
                }, widthMatch())
            } else {
                val row = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
                row.addView(
                    actionButton("Approve", primary = true) { decide(item, true) },
                    LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f).apply {
                        marginEnd = dp(6)
                        bottomMargin = dp(6)
                    }
                )
                row.addView(
                    actionButton("Cancel") { decide(item, false) },
                    LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f).apply { bottomMargin = dp(6) }
                )
                box.addView(row, widthMatch())
            }
        }
    }

    /** Approves or cancels one chat action through the server, the same way the web app does. */
    private fun decide(item: OrbApproval, approve: Boolean) {
        val approvalId = item.approvalId ?: return
        pendingApprovals.remove(item)
        renderApprovals()
        showAssist(if (approve) "Approving…" else "Cancelling…")
        val passcode = OrbPrefs.assistPasscode(this)
        net.execute {
            try {
                val message = UltronApi.decideChat(
                    passcode, approvalId, item.tool, item.args, if (approve) "approve" else "reject"
                )
                main.post { showAssist(message) }
            } catch (e: Exception) {
                main.post {
                    pendingApprovals.add(0, item)
                    renderApprovals()
                    showAssist("Could not ${if (approve) "approve" else "cancel"}: ${e.message ?: "network error"}")
                }
            }
        }
    }

    private fun widthMatch() = LinearLayout.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT,
        ViewGroup.LayoutParams.WRAP_CONTENT
    )

    private fun actionButton(label: String, primary: Boolean = false, onClick: () -> Unit) = Button(this).apply {
        text = label
        isAllCaps = false
        setTextColor(if (primary) 0xFF0B0F1C.toInt() else 0xFFEEF3FF.toInt())
        background = GradientDrawable().apply {
            cornerRadius = dp(14).toFloat()
            if (primary) {
                orientation = GradientDrawable.Orientation.LEFT_RIGHT
                colors = intArrayOf(0xFFFF7A1A.toInt(), 0xFFFFB067.toInt())
            } else {
                setColor(0xFF161F38.toInt())
                setStroke(dp(1), 0x403CC8FF)
            }
        }
        setOnClickListener { onClick() }
    }

    /** Opens the app to the approvals and home screen. */
    private fun openApp() {
        startActivity(
            Intent(this, MainActivity::class.java)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        )
        collapse()
    }

    private fun openWeb() {
        startActivity(
            Intent(Intent.ACTION_VIEW, Uri.parse(UltronApi.server)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        )
        collapse()
    }

    /**
     * A single tap: Ultron listens here, over the current app. Tapping again ends the command,
     * or stops Ultron while it is answering. Without microphone permission, the app opens once
     * so the permission can be granted.
     */
    private fun onOrbTap() {
        startAsForeground()
        if (!assistant.tap()) {
            showAssist("Allow the microphone for Ultron, then tap the orb again.")
            wakeUltron()
        }
    }

    /** Shows a line in the orb panel (heard text, status, or the reply) and keeps it across menu rebuilds. */
    private fun showAssist(text: String) {
        assistLine = text.take(600)
        assistView?.apply {
            this.text = assistLine
            visibility = if (assistLine.isEmpty()) View.GONE else View.VISIBLE
        }
    }

    private fun restingState() =
        if (OrbPrefs.isRegistered(this)) OrbState.IDLE else OrbState.LOCKED

    /** Opens the app. Used only to grant the microphone permission. */
    private fun wakeUltron() {
        startActivity(
            Intent(this, MainActivity::class.java)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
                .putExtra(WAKE_EXTRA, true)
        )
    }

    // ---- drag, snap, tap and hold ----

    private inner class DragListener : View.OnTouchListener {
        private var startX = 0
        private var startY = 0
        private var touchX = 0f
        private var touchY = 0f
        private var moved = false
        private var held = false

        /** Holding the orb still opens or closes the menu. */
        private val holdForMenu = Runnable {
            held = true
            toggle()
        }

        override fun onTouch(v: View, e: MotionEvent): Boolean {
            val lp = overlayParams ?: return false
            when (e.actionMasked) {
                MotionEvent.ACTION_DOWN -> {
                    startX = lp.x
                    startY = lp.y
                    touchX = e.rawX
                    touchY = e.rawY
                    moved = false
                    held = false
                    main.postDelayed(holdForMenu, HOLD_MS)
                }
                MotionEvent.ACTION_MOVE -> {
                    val dx = e.rawX - touchX
                    val dy = e.rawY - touchY
                    if (!moved && (abs(dx) > dragSlop || abs(dy) > dragSlop)) {
                        moved = true
                        main.removeCallbacks(holdForMenu)
                    }
                    if (moved) {
                        lp.x = startX + dx.toInt()
                        lp.y = (startY + dy.toInt()).coerceIn(0, max(0, screenHeight() - dp(ORB_DP)))
                        root?.let { windowManager.updateViewLayout(it, lp) }
                    }
                }
                MotionEvent.ACTION_UP -> {
                    main.removeCallbacks(holdForMenu)
                    when {
                        moved -> snapToEdge()
                        !held -> onOrbTap()
                    }
                }
                MotionEvent.ACTION_CANCEL -> {
                    main.removeCallbacks(holdForMenu)
                    moved = false
                }
            }
            return true
        }
    }

    private fun isOnRight(x: Int, width: Int) = x + width / 2 >= screenWidth() / 2

    /** Aligns the orb and panel to the side of the screen the window is on. */
    private fun applySide() {
        val lp = overlayParams ?: return
        val width = root?.width?.takeIf { it > 0 } ?: dp(ORB_DP)
        root?.gravity = if (isOnRight(lp.x, width)) Gravity.END else Gravity.START
    }

    /** Slides the window to the nearest left or right edge and saves the position. */
    private fun snapToEdge() {
        val lp = overlayParams ?: return
        val view = root ?: return
        val width = view.width.takeIf { it > 0 } ?: dp(ORB_DP)
        val target = when {
            !OrbPrefs.snapEdges(this) -> lp.x
            isOnRight(lp.x, width) -> screenWidth() - width
            else -> 0
        }
        ValueAnimator.ofInt(lp.x, target).apply {
            duration = 180L
            interpolator = DecelerateInterpolator()
            addUpdateListener {
                lp.x = it.animatedValue as Int
                windowManager.updateViewLayout(view, lp)
            }
            start()
        }
        OrbPrefs.setPosition(this, target, lp.y)
        applySide()
    }

    private fun toggle() {
        if (expanded) collapse() else expand()
    }

    private fun expand() {
        expanded = true
        panel?.visibility = View.VISIBLE
        refreshStatus()
        relayout()
    }

    private fun collapse() {
        expanded = false
        panel?.visibility = View.GONE
        relayout()
    }

    /** After the panel shows or hides, the window width changes. Keep it on the same screen edge. */
    private fun relayout() {
        val view = root ?: return
        val lp = overlayParams ?: return
        view.post {
            if (isOnRight(lp.x, view.width)) lp.x = screenWidth() - view.width
            lp.x = lp.x.coerceIn(0, max(0, screenWidth() - view.width))
            applySide()
            windowManager.updateViewLayout(view, lp)
            OrbPrefs.setPosition(this, lp.x, lp.y)
        }
    }

    // ---- state animation and status ----

    private fun setOrbState(next: OrbState) {
        val view = orb ?: return
        state = next

        revert?.let { main.removeCallbacks(it) }
        revert = null

        // The orb view draws its own motion for each state (spin, pulse, flash, shake).
        view.setState(next, OrbPrefs.orbAnimations(this))

        when (next) {
            OrbState.APPROVED, OrbState.REJECTED -> {
                val back = Runnable {
                    setOrbState(if (OrbPrefs.isRegistered(this)) OrbState.IDLE else OrbState.LOCKED)
                }
                revert = back
                main.postDelayed(back, 2000L)
            }
            else -> Unit
        }
        refreshStatus()
    }

    private fun refreshStatus() {
        statusText?.text = buildString {
            append("Ultron: ").append(state.label).append('\n')
            append(
                if (OrbPrefs.isRegistered(this@OrbService)) "Device: trusted, biometric-protected\n"
                else "Device: not registered. Open Ultron to set up.\n"
            )
            append("Pending approvals: ").append(OrbPrefs.pendingCount(this@OrbService)).append('\n')
            append("Last unlock: ").append(OrbPrefs.lastUnlockText(this@OrbService))
        }
    }

    override fun onDestroy() {
        approvalWatcher.stop()
        assistant.release()
        net.shutdownNow()
        revert?.let { main.removeCallbacks(it) }
        root?.let { runCatching { windowManager.removeView(it) } }
        root = null
        orb = null
        panel = null
        statusText = null
        assistView = null
        approvalBox = null
        super.onDestroy()
    }
}
