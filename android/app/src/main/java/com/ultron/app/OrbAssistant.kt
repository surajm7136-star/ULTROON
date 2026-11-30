package com.ultron.app

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.media.AudioAttributes
import android.media.MediaPlayer
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import java.io.File
import java.util.Locale
import java.util.concurrent.Executors

/**
 * Lets the floating orb hear a command and answer it without opening the app.
 *
 * One tap listens. Tapping while Ultron is listening ends the command early. Tapping while
 * Ultron is answering stops it. Replies use the voice chosen in Settings: a cloud voice when
 * one is set (falling back to the phone's voice), or the phone's voice.
 *
 * Everything here runs inside the orb service, so it keeps working over other apps.
 * All state is touched on the main thread; network calls run on a worker thread.
 */
class OrbAssistant(private val ctx: Context, private val listener: Listener) {

    interface Listener {
        fun onStateChanged(state: OrbState)
        fun onHeard(text: String)
        fun onReply(text: String)
        fun onMessage(text: String)
    }

    private val main = Handler(Looper.getMainLooper())
    private val worker = Executors.newSingleThreadExecutor()
    private var recognizer: SpeechRecognizer? = null
    private var listening = false
    private var busy = false
    private var generation = 0
    private var tts: TextToSpeech? = null
    private var ttsReady = false
    private val ttsWaiters = ArrayList<() -> Unit>()
    private var player: MediaPlayer? = null
    private val history = ArrayList<Pair<String, String>>()
    private var answerHandler: ((String) -> Unit)? = null
    private var afterSpeech: (() -> Unit)? = null

    fun hasMicPermission() =
        ctx.checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED

    /**
     * Handles one tap. Returns false when the microphone is not allowed, so the caller can
     * ask for it. Main thread only.
     */
    fun tap(): Boolean {
        if (!hasMicPermission()) return false
        when {
            listening -> recognizer?.stopListening()
            busy -> stopAnswering()
            else -> startListening()
        }
        return true
    }

    private fun startListening() {
        silence()
        if (!SpeechRecognizer.isRecognitionAvailable(ctx)) {
            listener.onMessage("Speech recognition isn't available on this phone.")
            return
        }
        recognizer?.destroy()
        val rec = SpeechRecognizer.createSpeechRecognizer(ctx)
        recognizer = rec
        rec.setRecognitionListener(object : RecognitionListener {
            override fun onReadyForSpeech(params: Bundle?) {
                listener.onStateChanged(OrbState.LISTENING)
                listener.onMessage("Listening…")
            }

            override fun onPartialResults(partialResults: Bundle?) {
                val text = bestOf(partialResults)
                if (text.isNotEmpty()) listener.onHeard(text)
            }

            override fun onResults(results: Bundle?) {
                finishListening()
                val text = bestOf(results)
                val handler = answerHandler
                answerHandler = null
                if (text.isEmpty()) {
                    if (handler == null) listener.onMessage("I didn't catch that. Tap the orb and try again.")
                    idle()
                } else {
                    listener.onHeard(text)
                    if (handler != null) {
                        busy = false
                        handler(text)
                    } else {
                        ask(text)
                    }
                }
            }

            override fun onError(error: Int) {
                finishListening()
                answerHandler = null
                listener.onMessage(errorText(error))
                idle()
            }

            override fun onBeginningOfSpeech() {}
            override fun onEndOfSpeech() {}
            override fun onRmsChanged(rmsdB: Float) {}
            override fun onBufferReceived(buffer: ByteArray?) {}
            override fun onEvent(eventType: Int, params: Bundle?) {}
        })
        listening = true
        val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE, "en-IN")
            .putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
            .putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 3)
            .putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, ctx.packageName)
        rec.startListening(intent)
    }

    private fun finishListening() {
        listening = false
        main.post {
            recognizer?.destroy()
            recognizer = null
        }
    }

    /** Sends the command to Ultron's chat, then speaks the reply. */
    private fun ask(text: String) {
        val word = text.trim().lowercase().trimEnd('.', '!', '?')
        if (word == "stop" || word == "be quiet" || word == "silence") {
            stopAnswering()
            listener.onMessage("Stopped.")
            idle()
            return
        }
        val passcode = OrbPrefs.assistPasscode(ctx)
        if (passcode.isBlank()) {
            listener.onMessage("Open Ultron once and enter your passcode in Settings.")
            idle()
            return
        }
        busy = true
        val gen = ++generation
        val memories = OrbPrefs.assistMemories(ctx)
        val past = history.toList()
        listener.onStateChanged(OrbState.PROCESSING)
        listener.onMessage("Thinking…")
        worker.execute {
            try {
                val res = UltronApi.chat(passcode, text, memories, past)
                val reply = res.optString("reply").ifBlank { "I have no answer for that." }
                val actions = res.optJSONArray("actions")?.length() ?: 0
                main.post {
                    if (gen != generation) return@post
                    history.add("user" to text)
                    history.add("model" to reply)
                    while (history.size > 40) history.removeAt(0)
                    listener.onReply(reply)
                    if (actions > 0) listener.onMessage("Phone actions are not on the orb yet. Ask Ultron in the app to run them.")
                    speak(reply, gen)
                }
            } catch (e: Exception) {
                main.post {
                    if (gen == generation) {
                        listener.onMessage("Could not reach Ultron: ${e.message ?: "network error"}")
                        idle()
                    }
                }
            }
        }
    }

    private fun speak(text: String, gen: Int) {
        val say = cleanForSpeech(text)
        if (say.isEmpty()) {
            idle()
            return
        }
        val kind = OrbPrefs.assistVoiceKind(ctx)
        if (kind == "phone") {
            speakPhone(say, gen)
            return
        }
        val passcode = OrbPrefs.assistPasscode(ctx)
        val voiceId = if (kind == "cloud") OrbPrefs.assistVoiceId(ctx) else ""
        worker.execute {
            val audio = try {
                UltronApi.speech(passcode, say, voiceId)
            } catch (e: Exception) {
                null
            }
            main.post {
                if (gen != generation) return@post
                if (audio != null) playMp3(audio, say, gen) else speakPhone(say, gen)
            }
        }
    }

    private fun playMp3(audio: ByteArray, say: String, gen: Int) {
        try {
            val file = File(ctx.cacheDir, "orb_reply.mp3")
            file.writeBytes(audio)
            releasePlayer()
            val mp = MediaPlayer()
            player = mp
            mp.setAudioAttributes(
                AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_ASSISTANT)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                    .build()
            )
            mp.setDataSource(file.absolutePath)
            mp.setOnCompletionListener { if (gen == generation) idle() }
            mp.setOnErrorListener { _, _, _ ->
                if (gen == generation) speakPhone(say, gen)
                true
            }
            mp.prepare()
            listener.onStateChanged(OrbState.PROCESSING)
            mp.start()
        } catch (e: Exception) {
            speakPhone(say, gen)
        }
    }

    /** The phone's own voice: the one chosen in Settings, or the default English voice. */
    private fun speakPhone(say: String, gen: Int) {
        ensureTts {
            if (gen != generation) return@ensureTts
            val engine = tts
            if (engine == null) {
                idle()
                return@ensureTts
            }
            val name = OrbPrefs.phoneVoice(ctx)
            val chosen = if (name.isNotEmpty()) engine.voices?.firstOrNull { it.name == name } else null
            if (chosen != null) {
                engine.setVoice(chosen)
            } else {
                val indian = Locale("en", "IN")
                engine.setLanguage(
                    if (engine.isLanguageAvailable(indian) >= TextToSpeech.LANG_AVAILABLE) indian else Locale.US
                )
            }
            engine.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
                override fun onStart(utteranceId: String?) {}
                override fun onDone(utteranceId: String?) {
                    main.post { if (gen == generation) idle() }
                }
                override fun onError(utteranceId: String?) {
                    main.post { if (gen == generation) idle() }
                }
            })
            listener.onStateChanged(OrbState.PROCESSING)
            engine.speak(say, TextToSpeech.QUEUE_FLUSH, null, "orb-$gen")
        }
    }

    /** Runs [then] once the phone's speech engine is ready. Main thread only. */
    private fun ensureTts(then: () -> Unit) {
        if (ttsReady && tts != null) {
            then()
            return
        }
        ttsWaiters.add(then)
        if (tts != null) return
        tts = TextToSpeech(ctx) { status ->
            ttsReady = status == TextToSpeech.SUCCESS
            if (!ttsReady) {
                tts?.shutdown()
                tts = null
            }
            val waiters = ArrayList(ttsWaiters)
            ttsWaiters.clear()
            waiters.forEach { it() }
        }
    }

    /** Stops speech and any reply on its way. Keeps a pending question. */
    private fun silence() {
        generation++
        releasePlayer()
        tts?.stop()
        busy = false
    }

    /** Stops speech and drops any reply or pending question. */
    fun stopAnswering() {
        silence()
        afterSpeech = null
        answerHandler = null
    }

    /** Speaks [text] now, replacing anything being said. */
    fun speakNow(text: String) {
        stopAnswering()
        busy = true
        speak(text, ++generation)
    }

    /**
     * Speaks [question], then listens once for the owner's answer and passes it to [onAnswer].
     * Used for the unlock greeting. Works even when the phone has no answer to give.
     */
    fun askQuestion(question: String, onAnswer: (String) -> Unit) {
        speakNow(question)
        if (!hasMicPermission()) return
        answerHandler = onAnswer
        afterSpeech = { startListening() }
    }

    private fun idle() {
        busy = false
        val next = afterSpeech
        afterSpeech = null
        if (next != null) {
            next()
            return
        }
        listener.onStateChanged(OrbState.IDLE)
    }

    private fun releasePlayer() {
        player?.let {
            runCatching { it.stop() }
            it.release()
        }
        player = null
    }

    /** Call when the orb stops. */
    fun release() {
        stopAnswering()
        listening = false
        recognizer?.destroy()
        recognizer = null
        tts?.shutdown()
        tts = null
        ttsReady = false
        worker.shutdownNow()
    }

    private fun bestOf(b: Bundle?): String {
        if (b == null) return ""
        val list = b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION) ?: return ""
        val scores = b.getFloatArray(SpeechRecognizer.CONFIDENCE_SCORES)
        if (scores == null || scores.size != list.size) return list.firstOrNull()?.trim() ?: ""
        var best = 0
        for (i in scores.indices) if (scores[i] > scores[best]) best = i
        return list[best].trim()
    }

    private fun errorText(error: Int) = when (error) {
        SpeechRecognizer.ERROR_NO_MATCH -> "I didn't catch that. Tap the orb and try again."
        SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> "No speech heard. Tap the orb and try again."
        SpeechRecognizer.ERROR_NETWORK, SpeechRecognizer.ERROR_NETWORK_TIMEOUT ->
            "Speech service unreachable. Check your connection."
        SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> "Microphone permission is needed."
        SpeechRecognizer.ERROR_RECOGNIZER_BUSY -> "Microphone is busy. Try again."
        else -> "Voice input stopped. Try again."
    }

    /** Makes a reply sound natural when spoken: no markdown, links or code. */
    private fun cleanForSpeech(t: String): String = t
        .replace(Regex("```[\\s\\S]*?```"), " ")
        .replace(Regex("\\[([^\\]]+)\\]\\([^)]*\\)"), "$1")
        .replace(Regex("https?://\\S+"), "")
        .replace(Regex("[*_`#>]+"), " ")
        .replace(Regex("\\s+"), " ")
        .trim()
        .take(800)
}
