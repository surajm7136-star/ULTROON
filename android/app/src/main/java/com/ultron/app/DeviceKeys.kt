package com.ultron.app

import android.os.Build
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.security.KeyPairGenerator
import java.security.KeyStore
import java.security.PrivateKey
import java.security.Signature
import java.security.spec.ECGenParameterSpec

/**
 * Hardware-backed P-256 device key. Every signature requires a fresh
 * biometric check, enforced by the Keystore through BiometricPrompt.CryptoObject.
 */
object DeviceKeys {
    private const val ALIAS = "ultron_device_signing_key"

    private fun keyStore(): KeyStore =
        KeyStore.getInstance("AndroidKeyStore").apply { load(null) }

    /** Creates a new key, replacing any previous one. Needs a screen lock or enrolled biometric. */
    fun generate() {
        val ks = keyStore()
        if (ks.containsAlias(ALIAS)) ks.deleteEntry(ALIAS)

        val builder = KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_SIGN)
            .setAlgorithmParameterSpec(ECGenParameterSpec("secp256r1"))
            .setDigests(KeyProperties.DIGEST_SHA256)
            .setUserAuthenticationRequired(true)
            .setInvalidatedByBiometricEnrollment(true)

        if (Build.VERSION.SDK_INT >= 30) {
            builder.setUserAuthenticationParameters(0, KeyProperties.AUTH_BIOMETRIC_STRONG)
        } else {
            @Suppress("DEPRECATION")
            builder.setUserAuthenticationValidityDurationSeconds(-1)
        }

        KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_EC, "AndroidKeyStore").run {
            initialize(builder.build())
            generateKeyPair()
        }
    }

    /** A Signature primed with the private key, for use as a BiometricPrompt CryptoObject. */
    fun signatureForPrompt(): Signature {
        val key = keyStore().getKey(ALIAS, null) as? PrivateKey
            ?: throw IllegalStateException("This device is not registered yet.")
        return Signature.getInstance("SHA256withECDSA").apply { initSign(key) }
    }

    /** Base64 X.509 public key, sent to the server at registration. */
    fun publicKeyBase64(): String {
        val cert = keyStore().getCertificate(ALIAS)
            ?: throw IllegalStateException("This device is not registered yet.")
        return Base64.encodeToString(cert.publicKey.encoded, Base64.NO_WRAP)
    }
}
