package com.ultron.app

import android.animation.ArgbEvaluator
import android.animation.ObjectAnimator
import android.animation.PropertyValuesHolder
import android.animation.ValueAnimator
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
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
 * Drag to move (position is saved and snapped to the nearest edge); tap to expand the panel.
 */
class OrbService : Service() {

    companion object {
        const val ACTION_START = "com.ultron.app.orb.START"
        const val ACTION_STOP = "com.ultron.app.orb.STOP"
        const val ACTION_STATE = "com.ultron.app.orb.STATE"
        const val EXTRA_STATE = "state"
        private const val CHANNEL_ID = "ultron_orb"
        private const val NOTIFICATION_ID = 42
        private const val ORB_DP = 64
        private const val PANEL_DP = 260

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
    }

    private lateinit var windowManager: WindowManager
    private var overlayParams: WindowManager.LayoutParams? = null
    private var root: LinearLayout? = null
    private var orb: TextView? = null
    private var panel: LinearLayout? = null
    private var statusText: TextView? = null
    private var expanded = false
    private var state = OrbState.IDLE
    private var pulse: ObjectAnimator? = null
    private var revert: Runnable? = null
    private val main = Handler(Looper.getMainLooper())
    private val dragSlop by lazy { ViewConfiguration.get(this).scaledTouchSlop }
    private val approvalWatcher by lazy { ApprovalWatcher(this) }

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
            .setContentText("Tap the orb for status and quick actions.")
            .setContentIntent(open)
            .addAction(0, "Hide orb", hide)
            .setOngoing(true)
            .build()

        if (Build.VERSION.SDK_INT >= 34) {
            startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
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

        val orbView = TextView(this).apply {
            text = "U"
            gravity = Gravity.CENTER
            setTextColor(Color.WHITE)
            textSize = 22f
            typeface = Typeface.DEFAULT_BOLD
            background = GradientDrawable().apply {
                shape = GradientDrawable.OVAL
                setColor(OrbState.IDLE.color)
            }
            setOnTouchListener(DragListener())
        }

        statusText = TextView(this).apply {
            setTextColor(Color.WHITE)
            textSize = 13f
        }

        val popupPanel = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(14), dp(12), dp(14), dp(12))
            background = GradientDrawable().apply {
                cornerRadius = dp(18).toFloat()
                setColor(0xF2111827.toInt())
            }
            visibility = View.GONE
            addView(statusText, widthMatch())
            addView(actionButton("Review approvals") { openApp() }, widthMatch())
            addView(actionButton("Open web chat") { openWeb() }, widthMatch())
            addView(actionButton("Hide orb") {
                OrbPrefs.setOrbEnabled(this@OrbService, false)
                stopSelf()
            }, widthMatch())
        }

        val container = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.START
            addView(orbView, LinearLayout.LayoutParams(dp(ORB_DP), dp(ORB_DP)))
            addView(popupPanel, LinearLayout.LayoutParams(dp(PANEL_DP), ViewGroup.LayoutParams.WRAP_CONTENT))
        }

        root = container
        orb = orbView
        panel = popupPanel
        windowManager.addView(container, params)
        approvalWatcher.start()
        applySide()
        setOrbState(if (OrbPrefs.isRegistered(this)) OrbState.IDLE else OrbState.LOCKED)
    }

    private fun widthMatch() = LinearLayout.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT,
        ViewGroup.LayoutParams.WRAP_CONTENT
    )

    private fun actionButton(label: String, onClick: () -> Unit) = Button(this).apply {
        text = label
        isAllCaps = false
        setOnClickListener { onClick() }
    }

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

    // ---- drag, snap, expand/collapse ----

    private inner class DragListener : View.OnTouchListener {
        private var startX = 0
        private var startY = 0
        private var touchX = 0f
        private var touchY = 0f
        private var moved = false

        override fun onTouch(v: View, e: MotionEvent): Boolean {
            val lp = overlayParams ?: return false
            when (e.actionMasked) {
                MotionEvent.ACTION_DOWN -> {
                    startX = lp.x
                    startY = lp.y
                    touchX = e.rawX
                    touchY = e.rawY
                    moved = false
                }
                MotionEvent.ACTION_MOVE -> {
                    val dx = e.rawX - touchX
                    val dy = e.rawY - touchY
                    if (!moved && (abs(dx) > dragSlop || abs(dy) > dragSlop)) moved = true
                    if (moved) {
                        lp.x = startX + dx.toInt()
                        lp.y = (startY + dy.toInt()).coerceIn(0, max(0, screenHeight() - dp(ORB_DP)))
                        root?.let { windowManager.updateViewLayout(it, lp) }
                    }
                }
                MotionEvent.ACTION_UP -> {
                    if (moved) snapToEdge() else toggle()
                }
                MotionEvent.ACTION_CANCEL -> moved = false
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
        pulse?.cancel()
        pulse = null
        view.animate().cancel()
        view.scaleX = 1f
        view.scaleY = 1f

        val bg = view.background as GradientDrawable
        val from = bg.color?.defaultColor ?: next.color
        ValueAnimator.ofObject(ArgbEvaluator(), from, next.color).apply {
            duration = 300L
            addUpdateListener { bg.setColor(it.animatedValue as Int) }
            start()
        }

        view.text = when (next) {
            OrbState.LOCKED -> "🔒"
            OrbState.APPROVED -> "✓"
            OrbState.REJECTED -> "✕"
            else -> "U"
        }

        when (next) {
            OrbState.LISTENING, OrbState.PROCESSING -> {
                pulse = ObjectAnimator.ofPropertyValuesHolder(
                    view,
                    PropertyValuesHolder.ofFloat(View.SCALE_X, 1f, 1.12f),
                    PropertyValuesHolder.ofFloat(View.SCALE_Y, 1f, 1.12f)
                ).apply {
                    duration = if (next == OrbState.LISTENING) 600L else 900L
                    repeatCount = ObjectAnimator.INFINITE
                    repeatMode = ObjectAnimator.REVERSE
                    start()
                }
            }
            OrbState.APPROVED, OrbState.REJECTED -> {
                view.animate().scaleX(1.25f).scaleY(1.25f).setDuration(150L).withEndAction {
                    view.animate().scaleX(1f).scaleY(1f).setDuration(200L).start()
                }.start()
                val back = Runnable {
                    setOrbState(if (OrbPrefs.isRegistered(this)) OrbState.IDLE else OrbState.LOCKED)
                }
                revert = back
                main.postDelayed(back, 2000L)
            }
            else -> if (next == OrbState.IDLE && OrbPrefs.orbAnimations(this)) startBreathing(view)
        }
        refreshStatus()
    }

    /** Slow breathing scale while the orb is idle, so it looks alive without drawing attention. */
    private fun startBreathing(view: View) {
        pulse = ObjectAnimator.ofPropertyValuesHolder(
            view,
            PropertyValuesHolder.ofFloat(View.SCALE_X, 1f, 1.06f),
            PropertyValuesHolder.ofFloat(View.SCALE_Y, 1f, 1.06f)
        ).apply {
            duration = 2200L
            repeatCount = ObjectAnimator.INFINITE
            repeatMode = ObjectAnimator.REVERSE
            interpolator = android.view.animation.AccelerateDecelerateInterpolator()
            start()
        }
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
        pulse?.cancel()
        revert?.let { main.removeCallbacks(it) }
        root?.let { runCatching { windowManager.removeView(it) } }
        root = null
        orb = null
        panel = null
        statusText = null
        super.onDestroy()
    }
}
