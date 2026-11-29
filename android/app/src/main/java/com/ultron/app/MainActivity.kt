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

    private val requestMedia =
        registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { /* web features degrade without them */ }

    private lateinit var content: FrameLayout
    private lateinit var nativePanel: ScrollView
    private lateinit var web: WebView
    private var showingWeb = false
    private lateinit var lockPanel: LinearLayout
    private lateinit var lockMessage: TextView
    private lateinit var status: TextView
    private lateinit var passcode: EditText
    private lateinit var approvalList: LinearLayout

    private var unlocked = false
    private var promptShowing = false
    private var approvals: List<Approval> = emptyList()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // Blocks screenshots and screen recording of approval details.
        window.setFlags(WindowManager.LayoutParams.FLAG_SECURE, WindowManager.LayoutParams.FLAG_SECURE)
        setContentView(buildUi())
    }

    override fun onResume() {
        super.onResume()
        if (::web.isInitialized) web.onResume()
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
        passcode = EditText(this).apply {
            hint = "Ultron passcode"
            setTextColor(Color.WHITE)
            setHintTextColor(0xFF8A94A6.toInt())
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
        }
        approvalList = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }

        val body = column(
            label("ULTRON", 26f, bold = true),
            button("Open Ultron") { showWeb(true) },
            status,
            label("Trusted device", 18f, bold = true),
            passcode,
            button("Register this device") { register() },
            label("Approvals", 18f, bold = true),
            button("Review pending approvals") { reviewApprovals() },
            approvalList,
            label("Floating orb", 18f, bold = true),
            button("Connect Google (opens browser)") {
                startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(UltronApi.server + "/api/google/login")))
            },
            button("Start floating orb") { startOrb() },
            button("Hide floating orb") {
                OrbPrefs.setOrbEnabled(this, false)
                OrbService.stop(this)
            },
            button("Open web chat") {
                startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(UltronApi.server)))
            }
        )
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
            gravity = Gravity.CENTER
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
        setTextColor(Color.WHITE)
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

    // ---- Ultron web UI (chat, voice, calendar, comments), loaded from your server ----

    @Suppress("SetJavaScriptEnabled")
    private fun buildWeb(): WebView = WebView(this).apply {
        settings.javaScriptEnabled = true
        settings.domStorageEnabled = true
        settings.mediaPlaybackRequiresUserGesture = false
        setBackgroundColor(bg)
        // Voice input: the page's speech API is backed by Android's recognizer. Exposed only to Ultron's own site.
        addJavascriptInterface(SpeechBridge(this@MainActivity, this), "UltronSpeech")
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

    private fun showWeb(on: Boolean) {
        showingWeb = on
        if (on) {
            val missing = arrayOf(android.Manifest.permission.RECORD_AUDIO, android.Manifest.permission.CAMERA)
                .filter { checkSelfPermission(it) != PackageManager.PERMISSION_GRANTED }
            if (missing.isNotEmpty()) requestMedia.launch(missing.toTypedArray())
            if (web.url == null) web.loadUrl(UltronApi.server)
        }
        web.visibility = if (on) View.VISIBLE else View.GONE
        nativePanel.visibility = if (on) View.GONE else View.VISIBLE
    }

    @Suppress("DEPRECATION")
    override fun onBackPressed() {
        if (showingWeb) showWeb(false) else super.onBackPressed()
    }

    // ---- registration ----

    private fun register() {
        val code = passcode.text.toString().trim()
        if (code.isEmpty()) {
            status.text = "Enter your Ultron passcode first."
            return
        }
        val deviceId = OrbPrefs.deviceId(this)
        val model = Build.MODEL
        io.execute {
            try {
                DeviceKeys.generate() // needs a screen lock or enrolled biometric
                UltronApi.register(code, deviceId, DeviceKeys.publicKeyBase64(), model)
                OrbPrefs.setRegistered(this, true)
                ui {
                    passcode.setText("")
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
}
