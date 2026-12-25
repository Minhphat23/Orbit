import fs from "node:fs";
import path from "node:path";

const androidDir = "android";
const appDir = path.join(androidDir, "app");
const javaPkgDir = path.join(
  appDir,
  "src",
  "main",
  "java",
  "app",
  "orbit",
  "messenger"
);

// 1. Copy google-services.json into android/app/
if (fs.existsSync("google-services.json")) {
  fs.copyFileSync("google-services.json", path.join(appDir, "google-services.json"));
  console.log("Copied google-services.json to android/app/");
} else {
  console.warn("Warning: google-services.json not found at repo root.");
}

// 2. Ensure Google Services Gradle plugin in android/build.gradle
const rootGradlePath = path.join(androidDir, "build.gradle");
if (fs.existsSync(rootGradlePath)) {
  let rootGradle = fs.readFileSync(rootGradlePath, "utf8");
  if (!rootGradle.includes("com.google.gms:google-services")) {
    rootGradle = rootGradle.replace(
      /dependencies\s*\{/,
      "dependencies {\n        classpath 'com.google.gms:google-services:4.4.2'"
    );
    fs.writeFileSync(rootGradlePath, rootGradle, "utf8");
  }
}

// 3. Ensure Firebase Messaging dependency & google-services plugin in android/app/build.gradle
const appGradlePath = path.join(appDir, "build.gradle");
if (fs.existsSync(appGradlePath)) {
  let appGradle = fs.readFileSync(appGradlePath, "utf8");
  if (!appGradle.includes("com.google.firebase:firebase-messaging")) {
    appGradle = appGradle.replace(
      /dependencies\s*\{/,
      "dependencies {\n    implementation 'com.google.firebase:firebase-messaging:24.1.0'"
    );
  }
  if (!appGradle.includes("com.google.gms.google-services")) {
    appGradle += "\napply plugin: 'com.google.gms.google-services'\n";
  }
  fs.writeFileSync(appGradlePath, appGradle, "utf8");
}

// 4. Patch AndroidManifest.xml (Permissions + BubbleChatActivity + OrbitFirebaseMessagingService)
const manifestPath = path.join(appDir, "src", "main", "AndroidManifest.xml");
let xml = fs.readFileSync(manifestPath, "utf8");

const perms = [
  "android.permission.CAMERA",
  "android.permission.RECORD_AUDIO",
  "android.permission.MODIFY_AUDIO_SETTINGS",
  "android.permission.POST_NOTIFICATIONS",
  "android.permission.VIBRATE",
  "android.permission.ACCESS_FINE_LOCATION",
  "android.permission.ACCESS_COARSE_LOCATION",
];

for (const p of perms) {
  if (!xml.includes(p)) {
    xml = xml.replace(
      "<application",
      `<uses-permission android:name="${p}" />\n    <application`
    );
  }
}

if (!xml.includes("app.orbit.messenger.BubbleChatActivity")) {
  const bubbleAndFcmXml = `
        <activity
            android:name="app.orbit.messenger.BubbleChatActivity"
            android:theme="@style/AppTheme.NoActionBar"
            android:allowEmbedded="true"
            android:resizeableActivity="true"
            android:documentLaunchMode="always"
            android:exported="false" />

        <service
            android:name="app.orbit.messenger.OrbitFirebaseMessagingService"
            android:exported="false">
            <intent-filter>
                <action android:name="com.google.firebase.MESSAGING_EVENT" />
            </intent-filter>
        </service>
    </application>`;
  xml = xml.replace("</application>", bubbleAndFcmXml);
}
fs.writeFileSync(manifestPath, xml, "utf8");

fs.mkdirSync(javaPkgDir, { recursive: true });

// 5. BubbleChatActivity.java — Floating Android 11+ Bubble WebView (shares login cookies!)
const bubbleActivityJava = `package app.orbit.messenger;

import android.annotation.SuppressLint;
import android.os.Bundle;
import android.webkit.CookieManager;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import androidx.appcompat.app.AppCompatActivity;

public class BubbleChatActivity extends AppCompatActivity {
    private static final String BASE_URL = "https://orbit-chat-vn.vercel.app";

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        WebView webView = new WebView(this);
        setContentView(webView);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);

        CookieManager cookieManager = CookieManager.getInstance();
        cookieManager.setAcceptCookie(true);
        cookieManager.setAcceptThirdPartyCookies(webView, true);

        webView.setWebViewClient(new WebViewClient());
        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(final PermissionRequest request) {
                runOnUiThread(() -> request.grant(request.getResources()));
            }
        });

        String convId = getIntent().getStringExtra("conversationId");
        String url = (convId != null && !convId.isEmpty())
                ? BASE_URL + "/chat?c=" + convId
                : BASE_URL + "/chat";
        webView.loadUrl(url);
    }
}
`;
fs.writeFileSync(
  path.join(javaPkgDir, "BubbleChatActivity.java"),
  bubbleActivityJava,
  "utf8"
);

// 6. OrbitFirebaseMessagingService.java — Background FCM Push + Android 11+ Bubbles API
const fcmServiceJava = `package app.orbit.messenger;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.os.Build;
import androidx.annotation.NonNull;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.app.Person;
import androidx.core.content.ContextCompat;
import androidx.core.content.pm.ShortcutInfoCompat;
import androidx.core.content.pm.ShortcutManagerCompat;
import androidx.core.graphics.drawable.IconCompat;
import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;
import java.util.Map;

public class OrbitFirebaseMessagingService extends FirebaseMessagingService {
    public static final String CHANNEL_ID = "orbit_messages";
    public static final String PREFS_NAME = "orbit_prefs";
    public static final String KEY_FCM_TOKEN = "fcm_token";

    @Override
    public void onNewToken(@NonNull String token) {
        super.onNewToken(token);
        getSharedPreferences(PREFS_NAME, MODE_PRIVATE)
                .edit()
                .putString(KEY_FCM_TOKEN, token)
                .apply();
    }

    @Override
    public void onMessageReceived(@NonNull RemoteMessage message) {
        super.onMessageReceived(message);
        Map<String, String> data = message.getData();

        String convId = data.get("conversationId");
        if (convId == null || convId.isEmpty()) convId = "general";

        String title = data.get("title");
        if (title == null || title.isEmpty()) title = "Orbit";

        String senderName = data.get("senderName");
        if (senderName == null || senderName.isEmpty()) senderName = title;

        String body = data.get("body");
        if (body == null || body.isEmpty()) body = "Bạn có tin nhắn mới";

        showBubbleNotification(convId, title, senderName, body);
    }

    private void ensureChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) return;
            NotificationChannel existing = nm.getNotificationChannel(CHANNEL_ID);
            if (existing == null) {
                NotificationChannel channel = new NotificationChannel(
                        CHANNEL_ID,
                        "Tin nhắn Orbit",
                        NotificationManager.IMPORTANCE_HIGH
                );
                channel.setDescription("Thông báo tin nhắn & bong bóng chat Orbit");
                channel.enableVibration(true);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    channel.setAllowBubbles(true);
                }
                nm.createNotificationChannel(channel);
            }
        }
    }

    private IconCompat createCobaltAvatarIcon(String name) {
        int size = 128;
        Bitmap bmp = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(bmp);

        Paint bg = new Paint(Paint.ANTI_ALIAS_FLAG);
        bg.setColor(Color.parseColor("#0A49B5"));
        canvas.drawCircle(size / 2f, size / 2f, size / 2f, bg);

        Paint textPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        textPaint.setColor(Color.WHITE);
        textPaint.setTextSize(56f);
        textPaint.setTextAlign(Paint.Align.CENTER);
        textPaint.setFakeBoldText(true);

        String letter = (name != null && !name.trim().isEmpty())
                ? name.trim().substring(0, 1).toUpperCase()
                : "O";
        Paint.FontMetrics fm = textPaint.getFontMetrics();
        float y = (size / 2f) - (fm.ascent + fm.descent) / 2f;
        canvas.drawText(letter, size / 2f, y, textPaint);

        return IconCompat.createWithAdaptiveBitmap(bmp);
    }

    private void showBubbleNotification(String convId, String title, String senderName, String body) {
        if (Build.VERSION.SDK_INT >= 33 &&
                ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS)
                        != PackageManager.PERMISSION_GRANTED) {
            return;
        }

        ensureChannel();

        int notifId = Math.abs(convId.hashCode());
        String shortcutId = "orbit_chat_" + convId;
        IconCompat avatarIcon = createCobaltAvatarIcon(senderName);

        Person person = new Person.Builder()
                .setName(senderName)
                .setIcon(avatarIcon)
                .setImportant(true)
                .build();

        // Main app tap intent
        Intent openIntent = new Intent(this, MainActivity.class);
        openIntent.setAction(Intent.ACTION_VIEW);
        openIntent.putExtra("conversationId", convId);
        openIntent.addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);

        int immutableFlags = PendingIntent.FLAG_UPDATE_CURRENT |
                (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M ? PendingIntent.FLAG_IMMUTABLE : 0);
        PendingIntent contentPendingIntent = PendingIntent.getActivity(
                this, notifId, openIntent, immutableFlags
        );

        // Push dynamic long-lived shortcut (required by Android 11+ Bubbles API)
        ShortcutInfoCompat shortcut = new ShortcutInfoCompat.Builder(this, shortcutId)
                .setShortLabel(title)
                .setLongLived(true)
                .setIcon(avatarIcon)
                .setPerson(person)
                .setIntent(openIntent)
                .build();
        ShortcutManagerCompat.pushDynamicShortcut(this, shortcut);

        // Floating Bubble intent (Android 12+ requires FLAG_MUTABLE for Bubble PendingIntent)
        Intent bubbleIntent = new Intent(this, BubbleChatActivity.class);
        bubbleIntent.putExtra("conversationId", convId);
        int mutableFlags = PendingIntent.FLAG_UPDATE_CURRENT |
                (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0);
        PendingIntent bubblePendingIntent = PendingIntent.getActivity(
                this, notifId + 10000, bubbleIntent, mutableFlags
        );

        NotificationCompat.BubbleMetadata bubbleData =
                new NotificationCompat.BubbleMetadata.Builder(bubblePendingIntent, avatarIcon)
                        .setDesiredHeight(620)
                        .setAutoExpandBubble(false)
                        .setSuppressNotification(false)
                        .build();

        NotificationCompat.MessagingStyle style = new NotificationCompat.MessagingStyle(person)
                .setConversationTitle(title.equals(senderName) ? null : title)
                .addMessage(body, System.currentTimeMillis(), person);

        NotificationCompat.Builder builder = new NotificationCompat.Builder(this, CHANNEL_ID)
                .setSmallIcon(android.R.drawable.stat_notify_chat)
                .setColor(Color.parseColor("#0A49B5"))
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(style)
                .setShortcutId(shortcutId)
                .setBubbleMetadata(bubbleData)
                .setContentIntent(contentPendingIntent)
                .setAutoCancel(true)
                .setCategory(NotificationCompat.CATEGORY_MESSAGE)
                .setPriority(NotificationCompat.PRIORITY_HIGH);

        NotificationManagerCompat.from(this).notify(notifId, builder.build());
    }
}
`;
fs.writeFileSync(
  path.join(javaPkgDir, "OrbitFirebaseMessagingService.java"),
  fcmServiceJava,
  "utf8"
);

// 7. MainActivity.java — Runtime permissions + WebRTC grant + FCM Token JS Bridge
const mainActivityJava = `package app.orbit.messenger;

import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebChromeClient;
import com.google.firebase.messaging.FirebaseMessaging;
import java.util.ArrayList;
import java.util.List;

public class MainActivity extends BridgeActivity {
    private static final int ORBIT_PERM_CODE = 2026;
    private volatile String cachedFcmToken = "";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        cachedFcmToken = getSharedPreferences(
                OrbitFirebaseMessagingService.PREFS_NAME, MODE_PRIVATE
        ).getString(OrbitFirebaseMessagingService.KEY_FCM_TOKEN, "");
        requestOrbitPermissions();
        fetchFcmToken();
    }

    @Override
    public void onStart() {
        super.onStart();
        if (this.bridge != null && this.bridge.getWebView() != null) {
            this.bridge.getWebView().addJavascriptInterface(new OrbitNativeBridge(), "OrbitNative");
            this.bridge.getWebView().setWebChromeClient(new BridgeWebChromeClient(this.bridge) {
                @Override
                public void onPermissionRequest(final PermissionRequest request) {
                    runOnUiThread(() -> request.grant(request.getResources()));
                }
            });
            injectFcmTokenToWeb(cachedFcmToken);
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        String convId = intent != null ? intent.getStringExtra("conversationId") : null;
        if (convId != null && !convId.isEmpty() && this.bridge != null && this.bridge.getWebView() != null) {
            String safeId = convId.replaceAll("[^a-zA-Z0-9_-]", "");
            runOnUiThread(() ->
                    this.bridge.getWebView().loadUrl("https://orbit-chat-vn.vercel.app/chat?c=" + safeId)
            );
        }
    }

    private void fetchFcmToken() {
        FirebaseMessaging.getInstance().getToken().addOnCompleteListener(task -> {
            if (!task.isSuccessful() || task.getResult() == null) return;
            String token = task.getResult();
            cachedFcmToken = token;
            getSharedPreferences(OrbitFirebaseMessagingService.PREFS_NAME, MODE_PRIVATE)
                    .edit()
                    .putString(OrbitFirebaseMessagingService.KEY_FCM_TOKEN, token)
                    .apply();
            injectFcmTokenToWeb(token);
        });
    }

    private void injectFcmTokenToWeb(String token) {
        if (token == null || token.isEmpty()) return;
        if (this.bridge == null || this.bridge.getWebView() == null) return;
        String escaped = token.replace("'", "");
        String js = "window.__ORBIT_FCM_TOKEN__ = '" + escaped + "';" +
                "window.dispatchEvent(new CustomEvent('orbit-fcm-token', { detail: '" + escaped + "' }));";
        runOnUiThread(() -> this.bridge.getWebView().evaluateJavascript(js, null));
    }

    private void requestOrbitPermissions() {
        List<String> needed = new ArrayList<>();
        String[] base = new String[] {
            Manifest.permission.RECORD_AUDIO,
            Manifest.permission.CAMERA,
            Manifest.permission.ACCESS_FINE_LOCATION
        };
        for (String p : base) {
            if (ContextCompat.checkSelfPermission(this, p) != PackageManager.PERMISSION_GRANTED) {
                needed.add(p);
            }
        }
        if (Build.VERSION.SDK_INT >= 33 &&
                ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS)
                        != PackageManager.PERMISSION_GRANTED) {
            needed.add(Manifest.permission.POST_NOTIFICATIONS);
        }
        if (!needed.isEmpty()) {
            ActivityCompat.requestPermissions(this, needed.toArray(new String[0]), ORBIT_PERM_CODE);
        }
    }

    public class OrbitNativeBridge {
        @JavascriptInterface
        public String getFcmToken() {
            return cachedFcmToken != null ? cachedFcmToken : "";
        }
    }
}
`;
fs.writeFileSync(
  path.join(javaPkgDir, "MainActivity.java"),
  mainActivityJava,
  "utf8"
);

console.log(
  "Patched AndroidManifest, Gradle, MainActivity, BubbleChatActivity & OrbitFirebaseMessagingService successfully."
);
