package com.ultron.app

import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.graphics.Typeface
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.security.keystore.KeyPermanentlyInvalidatedException
import android.text.InputType
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.widget.Button
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.ImageView
import android.graphics.drawable.GradientDrawable
import androidx.appcompat.widget.SwitchCompat
import android.webkit.PermissionRequest
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.biometric.BiometricPrompt
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import java.security.Signature
import java.util.concurrent.Executors

/**
 * Main screen. It is locked behind biometrics every time the app returns from the background.
 * Sensitive approvals each need a fresh biometric confirmation bound to a Keystore key.
 */
class MainActivity : AppCompatActivity() {

    private val io = Executors.newSingleThreadExecutor()
    private val notificationPermission =
        registerForActivityResult(ActivityResultContracts.RequestPermission()) { /* the orb works without it */ }

    private val bg = 0xFF060912.toInt()
    private val MUTED = 0xFF8A94A6.toInt()
    private lateinit var orbSwitch: SwitchCompat

    private val requestMedia =
        registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { /* web features degrade without them */ }

    private lateinit var content: FrameLayout
    private lateinit var nativePanel: ScrollView
    private lateinit var web: WebView
    private var showingWeb = false
    private var currentTab = 1
    private lateinit var lockPanel: LinearLayout
    private lateinit var lockMessage: TextView
    private lateinit var status: TextView
    private lateinit var approvalList: LinearLayout

    private var unlocked = false
    // Set when the floating orb was tapped: start listening once the app is unlocked and showing.
    private var pendingWake = false
    private var promptShowing = false
    private var approvals: List<Approval> = emptyList()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // Blocks screenshots and screen recording of approval details.
        window.setFlags(WindowManager.LayoutParams.FLAG_SECURE, WindowManager.LayoutParams.FLAG_SECURE)
        setContentView(buildUi())
        pendingWake = intent?.getBooleanExtra(OrbService.WAKE_EXTRA, false) == true
        handleSignIn(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handleSignIn(intent)
        if (intent.getBooleanExtra(OrbService.WAKE_EXTRA, false)) {
            pendingWake = true
            if (unlocked) wakeWeb()
        }
    }

    /** Tells the web page to start listening, as if the mic button was tapped. */
    private fun wakeWeb() {
        pendingWake = false
        if (!::web.isInitialized) return
        web.postDelayed({ web.evaluateJavascript("window.__ultronListen && window.__ultronListen()", null) }, 700L)
    }

    override fun onResume() {
        super.onResume()
        if (::web.isInitialized) web.onResume()
        if (::orbSwitch.isInitialized) syncOrbSwitch()
        if (!unlocked) requireUnlock()
    }

    override fun onStop() {
        super.onStop()
        if (::web.isInitialized) web.onPause()
        unlocked = false
        showLock("Locked. Unlock to continue.")
    }

    private fun ui(block: () -> Unit) = runOnUiThread { block() }

    private fun dp(v: Int) = (v * resources.displayMetrics.density).toInt()

    // ---- lock and unlock ----

    private fun requireUnlock() {
        if (promptShowing) return
        if (!BiometricAuth.canUse(this)) {
            showLock("Set up fingerprint or face unlock in Android Settings to use Ultron.")
            return
        }
        promptShowing = true
        BiometricAuth.prompt(
            this,
            "Unlock Ultron",
            "Confirm it's you to open the app",
            null,
            onOk = {
                promptShowing = false
                unlocked = true
                OrbPrefs.setLastUnlock(this, System.currentTimeMillis())
                showContent()
            },
            onFail = { msg ->
                promptShowing = false
                showLock("Not unlocked: $msg")
            }
        )
    }

    private fun showLock(message: String) {
        lockMessage.text = message
        lockPanel.visibility = View.VISIBLE
        content.visibility = View.GONE
    }

    private fun showContent() {
        lockPanel.visibility = View.GONE
        content.visibility = View.VISIBLE
        refreshStatus()
        ensureOrbRunning()
        showWeb(true)
        if (pendingWake) wakeWeb()
    }

    private fun ensureOrbRunning() {
        if (OrbPrefs.isOrbEnabled(this) && Settings.canDrawOverlays(this)) {
            try {
                OrbService.start(this)
            } catch (e: Exception) {
                // Android may refuse a background start. The orb comes back the next time the app opens.
            }
        }
    }

    // ---- UI construction ----

    private fun buildUi(): View {
        status = label("", 14f)
        approvalList = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }

        val body = buildSettings()
        nativePanel = ScrollView(this).apply { addView(body) }
        web = buildWeb()
        web.visibility = View.GONE
        content = FrameLayout(this).apply {
            addView(nativePanel, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
            addView(web, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
            visibility = View.GONE
        }

        lockMessage = label("", 16f)
        lockPanel = column(lockMessage, button("Unlock") { requireUnlock() }).apply {
            gravity = android.view.Gravity.CENTER
        }

        val full = ViewGroup.LayoutParams.MATCH_PARENT
        return FrameLayout(this).apply {
            setBackgroundColor(bg)
            addView(content, FrameLayout.LayoutParams(full, full))
            addView(lockPanel, FrameLayout.LayoutParams(full, full))
        }
    }

    private fun label(s: String, size: Float, bold: Boolean = false) = TextView(this).apply {
        text = s
        textSize = size
    // patched unresolved setTextColor: setTextColor(Color.WHITE)
        if (bold) typeface = Typeface.DEFAULT_BOLD
    }

    private fun button(label: String, onClick: () -> Unit) = Button(this).apply {
        text = label
        isAllCaps = false
        setOnClickListener { onClick() }
    }

    private fun column(vararg views: View) = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        setPadding(dp(20), dp(24), dp(20), dp(24))
        views.forEach { v ->
            addView(
                v,
                LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)
                    .apply { topMargin = dp(10) }
            )
        }
    }

    private fun weighted() = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)

    // ---- settings screen ----

    private fun buildSettings(): LinearLayout {
        val body = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(18), dp(28), dp(18), dp(28))
        }
        fun add(v: View) = body.addView(
            v,
            LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)
                .apply { bottomMargin = dp(14) }
        )

        add(header())
        add(card(status))
        add(card(section("Chat"), primaryButton("Open Ultron chat") { showWeb(true) }))
        add(card(section("Floating orb"), orbRow()))
        add(
            card(
                section("Google account"),
                hint("Connect Calendar and YouTube. Sign-in opens in your browser."),
                primaryButton("Connect Google") { openGoogleLogin() }
            )
        )
        add(
            card(
                section("Security"),
                hint("Sign in with Google first, then register this phone. Each approval then needs your fingerprint or face."),
                primaryButton("Register this device") { register() }
            )
        )
        add(card(section("Approvals"), primaryButton("Review pending approvals") { reviewApprovals() }, approvalList))
        add(hint("Ultron 1.1.0").apply { gravity = android.view.Gravity.CENTER })
        return body
    }

    private fun header() = LinearLayout(this).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = android.view.Gravity.CENTER_VERTICAL
        addView(
            ImageView(this@MainActivity).apply { setImageResource(R.drawable.ultron_logo) },
            LinearLayout.LayoutParams(dp(64), dp(64))
        )
        addView(
            LinearLayout(this@MainActivity).apply {
                orientation = LinearLayout.VERTICAL
                setPadding(dp(14), 0, 0, 0)
                addView(label("Ultron", 26f, bold = true))
                addView(hint("Your personal AI assistant"))
            },
            LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
        )
    }

    private fun card(vararg views: View) = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        background = GradientDrawable().apply {
            cornerRadius = dp(16).toFloat()
            setColor(0xFF111827.toInt())
        }
        setPadding(dp(16), dp(14), dp(16), dp(16))
        views.forEach { v ->
            addView(
                v,
                LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)
                    .apply { topMargin = dp(10) }
            )
        }
    }

    // patched unresolved setTextColor: private fun section(title: String) = label(title.uppercase(), 12f, bold = true).apply { setTextColor(MUTED) }

    // patched unresolved setTextColor: private fun hint(text: String) = label(text, 13f).apply { setTextColor(MUTED) }

    private fun primaryButton(text: String, onClick: () -> Unit) = button(text, onClick).apply {
        background = GradientDrawable().apply {
            cornerRadius = dp(12).toFloat()
            setColor(0xFF4F8CFF.toInt())
        }
    // patched unresolved setTextColor: setTextColor(Color.WHITE)
    }

    private fun orbRow() = LinearLayout(this).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = android.view.Gravity.CENTER_VERTICAL
        addView(
            LinearLayout(this@MainActivity).apply {
                orientation = LinearLayout.VERTICAL
                addView(label("Show floating orb", 16f, bold = true))
                addView(hint("A draggable assistant over other apps"))
            },
            LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
        )
        orbSwitch = SwitchCompat(this@MainActivity).apply {
            isChecked = OrbPrefs.isOrbEnabled(this@MainActivity) && Settings.canDrawOverlays(this@MainActivity)
            setOnCheckedChangeListener { _, on -> setOrb(on) }
        }
        addView(orbSwitch)
    }

    private fun setOrb(on: Boolean) {
        if (on) {
            startOrb()
        } else {
            OrbPrefs.setOrbEnabled(this, false)
            OrbService.stop(this)
        }
    }

    /** Keeps the orb switch in step with the real state, e.g. after the overlay permission is granted. */
    private fun syncOrbSwitch() {
        val on = OrbPrefs.isOrbEnabled(this) && Settings.canDrawOverlays(this)
        if (orbSwitch.isChecked != on) orbSwitch.isChecked = on
    }

    /** Opens Google sign-in in the browser. ?app=1 makes the finished sign-in hand a code back to the app. */
    private fun openGoogleLogin() {
        startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(UltronApi.server + "/api/google/login?app=1")))
    }

    /**
     * Finishes a Google sign-in started from the app. The browser returns ultron://signin?code=...
     * and the WebView exchanges the one-time code for a signed-in session.
     */
    private fun handleSignIn(intent: Intent?) {
        val data = intent?.data ?: return
        if (data.scheme != "ultron" || data.host != "signin") return
        val code = data.getQueryParameter("code") ?: return
        if (::web.isInitialized) web.loadUrl(UltronApi.server + "/api/auth/handoff?code=" + Uri.encode(code))
    }

    // ---- Ultron web UI (chat, voice, calendar, comments), loaded from your server ----

    @Suppress("SetJavaScriptEnabled")
    private fun buildWeb(): WebView {
        // The sign-in session is a cookie: the WebView must keep it.
        android.webkit.CookieManager.getInstance().setAcceptCookie(true)
        return buildWebView()
    }

    private fun buildWebView(): WebView = WebView(this).apply {
        settings.javaScriptEnabled = true
        settings.domStorageEnabled = true
        settings.mediaPlaybackRequiresUserGesture = false
        setBackgroundColor(bg)
        // Voice input: the page's speech API is backed by Android's recognizer. Exposed only to Ultron's own site.
        addJavascriptInterface(SpeechBridge(this@MainActivity, this), "UltronSpeech")
        addJavascriptInterface(NativeSettings(this@MainActivity), "UltronNative")
        val server = Uri.parse(UltronApi.server)
        if (WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
            WebViewCompat.addDocumentStartJavaScript(this, SpeechBridge.POLYFILL, setOf("${server.scheme}://${server.host}"))
        }
        webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                val url = request.url
                val scheme = url.scheme.orEmpty()
                if (scheme == "http" || scheme == "https") {
                    // Stay inside Ultron's own site. Other sites open in the browser.
                    // Google sign-in must run in the browser (Google blocks sign-in inside WebViews).
                    val googleLogin = url.path.orEmpty().startsWith("/api/google/login")
                    if (url.host == Uri.parse(UltronApi.server).host && !googleLogin) return false
                    startActivity(Intent(Intent.ACTION_VIEW, url))
                    return true
                }
                // intent:, tel:, sms: and similar links open the matching phone app.
                return try {
                    startActivity(Intent.parseUri(url.toString(), Intent.URI_INTENT_SCHEME))
                    true
                } catch (e: Exception) {
                    true
                }
            }
        }
        webChromeClient = object : WebChromeClient() {
            override fun onPermissionRequest(request: PermissionRequest) {
                // Grant only the camera/microphone the app already has permission for.
                val grantable = request.resources.filter { res ->
                    val perm = when (res) {
                        PermissionRequest.RESOURCE_AUDIO_CAPTURE -> android.Manifest.permission.RECORD_AUDIO
                        PermissionRequest.RESOURCE_VIDEO_CAPTURE -> android.Manifest.permission.CAMERA
                        else -> null
                    }
                    perm != null && checkSelfPermission(perm) == PackageManager.PERMISSION_GRANTED
                }
                if (grantable.isEmpty()) request.deny() else request.grant(grantable.toTypedArray())
            }
        }
    }

    /** Tabs: 0 = Chat (web UI), 1 = Approvals, 2 = Settings. */
    private fun showTab(index: Int) {
        currentTab = index
        showingWeb = index == 0
        if (index == 0) {
            val missing = arrayOf(android.Manifest.permission.RECORD_AUDIO, android.Manifest.permission.CAMERA)
                .filter { checkSelfPermission(it) != PackageManager.PERMISSION_GRANTED }
            if (missing.isNotEmpty()) requestMedia.launch(missing.toTypedArray())
            if (web.url == null) web.loadUrl(UltronApi.server)
        }
        web.visibility = if (index == 0) View.VISIBLE else View.GONE
        nativePanel.visibility = if (index == 1) View.VISIBLE else View.GONE
        currentTab = index
        // The status line lives in whichever panel is showing.
        (status.parent as? ViewGroup)?.removeView(status)
    }

    private fun showWeb(on: Boolean) = showTab(if (on) 0 else 1)

    @Suppress("DEPRECATION")
    override fun onBackPressed() {
        if (currentTab != 1) showTab(1) else super.onBackPressed()
    }

    // ---- registration ----

    private fun register() {
        val token = OrbPrefs.assistToken(this)
        if (token.isBlank()) {
            status.text = "Sign in with Google first (Connect Google above), then register."
            return
        }
        val deviceId = OrbPrefs.deviceId(this)
        val model = Build.MODEL
        io.execute {
            try {
                DeviceKeys.generate() // needs a screen lock or enrolled biometric
                UltronApi.register(token, deviceId, DeviceKeys.publicKeyBase64(), model)
                OrbPrefs.setRegistered(this, true)
                ui {
                    status.text = "Device registered. Unlock to review approvals."
                    refreshStatus()
                }
            } catch (e: Exception) {
                ui { status.text = "Registration failed: ${e.message}" }
            }
        }
    }

    // ---- approvals ----

    private fun reviewApprovals() {
        if (!OrbPrefs.isRegistered(this)) {
            status.text = "Register this device first."
            return
        }
        if (!BiometricAuth.canUse(this)) {
            status.text = "Biometric unlock is not set up on this phone."
            return
        }
        val sig = try {
            DeviceKeys.signatureForPrompt()
        } catch (e: Exception) {
            reportKeyProblem(e)
            return
        }
        BiometricAuth.prompt(
            this,
            "Load pending approvals",
            "Confirm it's you",
            BiometricPrompt.CryptoObject(sig),
            onOk = { result ->
                val signed = result.cryptoObject?.signature
                if (signed != null) {
                    fetchPending(signed)
                } else {
                    status.text = "Could not sign the request."
                }
            },
            onFail = { msg -> status.text = "Not confirmed: $msg" }
        )
    }

    private fun fetchPending(signed: Signature) {
        val deviceId = OrbPrefs.deviceId(this)
        val ts = System.currentTimeMillis()
        val signature = try {
            UltronApi.sign(signed, "list|$deviceId|$ts")
        } catch (e: Exception) {
            status.text = "Signing failed: ${e.message}"
            return
        }
        status.text = "Loading approvals..."
        io.execute {
            try {
                val list = UltronApi.pending(deviceId, ts, signature)
                ui {
                    showApprovals(list)
                    status.text = "${list.size} pending."
                }
            } catch (e: Exception) {
                ui { status.text = "Could not load approvals: ${e.message}" }
            }
        }
    }

    private fun showApprovals(list: List<Approval>) {
        approvals = list
        OrbPrefs.setPendingCount(this, list.size)
        approvalList.removeAllViews()
        if (list.isEmpty()) {
            approvalList.addView(label("Nothing is waiting for approval.", 14f))
            return
        }
        list.forEach { item ->
            val buttons = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                addView(button("Approve") { decide(item, "approve") }, weighted())
                addView(button("Reject") { decide(item, "reject") }, weighted())
            }
            approvalList.addView(column(label(item.label, 15f), buttons))
        }
    }

    /** Each decision needs its own biometric confirmation. The exact action text is shown in the prompt. */
    private fun decide(item: Approval, decision: String) {
        val sig = try {
            DeviceKeys.signatureForPrompt()
        } catch (e: Exception) {
            reportKeyProblem(e)
            return
        }
        val verb = if (decision == "approve") "Approve" else "Reject"
        BiometricAuth.prompt(
            this,
            "$verb this action?",
            item.label,
            BiometricPrompt.CryptoObject(sig),
            onOk = { result ->
                val signed = result.cryptoObject?.signature
                if (signed != null) {
                    sendDecision(item, decision, signed)
                } else {
                    status.text = "Could not sign the decision."
                }
            },
            onFail = { msg -> status.text = "Not confirmed: $msg" }
        )
    }

    private fun sendDecision(item: Approval, decision: String, signed: Signature) {
        val deviceId = OrbPrefs.deviceId(this)
        val ts = System.currentTimeMillis()
        val signature = try {
            UltronApi.sign(signed, "decide|$deviceId|${item.id}|$decision|$ts")
        } catch (e: Exception) {
            status.text = "Signing failed: ${e.message}"
            return
        }
        OrbService.setState(this, OrbState.PROCESSING)
        io.execute {
            try {
                UltronApi.decide(deviceId, item.id, decision, ts, signature)
                ui {
                    val approved = decision == "approve"
                    OrbService.setState(this, if (approved) OrbState.APPROVED else OrbState.REJECTED)
                    showApprovals(approvals.filterNot { it.id == item.id })
                    status.text = if (approved) "Approved and recorded." else "Rejected and recorded."
                }
            } catch (e: Exception) {
                ui {
                    OrbService.setState(this, OrbState.IDLE)
                    status.text = "Decision failed: ${e.message}"
                }
            }
        }
    }

    // ---- orb ----

    /** Called from the web Settings screen (through `UltronNative`). Runs on the UI thread. */
    fun setOrbFromWeb(on: Boolean) = runOnUiThread {
        setOrb(on)
        if (::orbSwitch.isInitialized) syncOrbSwitch()
    }

    /** Called from the web Settings screen. Google blocks sign-in inside the app, so this opens the browser. */
    fun openGoogleFromWeb() = runOnUiThread { openGoogleLogin() }

    private fun startOrb() {
        if (!Settings.canDrawOverlays(this)) {
            status.text = "Allow 'Display over other apps' for Ultron, then tap Start floating orb again."
            startActivity(Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:$packageName")))
            return
        }
        if (Build.VERSION.SDK_INT >= 33 &&
            checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) {
            notificationPermission.launch(android.Manifest.permission.POST_NOTIFICATIONS)
        }
        OrbPrefs.setOrbEnabled(this, true)
        OrbService.start(this)
        status.text = "Floating orb started."
    }

    // ---- status and errors ----

    private fun refreshStatus() {
        status.text = buildString {
            append(if (OrbPrefs.isRegistered(this@MainActivity)) "Device: registered\n" else "Device: not registered\n")
            append("Last unlock: ").append(OrbPrefs.lastUnlockText(this@MainActivity)).append('\n')
            append("Pending approvals (last check): ").append(OrbPrefs.pendingCount(this@MainActivity))
        }
    }

    private fun reportKeyProblem(e: Exception) {
        if (e is KeyPermanentlyInvalidatedException) {
            OrbPrefs.setRegistered(this, false)
            status.text = "Fingerprint or face changed, so this device key was revoked. Register this device again."
        } else {
            status.text = "Device key unavailable: ${e.message}"
        }
    }

    private fun hint(s: String): android.widget.TextView = android.widget.TextView(this).apply {
        text = s
        textSize = 12f
        setTextColor(0xFF8B9BB4.toInt())
    }

    private fun section(title: String): android.widget.TextView = android.widget.TextView(this).apply {
        text = title
        textSize = 16f
        setTypeface(typeface, android.graphics.Typeface.BOLD)
        setTextColor(0xFFFFFFFF.toInt())
    }

}
