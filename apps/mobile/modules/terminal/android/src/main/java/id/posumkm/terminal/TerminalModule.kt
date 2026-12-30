package id.posumkm.terminal

import android.content.Context
import android.provider.Settings
import android.os.SystemClock
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.security.KeyStore
import java.security.MessageDigest
import java.security.SecureRandom
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import org.bouncycastle.crypto.generators.Argon2BytesGenerator
import org.bouncycastle.crypto.params.Argon2Parameters
import org.bouncycastle.crypto.params.Ed25519PrivateKeyParameters
import org.bouncycastle.crypto.params.Ed25519PublicKeyParameters
import org.bouncycastle.crypto.signers.Ed25519Signer
import org.json.JSONObject

private fun encode(data: ByteArray) = Base64.encodeToString(data, Base64.NO_WRAP)
private fun decode(data: String) = Base64.decode(data, Base64.NO_WRAP)

class TerminalModule : Module() {
  private val context get() = requireNotNull(appContext.reactContext)
  private val alias = "pos.terminal.v1"
  private val key: SecretKey by lazy {
    val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
    store.getKey(alias, null) as? SecretKey ?: KeyGenerator.getInstance("AES", "AndroidKeyStore").run {
      init(KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
        .setBlockModes("GCM").setEncryptionPaddings("NoPadding").build())
      generateKey()
    }
  }
  private val db by lazy {
    context.openOrCreateDatabase("terminal.db", Context.MODE_PRIVATE, null).apply {
      execSQL("CREATE TABLE IF NOT EXISTS vault(k TEXT PRIMARY KEY, v BLOB NOT NULL)")
    }
  }
  private fun save(id: String, value: String) {
    val cipher = Cipher.getInstance("AES/GCM/NoPadding")
    cipher.init(Cipher.ENCRYPT_MODE, key)
    cipher.updateAAD(id.toByteArray())
    db.execSQL("INSERT OR REPLACE INTO vault VALUES (?,?)", arrayOf(id, cipher.iv + cipher.doFinal(value.toByteArray())))
  }
  private fun read(id: String): String? {
    val data = db.rawQuery("SELECT v FROM vault WHERE k=?", arrayOf(id)).use {
      if (!it.moveToFirst()) return null
      it.getBlob(0)
    }
    val cipher = Cipher.getInstance("AES/GCM/NoPadding")
    cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(128, data, 0, 12))
    cipher.updateAAD(id.toByteArray())
    return String(cipher.doFinal(data, 12, data.size - 12), Charsets.UTF_8)
  }
  private fun deviceKey(): Ed25519PrivateKeyParameters {
    val stored = read("private")
    if (stored != null) return Ed25519PrivateKeyParameters(decode(stored), 0)
    return Ed25519PrivateKeyParameters(SecureRandom()).also { save("private", encode(it.encoded)) }
  }
  private fun boot() = Settings.Global.getInt(context.contentResolver, Settings.Global.BOOT_COUNT)
  private fun verify(packet: JSONObject, code: String): JSONObject {
    val binding = JSONObject(requireNotNull(read("terminal")))
    val bytes = packet.getString("payload").toByteArray()
    val signer = Ed25519Signer()
    signer.init(false, Ed25519PublicKeyParameters(decode(binding.getString("serverKey")), 0))
    signer.update(bytes, 0, bytes.size)
    require(signer.verifySignature(decode(packet.getString("signature"))))
    val p = JSONObject(String(bytes, Charsets.UTF_8))
    for (field in listOf("tid", "did", "oid")) require(p.getString(field) == binding.getString(field))
    require(code == p.getString("code"))
    return p
  }
  @Synchronized
  private fun offline(code: String, pin: String): String? {
    val id = "pin.$code"
    val packet = JSONObject(read(id) ?: return null)
    val p = verify(packet, code)
    val elapsed = SystemClock.elapsedRealtime() - packet.getLong("start")
    val limit = p.getLong("validUntil") - p.getLong("issued")
    if (packet.getInt("boot") != boot() || elapsed !in 0 until limit || limit > 86400000L ||
        System.currentTimeMillis() >= p.getLong("validUntil")) return null
    val attempts = packet.getInt("attempts")
    if (attempts >= 5) return null
    // Reserve the attempt before hashing so a process restart cannot reset it.
    save(id, packet.put("attempts", attempts + 1).toString())
    val parts = p.getString("digest").split('$')
    val argon = Argon2BytesGenerator()
    argon.init(Argon2Parameters.Builder(Argon2Parameters.ARGON2_id)
      .withSalt(Base64.decode(parts[4], Base64.URL_SAFE)).withMemoryAsKB(19456)
      .withIterations(2).withParallelism(1).build())
    val derived = ByteArray(32)
    argon.generateBytes(pin.toByteArray(), derived)
    if (!MessageDigest.isEqual(derived, Base64.decode(parts[5], Base64.URL_SAFE))) return null
    save(id, packet.put("attempts", 0).toString())
    return p.removeSecrets()
  }
  private fun JSONObject.removeSecrets(): String {
    remove("digest")
    return toString()
  }
  override fun definition() = ModuleDefinition {
    Name("Terminal")
    // Tidak membaca deskripsi, stack maupun berkas trace dari Android.
    AsyncFunction("lastCrash") {
      if (android.os.Build.VERSION.SDK_INT < 30) return@AsyncFunction null
      val am = context.getSystemService(android.app.ActivityManager::class.java)
      val exit = am.getHistoricalProcessExitReasons(context.packageName, 0, 8).firstOrNull {
        it.processName == context.packageName && it.reason in listOf(
          android.app.ApplicationExitInfo.REASON_CRASH, android.app.ApplicationExitInfo.REASON_CRASH_NATIVE,
          android.app.ApplicationExitInfo.REASON_ANR)
      } ?: return@AsyncFunction null
      val kind = when (exit.reason) {
        android.app.ApplicationExitInfo.REASON_CRASH_NATIVE -> "Native"
        android.app.ApplicationExitInfo.REASON_ANR -> "ANR"
        else -> "Crash"
      }
      "${exit.timestamp}:$kind"
    }
    AsyncFunction("printers"){bt:Boolean -> Thermal(context).list(bt)}
    AsyncFunction("rememberOwner") { value: String ->
      if (value.isEmpty()) db.execSQL("DELETE FROM vault WHERE k='owner'")
      else save("owner", value)
    }
    AsyncFunction("hasOwner") { read("owner") != null }
    AsyncFunction("owner") { promise: expo.modules.kotlin.Promise ->
      val activity = appContext.currentActivity
      if (android.os.Build.VERSION.SDK_INT < 30 || activity == null) {
        promise.resolve(null)
        return@AsyncFunction
      }
      activity.runOnUiThread {
        val methods = android.hardware.biometrics.BiometricManager.Authenticators.BIOMETRIC_STRONG or
          android.hardware.biometrics.BiometricManager.Authenticators.DEVICE_CREDENTIAL
        val prompt = android.hardware.biometrics.BiometricPrompt.Builder(activity)
          .setTitle("POS UMKM").setAllowedAuthenticators(methods).build()
        prompt.authenticate(android.os.CancellationSignal(), activity.mainExecutor,
          object : android.hardware.biometrics.BiometricPrompt.AuthenticationCallback() {
            override fun onAuthenticationSucceeded(result: android.hardware.biometrics.BiometricPrompt.AuthenticationResult) {
              promise.resolve(read("owner"))
            }
            override fun onAuthenticationError(code: Int, message: CharSequence) { promise.resolve(null) }
          })
      }
    }
    AsyncFunction("shareReport") { ext: String, data: String ->
      require(ext == "pdf" || ext == "xlsx")
      val folder = java.io.File(context.cacheDir, "exports").apply { mkdirs() }
      folder.listFiles()?.filter { it.lastModified() < System.currentTimeMillis() - 86400000L }?.forEach { it.delete() }
      val file = java.io.File.createTempFile("laporan-", ".$ext", folder)
      file.writeBytes(decode(data))
      val uri = androidx.core.content.FileProvider.getUriForFile(context, context.packageName + ".reports", file)
      val send = android.content.Intent(android.content.Intent.ACTION_SEND).apply {
        type = if (ext == "pdf") "application/pdf" else "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        putExtra(android.content.Intent.EXTRA_STREAM, uri)
        addFlags(android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION)
      }
      requireNotNull(appContext.currentActivity).startActivity(android.content.Intent.createChooser(send, null))
    }
    AsyncFunction("paper"){ -> read("paper") }
    AsyncFunction("setPaper"){v:String -> save("paper",v)}
    AsyncFunction("printQueue"){ -> read("queue."+JSONObject(requireNotNull(read("terminal"))).getString("tid")) }
    AsyncFunction("saveQueue"){v:String -> save("queue."+JSONObject(requireNotNull(read("terminal"))).getString("tid"),v)}
    AsyncFunction("thermal"){id:String,text:String,drawer:Boolean ->
      val safe=text.map{if(it=='\n'||it.code in 32..126)it else '?'}.joinToString("")
      val bytes=if(drawer)byteArrayOf(27,112,0,50,100) else byteArrayOf(27,64)+safe.toByteArray()+byteArrayOf(10,10,10,10,29,86,1)
      Thermal(context).write(id,bytes)
    }
    AsyncFunction("publicKey") { encode(deviceKey().generatePublicKey().encoded) }
    AsyncFunction("sign") { challenge: String ->
      val bytes = challenge.toByteArray()
      val signer = Ed25519Signer()
      signer.init(true, deviceKey())
      signer.update(bytes, 0, bytes.size)
      encode(signer.generateSignature())
    }
    AsyncFunction("binding") { read("terminal") }
    AsyncFunction("bind") { value: String ->
      db.execSQL("DELETE FROM vault WHERE k LIKE 'pin.%'")
      save("terminal", value)
    }
    AsyncFunction("forget") { code: String ->
      db.execSQL("DELETE FROM vault WHERE k=?", arrayOf("pin.$code"))
    }
    AsyncFunction("cache") { code: String, value: String ->
      val packet = JSONObject(value)
      verify(packet, code)
      save("pin.$code", packet.put("start", SystemClock.elapsedRealtime())
        .put("boot", boot()).put("attempts", 0).toString())
    }
    AsyncFunction("offline") { code: String, pin: String -> offline(code, pin) }
    // Kunci SQLCipher per tenant: 32 byte acak, disimpan terenkripsi oleh Keystore.
    AsyncFunction("databaseKey") { tenant: String ->
      val id = "db.$tenant"
      read(id) ?: ByteArray(32).also { SecureRandom().nextBytes(it) }
        .joinToString("") { "%02x".format(it) }.also { save(id, it) }
    }
    AsyncFunction("sha256") { value: String ->
      MessageDigest.getInstance("SHA-256").digest(value.toByteArray())
        .joinToString("") { "%02x".format(it) }
    }
  }
}
