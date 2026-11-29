package com.ultron.app

import android.content.Context
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricPrompt
import androidx.core.content.ContextCompat
import androidx.fragment.app.FragmentActivity

/** Thin wrapper around BiometricPrompt that only allows strong (fingerprint/face) auth. */
object BiometricAuth {
    private const val AUTH = BiometricManager.Authenticators.BIOMETRIC_STRONG

    fun canUse(c: Context): Boolean =
        BiometricManager.from(c).canAuthenticate(AUTH) == BiometricManager.BIOMETRIC_SUCCESS

    /**
     * Shows the system biometric sheet. Pass a CryptoObject to bind the
     * result to a Keystore key; the result then carries the unlocked Signature.
     */
    fun prompt(
        activity: FragmentActivity,
        title: String,
        subtitle: String,
        crypto: BiometricPrompt.CryptoObject?,
        onOk: (BiometricPrompt.AuthenticationResult) -> Unit,
        onFail: (String) -> Unit
    ) {
        val callback = object : BiometricPrompt.AuthenticationCallback() {
            override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
                onOk(result)
            }

            override fun onAuthenticationError(errorCode: Int, errString: CharSequence) {
                onFail(errString.toString())
            }
        }

        val prompt = BiometricPrompt(activity, ContextCompat.getMainExecutor(activity), callback)
        val info = BiometricPrompt.PromptInfo.Builder()
            .setTitle(title)
            .setSubtitle(subtitle)
            .setAllowedAuthenticators(AUTH)
            .setNegativeButtonText("Cancel")
            .build()

        if (crypto == null) prompt.authenticate(info) else prompt.authenticate(info, crypto)
    }
}
