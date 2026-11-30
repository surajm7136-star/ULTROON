package com.ultron.app

import android.util.Base64
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.io.IOException
import java.security.Signature
import java.util.concurrent.TimeUnit

data class Approval(val id: String, val label: String)

/** HTTP calls to the Ultron web server. Call these off the main thread. */
object UltronApi {
    val server: String get() = BuildConfig.SERVER_URL

    private val json = "application/json; charset=utf-8".toMediaType()
    private val http = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(20, TimeUnit.SECONDS)
        .build()

    private fun post(path: String, body: JSONObject): JSONObject {
        val request = Request.Builder()
            .url(server.trimEnd('/') + path)
            .post(body.toString().toRequestBody(json))
            .build()
        http.newCall(request).execute().use { response ->
            val text = response.body?.string().orEmpty()
            val parsed = try {
                JSONObject(text)
            } catch (e: Exception) {
                JSONObject()
            }
            if (!response.isSuccessful) {
                throw IOException(parsed.optString("error").ifBlank { "Server error ${response.code}" })
            }
            return parsed
        }
    }

    /**
     * Sends one spoken command to Ultron's chat and returns the reply text.
     * Returns `approvals` in the JSON when an action is waiting for approval.
     */
    fun chat(passcode: String, message: String, memoriesJson: String, history: List<Pair<String, String>>): JSONObject {
        val body = JSONObject()
            .put("message", message)
            .put("passcode", passcode)
            .put("memories", org.json.JSONArray(memoriesJson))
            .put(
                "history",
                org.json.JSONArray().also { arr ->
                    history.forEach { (role, text) -> arr.put(JSONObject().put("role", role).put("text", text)) }
                }
            )
        return post("/api/chat", body)
    }

    /** Approves (`approve`) or cancels (`reject`) an action created in chat. Returns the result message. */
    fun decideChat(passcode: String, approvalId: String, tool: String, args: JSONObject?, decision: String): String {
        val body = JSONObject()
            .put("passcode", passcode)
            .put("approvalId", approvalId)
            .put("tool", tool)
            .put("decision", decision)
        if (args != null) body.put("args", args)
        return post("/api/approve", body).optString("message", "Done.")
    }

    /** Reads a reply aloud with a cloud voice. Returns MP3 bytes, or throws if the voice is unavailable. */
    fun speech(passcode: String, text: String, voiceId: String): ByteArray {
        val request = Request.Builder()
            .url(server.trimEnd('/') + "/api/tts")
            .post(
                JSONObject()
                    .put("text", text)
                    .put("passcode", passcode)
                    .put("voiceId", voiceId)
                    .toString()
                    .toRequestBody(json)
            )
            .build()
        http.newCall(request).execute().use { response ->
            if (!response.isSuccessful) throw IOException("Voice ${response.code}")
            return response.body?.bytes() ?: throw IOException("Empty audio")
        }
    }

    /** Signs a canonical message with an unlocked Keystore Signature. */
    fun sign(sig: Signature, message: String): String {
        sig.update(message.toByteArray(Charsets.UTF_8))
        return Base64.encodeToString(sig.sign(), Base64.NO_WRAP)
    }

    fun register(passcode: String, deviceId: String, publicKey: String, label: String) {
        post(
            "/api/device/register",
            JSONObject()
                .put("passcode", passcode)
                .put("deviceId", deviceId)
                .put("publicKey", publicKey)
                .put("label", label)
        )
    }

    fun pending(deviceId: String, timestamp: Long, signature: String): List<Approval> {
        val res = post(
            "/api/device/pending",
            JSONObject().put("deviceId", deviceId).put("timestamp", timestamp).put("signature", signature)
        )
        val arr = res.optJSONArray("approvals") ?: return emptyList()
        return List(arr.length()) { i ->
            val o = arr.getJSONObject(i)
            Approval(o.getString("id"), o.getString("label"))
        }
    }

    fun decide(deviceId: String, approvalId: String, decision: String, timestamp: Long, signature: String) {
        post(
            "/api/device/decide",
            JSONObject()
                .put("deviceId", deviceId)
                .put("approvalId", approvalId)
                .put("decision", decision)
                .put("timestamp", timestamp)
                .put("signature", signature)
        )
    }
}
