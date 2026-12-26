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
  fs.copyFileSync(
    "google-services.json",
    path.join(appDir, "google-services.json")
  );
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

// 3. Patch android/app/build.gradle: Firebase Messaging, EncryptedSharedPreferences, Release Signing & Auto VersionCode
const appGradlePath = path.join(appDir, "build.gradle");
if (fs.existsSync(appGradlePath)) {
  let appGradle = fs.readFileSync(appGradlePath, "utf8");

  if (!appGradle.includes("orbitKeyProps")) {
    const signingHeader = `def orbitKeyProps = new Properties()
def orbitKeyPropsCandidates = [
    rootProject.file('key.properties'),
    new File(rootProject.projectDir.parentFile, 'key.properties'),
    file('key.properties')
]
for (def candidate : orbitKeyPropsCandidates) {
    if (candidate.exists()) {
        candidate.withInputStream { orbitKeyProps.load(it) }
        break
    }
}
def orbitResolveStoreFile = { String rawPath ->
    if (!rawPath) return null
    def direct = new File(rawPath)
    if (direct.isAbsolute()) return direct
    def inApp = file(rawPath)
    if (inApp.exists()) return inApp
    def inAndroid = rootProject.file(rawPath)
    if (inAndroid.exists()) return inAndroid
    def inRepoRoot = new File(rootProject.projectDir.parentFile, rawPath)
    if (inRepoRoot.exists()) return inRepoRoot
    return inApp
}
def orbitStoreFileObj = orbitResolveStoreFile(System.getenv('ORBIT_KEYSTORE_PATH') ?: orbitKeyProps.getProperty('storeFile'))
def orbitStorePassword = System.getenv('ORBIT_KEYSTORE_PASSWORD') ?: orbitKeyProps.getProperty('storePassword')
def orbitKeyAlias = System.getenv('ORBIT_KEY_ALIAS') ?: orbitKeyProps.getProperty('keyAlias')
def orbitKeyPassword = System.getenv('ORBIT_KEY_PASSWORD') ?: orbitKeyProps.getProperty('keyPassword')
def orbitHasReleaseKey = orbitStoreFileObj != null && orbitStoreFileObj.exists() && orbitStorePassword && orbitKeyAlias && orbitKeyPassword

android {`;
    appGradle = appGradle.replace(/android\s*\{/, signingHeader);
  }

  appGradle = appGradle.replace(
    /versionCode\s+\d+/,
    "versionCode (System.getenv('ORBIT_VERSION_CODE') ? Integer.parseInt(System.getenv('ORBIT_VERSION_CODE')) : 100)"
  );
  appGradle = appGradle.replace(
    /versionName\s+"[^"]*"/,
    'versionName (System.getenv(\'ORBIT_VERSION_NAME\') ?: "4.0.0")'
  );

  if (!appGradle.includes("signingConfigs {")) {
    appGradle = appGradle.replace(
      /buildTypes\s*\{\s*release\s*\{/,
      `signingConfigs {
        release {
            if (orbitHasReleaseKey) {
                storeFile orbitStoreFileObj
                storePassword orbitStorePassword
                keyAlias orbitKeyAlias
                keyPassword orbitKeyPassword
            }
        }
    }
    buildTypes {
        release {
            if (orbitHasReleaseKey) {
                signingConfig signingConfigs.release
            }`
    );
  }

  if (!appGradle.includes("com.google.firebase:firebase-messaging")) {
    appGradle = appGradle.replace(
      /dependencies\s*\{/,
      "dependencies {\n    implementation 'com.google.firebase:firebase-messaging:24.1.0'"
    );
  }
  if (!appGradle.includes("androidx.security:security-crypto")) {
    appGradle = appGradle.replace(
      /dependencies\s*\{/,
      "dependencies {\n    implementation 'androidx.security:security-crypto:1.1.0-alpha06'"
    );
  }
  if (!appGradle.includes("com.google.gms.google-services")) {
    appGradle += "\napply plugin: 'com.google.gms.google-services'\n";
  }
  fs.writeFileSync(appGradlePath, appGradle, "utf8");
}

// 4. Patch AndroidManifest.xml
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
  "android.permission.SYSTEM_ALERT_WINDOW",
];

for (const p of perms) {
  if (!xml.includes(p)) {
    xml = xml.replace(
      "<application",
      `<uses-permission android:name="${p}" />\n    <application`
    );
  }
}

if (!xml.includes("app.orbit.messenger.OrbitBubbleOverlayService")) {
  const extraComponents = `
        <activity
            android:name="app.orbit.messenger.BubbleChatActivity"
            android:theme="@style/AppTheme.NoActionBar"
            android:allowEmbedded="true"
            android:resizeableActivity="true"
            android:documentLaunchMode="always"
            android:exported="false" />

        <service
            android:name="app.orbit.messenger.OrbitBubbleOverlayService"
            android:exported="false" />

        <service
            android:name="app.orbit.messenger.OrbitFirebaseMessagingService"
            android:exported="false">
            <intent-filter>
                <action android:name="com.google.firebase.MESSAGING_EVENT" />
            </intent-filter>
        </service>

        <receiver
            android:name="app.orbit.messenger.OrbitDirectReplyReceiver"
            android:exported="false" />
    </application>`;
  xml = xml.replace("</application>", extraComponents);
}
fs.writeFileSync(manifestPath, xml, "utf8");

fs.mkdirSync(javaPkgDir, { recursive: true });

// 5. BubbleChatActivity.java — Android 11+ Bubble WebView Activity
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
        String url = (convId != null && !convId.isEmpty() && !convId.equals("test"))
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

// 6. OrbitBubbleOverlayService.java — True Messenger Chat Heads (Collapsed edge avatar + Drag-to-X dismiss + Expanded floating chat window with Top Bubble Dock!)
const overlayServiceJava = `package app.orbit.messenger;

import android.annotation.SuppressLint;
import android.app.Service;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.PixelFormat;
import android.graphics.PorterDuff;
import android.graphics.PorterDuffXfermode;
import android.graphics.Rect;
import android.graphics.RectF;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.provider.Settings;
import android.text.TextUtils;
import android.util.DisplayMetrics;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;
import androidx.annotation.Nullable;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.ArrayList;
import java.util.List;

public class OrbitBubbleOverlayService extends Service {
    private static final String BASE_URL = "https://orbit-chat-vn.vercel.app";

    private static class BubbleItem {
        String convId;
        String senderName;
        String avatarUrl;
        Bitmap avatarBitmap;
    }

    private WindowManager windowManager;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final List<BubbleItem> bubbles = new ArrayList<>();
    private String activeConvId = "";
    private boolean expanded = false;

    // Collapsed head views
    private View collapsedRoot;
    private WindowManager.LayoutParams collapsedParams;
    private ImageView collapsedAvatarImg;
    private TextView collapsedAvatarLetter;
    private TextView previewPill;
    private View trashZoneView;
    private WindowManager.LayoutParams trashParams;

    // Expanded Messenger-style floating overlay views
    private View expandedRoot;
    private WindowManager.LayoutParams expandedParams;
    private LinearLayout topBubbleRow;
    private WebView floatingWebView;

    private final Runnable hidePreviewRunnable = () -> {
        if (previewPill != null) previewPill.setVisibility(View.GONE);
    };

    private int dp(int v) {
        return Math.round(v * getResources().getDisplayMetrics().density);
    }

    private int overlayType() {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
                : WindowManager.LayoutParams.TYPE_PHONE;
    }

    @Nullable
    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && !Settings.canDrawOverlays(this)) {
            stopSelf();
            return START_NOT_STICKY;
        }

        String convId = intent != null ? intent.getStringExtra("conversationId") : "";
        String senderName = intent != null ? intent.getStringExtra("senderName") : "Orbit";
        String body = intent != null ? intent.getStringExtra("body") : "Tin nhắn mới";
        String avatarUrl = intent != null ? intent.getStringExtra("avatarUrl") : "";

        if (convId == null) convId = "";
        if (senderName == null || senderName.trim().isEmpty()) senderName = "Orbit";
        if (body == null || body.trim().isEmpty()) body = "Tin nhắn mới";
        if (avatarUrl == null) avatarUrl = "";

        final String fConvId = convId;
        final String fSender = senderName.trim();
        final String fBody = body.trim();
        final String fAvatar = avatarUrl.trim();

        handler.post(() -> {
            windowManager = (WindowManager) getSystemService(WINDOW_SERVICE);
            if (windowManager == null) return;

            BubbleItem item = upsertBubbleItem(fConvId, fSender, fAvatar);
            activeConvId = fConvId;

            if (expanded) {
                rebuildTopDock();
            } else {
                ensureCollapsedView();
                applyAvatarToCollapsed(item);
                if (previewPill != null) {
                    previewPill.setText(fSender + ": " + fBody);
                    previewPill.setVisibility(View.VISIBLE);
                    handler.removeCallbacks(hidePreviewRunnable);
                    handler.postDelayed(hidePreviewRunnable, 4200);
                }
            }

            if (!fAvatar.isEmpty() && item.avatarBitmap == null) {
                loadCircularAvatarAsync(item, fAvatar);
            }
        });

        return START_NOT_STICKY;
    }

    private BubbleItem upsertBubbleItem(String convId, String senderName, String avatarUrl) {
        BubbleItem existing = null;
        for (BubbleItem b : bubbles) {
            if (b.convId.equals(convId)) {
                existing = b;
                break;
            }
        }
        if (existing != null) {
            bubbles.remove(existing);
            existing.senderName = senderName;
            if (!avatarUrl.isEmpty() && !avatarUrl.equals(existing.avatarUrl)) {
                existing.avatarUrl = avatarUrl;
                existing.avatarBitmap = null;
            }
            bubbles.add(0, existing);
            return existing;
        }
        BubbleItem created = new BubbleItem();
        created.convId = convId;
        created.senderName = senderName;
        created.avatarUrl = avatarUrl;
        bubbles.add(0, created);
        while (bubbles.size() > 4) {
            bubbles.remove(bubbles.size() - 1);
        }
        return created;
    }

    private void loadCircularAvatarAsync(final BubbleItem item, final String urlStr) {
        new Thread(() -> {
            HttpURLConnection conn = null;
            try {
                URL url = new URL(urlStr);
                conn = (HttpURLConnection) url.openConnection();
                conn.setConnectTimeout(4000);
                conn.setReadTimeout(4000);
                conn.connect();
                try (InputStream in = conn.getInputStream()) {
                    Bitmap raw = BitmapFactory.decodeStream(in);
                    if (raw != null) {
                        Bitmap circle = cropCircle(raw);
                        raw.recycle();
                        item.avatarBitmap = circle;
                        handler.post(() -> {
                            if (!expanded && !bubbles.isEmpty() && bubbles.get(0) == item) {
                                applyAvatarToCollapsed(item);
                            }
                            if (expanded) {
                                rebuildTopDock();
                            }
                        });
                    }
                }
            } catch (Exception ignored) {
            } finally {
                if (conn != null) conn.disconnect();
            }
        }).start();
    }

    private Bitmap cropCircle(Bitmap src) {
        int size = Math.min(src.getWidth(), src.getHeight());
        int x = (src.getWidth() - size) / 2;
        int y = (src.getHeight() - size) / 2;
        Bitmap squared = Bitmap.createBitmap(src, x, y, size, size);
        int target = dp(60);
        Bitmap scaled = Bitmap.createScaledBitmap(squared, target, target, true);
        if (squared != src) squared.recycle();

        Bitmap out = Bitmap.createBitmap(target, target, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(out);
        Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
        Rect rect = new Rect(0, 0, target, target);
        canvas.drawOval(new RectF(rect), paint);
        paint.setXfermode(new PorterDuffXfermode(PorterDuff.Mode.SRC_IN));
        canvas.drawBitmap(scaled, rect, rect, paint);
        scaled.recycle();
        return out;
    }

    private void applyAvatarToCollapsed(BubbleItem item) {
        if (collapsedAvatarImg == null || collapsedAvatarLetter == null) return;
        if (item.avatarBitmap != null) {
            collapsedAvatarImg.setImageBitmap(item.avatarBitmap);
            collapsedAvatarImg.setVisibility(View.VISIBLE);
            collapsedAvatarLetter.setVisibility(View.GONE);
        } else {
            String letter = item.senderName.isEmpty()
                    ? "O"
                    : item.senderName.substring(0, 1).toUpperCase();
            collapsedAvatarLetter.setText(letter);
            collapsedAvatarLetter.setVisibility(View.VISIBLE);
            collapsedAvatarImg.setVisibility(View.GONE);
        }
    }

    private void ensureCollapsedView() {
        if (collapsedRoot != null) return;

        LinearLayout container = new LinearLayout(this);
        container.setOrientation(LinearLayout.HORIZONTAL);
        container.setGravity(Gravity.CENTER_VERTICAL);

        // Preview pill (auto-hides after 4.2s)
        previewPill = new TextView(this);
        previewPill.setTextColor(Color.parseColor("#162B49"));
        previewPill.setTextSize(13f);
        previewPill.setMaxLines(2);
        previewPill.setEllipsize(TextUtils.TruncateAt.END);
        previewPill.setMaxWidth(dp(190));
        previewPill.setPadding(dp(12), dp(8), dp(12), dp(8));
        GradientDrawable pillBg = new GradientDrawable();
        pillBg.setColor(Color.parseColor("#FFFFFF"));
        pillBg.setCornerRadius(dp(18));
        pillBg.setStroke(dp(1), Color.parseColor("#E2E8F0"));
        previewPill.setBackground(pillBg);
        previewPill.setElevation(dp(4));
        previewPill.setVisibility(View.GONE);
        LinearLayout.LayoutParams pillLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
        );
        pillLp.setMargins(0, 0, dp(8), 0);
        container.addView(previewPill, pillLp);

        // Clean circular Chat Head (matches Messenger Screenshot 1)
        FrameLayout head = new FrameLayout(this);
        GradientDrawable circleBg = new GradientDrawable();
        circleBg.setShape(GradientDrawable.OVAL);
        circleBg.setColor(Color.parseColor("#0A49B5"));
        circleBg.setStroke(dp(2), Color.WHITE);
        head.setBackground(circleBg);
        head.setElevation(dp(8));

        collapsedAvatarLetter = new TextView(this);
        collapsedAvatarLetter.setText("O");
        collapsedAvatarLetter.setTextColor(Color.WHITE);
        collapsedAvatarLetter.setTextSize(22f);
        collapsedAvatarLetter.setTypeface(Typeface.DEFAULT_BOLD);
        collapsedAvatarLetter.setGravity(Gravity.CENTER);
        head.addView(collapsedAvatarLetter, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
        ));

        collapsedAvatarImg = new ImageView(this);
        collapsedAvatarImg.setScaleType(ImageView.ScaleType.CENTER_CROP);
        collapsedAvatarImg.setVisibility(View.GONE);
        FrameLayout.LayoutParams imgLp = new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
        );
        imgLp.setMargins(dp(2), dp(2), dp(2), dp(2));
        head.addView(collapsedAvatarImg, imgLp);

        container.addView(head, new LinearLayout.LayoutParams(dp(60), dp(60)));

        DisplayMetrics dm = getResources().getDisplayMetrics();
        collapsedParams = new WindowManager.LayoutParams(
                WindowManager.LayoutParams.WRAP_CONTENT,
                WindowManager.LayoutParams.WRAP_CONTENT,
                overlayType(),
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE,
                PixelFormat.TRANSLUCENT
        );
        collapsedParams.gravity = Gravity.TOP | Gravity.START;
        collapsedParams.x = dm.widthPixels - dp(54);
        collapsedParams.y = Math.round(dm.heightPixels * 0.36f);

        head.setOnTouchListener(new View.OnTouchListener() {
            private int startX, startY;
            private float downRawX, downRawY;
            private boolean dragged;

            @Override
            public boolean onTouch(View v, MotionEvent event) {
                DisplayMetrics metrics = getResources().getDisplayMetrics();
                switch (event.getAction()) {
                    case MotionEvent.ACTION_DOWN:
                        startX = collapsedParams.x;
                        startY = collapsedParams.y;
                        downRawX = event.getRawX();
                        downRawY = event.getRawY();
                        dragged = false;
                        return true;
                    case MotionEvent.ACTION_MOVE:
                        int dx = Math.round(event.getRawX() - downRawX);
                        int dy = Math.round(event.getRawY() - downRawY);
                        if (!dragged && (Math.abs(dx) > 10 || Math.abs(dy) > 10)) {
                            dragged = true;
                            if (previewPill != null) previewPill.setVisibility(View.GONE);
                            showTrashZone();
                        }
                        if (dragged) {
                            collapsedParams.x = Math.max(-dp(8), Math.min(metrics.widthPixels - dp(52), startX + dx));
                            collapsedParams.y = Math.max(dp(36), Math.min(metrics.heightPixels - dp(80), startY + dy));
                            if (collapsedRoot != null && windowManager != null) {
                                windowManager.updateViewLayout(collapsedRoot, collapsedParams);
                            }
                        }
                        return true;
                    case MotionEvent.ACTION_UP:
                        hideTrashZone();
                        if (!dragged) {
                            expandOverlay(activeConvId);
                        } else {
                            // Drop near bottom-center X zone -> dismiss bubble
                            boolean inTrashY = event.getRawY() > metrics.heightPixels - dp(130);
                            boolean inTrashX = Math.abs(event.getRawX() - metrics.widthPixels / 2f) < dp(75);
                            if (inTrashY && inTrashX) {
                                stopSelf();
                                return true;
                            }
                            // Snap cleanly to nearest screen edge (Messenger Screenshot 1)
                            int centerX = collapsedParams.x + dp(30);
                            collapsedParams.x = (centerX < metrics.widthPixels / 2)
                                    ? -dp(6)
                                    : metrics.widthPixels - dp(54);
                            if (collapsedRoot != null && windowManager != null) {
                                windowManager.updateViewLayout(collapsedRoot, collapsedParams);
                            }
                        }
                        return true;
                }
                return false;
            }
        });

        previewPill.setOnClickListener(v -> expandOverlay(activeConvId));

        collapsedRoot = container;
        windowManager.addView(collapsedRoot, collapsedParams);
    }

    private void showTrashZone() {
        if (trashZoneView != null || windowManager == null) return;
        TextView trash = new TextView(this);
        trash.setText("✕");
        trash.setTextColor(Color.WHITE);
        trash.setTextSize(22f);
        trash.setGravity(Gravity.CENTER);
        GradientDrawable bg = new GradientDrawable();
        bg.setShape(GradientDrawable.OVAL);
        bg.setColor(Color.parseColor("#CC162B49"));
        bg.setStroke(dp(2), Color.WHITE);
        trash.setBackground(bg);

        trashParams = new WindowManager.LayoutParams(
                dp(58),
                dp(58),
                overlayType(),
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE,
                PixelFormat.TRANSLUCENT
        );
        trashParams.gravity = Gravity.BOTTOM | Gravity.CENTER_HORIZONTAL;
        trashParams.y = dp(42);
        trashZoneView = trash;
        windowManager.addView(trashZoneView, trashParams);
    }

    private void hideTrashZone() {
        if (trashZoneView != null && windowManager != null) {
            try {
                windowManager.removeView(trashZoneView);
            } catch (Exception ignored) {}
            trashZoneView = null;
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void expandOverlay(String convIdToOpen) {
        if (windowManager == null) return;
        expanded = true;
        handler.removeCallbacks(hidePreviewRunnable);

        if (collapsedRoot != null) {
            collapsedRoot.setVisibility(View.GONE);
        }

        if (expandedRoot == null) {
            LinearLayout root = new LinearLayout(this);
            root.setOrientation(LinearLayout.VERTICAL);
            root.setBackgroundColor(Color.parseColor("#88000000"));

            // Top bar with Messenger-style Bubble Dock (Screenshots 2 & 3)
            LinearLayout topArea = new LinearLayout(this);
            topArea.setOrientation(LinearLayout.HORIZONTAL);
            topArea.setGravity(Gravity.END | Gravity.CENTER_VERTICAL);
            topArea.setPadding(dp(12), dp(34), dp(12), dp(10));
            topArea.setOnClickListener(v -> collapseOverlay());

            topBubbleRow = new LinearLayout(this);
            topBubbleRow.setOrientation(LinearLayout.HORIZONTAL);
            topBubbleRow.setGravity(Gravity.CENTER_VERTICAL);
            topArea.addView(topBubbleRow, new LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.WRAP_CONTENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT
            ));

            root.addView(topArea, new LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.MATCH_PARENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT
            ));

            // Floating Rounded Chat Container (WebView with full keyboard support)
            FrameLayout cardWrap = new FrameLayout(this);
            GradientDrawable cardBg = new GradientDrawable();
            cardBg.setColor(Color.parseColor("#F8FAFC"));
            cardBg.setCornerRadii(new float[] { dp(20), dp(20), dp(20), dp(20), 0, 0, 0, 0 });
            cardWrap.setBackground(cardBg);
            cardWrap.setClipToOutline(true);

            floatingWebView = new WebView(this);
            WebSettings settings = floatingWebView.getSettings();
            settings.setJavaScriptEnabled(true);
            settings.setDomStorageEnabled(true);
            settings.setMediaPlaybackRequiresUserGesture(false);

            CookieManager cm = CookieManager.getInstance();
            cm.setAcceptCookie(true);
            cm.setAcceptThirdPartyCookies(floatingWebView, true);

            floatingWebView.setWebViewClient(new WebViewClient());
            floatingWebView.setWebChromeClient(new WebChromeClient() {
                @Override
                public void onPermissionRequest(final PermissionRequest request) {
                    handler.post(() -> request.grant(request.getResources()));
                }
            });

            cardWrap.addView(floatingWebView, new FrameLayout.LayoutParams(
                    FrameLayout.LayoutParams.MATCH_PARENT,
                    FrameLayout.LayoutParams.MATCH_PARENT
            ));

            LinearLayout.LayoutParams cardLp = new LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.MATCH_PARENT,
                    0,
                    1f
            );
            root.addView(cardWrap, cardLp);

            expandedParams = new WindowManager.LayoutParams(
                    WindowManager.LayoutParams.MATCH_PARENT,
                    WindowManager.LayoutParams.MATCH_PARENT,
                    overlayType(),
                    WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL,
                    PixelFormat.TRANSLUCENT
            );
            expandedParams.softInputMode = WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE;

            expandedRoot = root;
            windowManager.addView(expandedRoot, expandedParams);
        } else {
            expandedRoot.setVisibility(View.VISIBLE);
        }

        rebuildTopDock();
        loadUrlInFloatingWebView(convIdToOpen);
    }

    private void loadUrlInFloatingWebView(String convId) {
        if (floatingWebView == null) return;
        activeConvId = convId != null ? convId : "";
        String url = (!activeConvId.isEmpty() && !activeConvId.equals("test"))
                ? BASE_URL + "/chat?c=" + activeConvId
                : BASE_URL + "/chat";
        floatingWebView.loadUrl(url);
        rebuildTopDock();
    }

    private void rebuildTopDock() {
        if (topBubbleRow == null) return;
        topBubbleRow.removeAllViews();

        // 1. Orbit Home List Bubble (matches Messenger icon bubble in Screenshot 2 & 3)
        boolean homeSelected = activeConvId.isEmpty() || activeConvId.equals("test");
        TextView homeBtn = new TextView(this);
        homeBtn.setText("💬");
        homeBtn.setTextSize(20f);
        homeBtn.setGravity(Gravity.CENTER);
        GradientDrawable homeBg = new GradientDrawable();
        homeBg.setShape(GradientDrawable.OVAL);
        homeBg.setColor(Color.parseColor("#0B1320"));
        homeBg.setStroke(dp(homeSelected ? 3 : 1), Color.parseColor(homeSelected ? "#2B6CE6" : "#FFFFFF"));
        homeBtn.setBackground(homeBg);
        LinearLayout.LayoutParams homeLp = new LinearLayout.LayoutParams(dp(48), dp(48));
        homeLp.setMargins(dp(5), 0, dp(5), 0);
        homeBtn.setOnClickListener(v -> {
            if (homeSelected) {
                collapseOverlay();
            } else {
                loadUrlInFloatingWebView("");
            }
        });
        topBubbleRow.addView(homeBtn, homeLp);

        // 2. Active Conversation Avatar Bubbles
        for (final BubbleItem item : bubbles) {
            boolean isSelected = !homeSelected && item.convId.equals(activeConvId);
            FrameLayout chip = new FrameLayout(this);
            GradientDrawable bg = new GradientDrawable();
            bg.setShape(GradientDrawable.OVAL);
            bg.setColor(Color.parseColor("#0A49B5"));
            bg.setStroke(dp(isSelected ? 3 : 2), Color.parseColor(isSelected ? "#2B6CE6" : "#FFFFFF"));
            chip.setBackground(bg);

            if (item.avatarBitmap != null) {
                ImageView iv = new ImageView(this);
                iv.setImageBitmap(item.avatarBitmap);
                iv.setScaleType(ImageView.ScaleType.CENTER_CROP);
                FrameLayout.LayoutParams ivLp = new FrameLayout.LayoutParams(
                        FrameLayout.LayoutParams.MATCH_PARENT,
                        FrameLayout.LayoutParams.MATCH_PARENT
                );
                ivLp.setMargins(dp(2), dp(2), dp(2), dp(2));
                chip.addView(iv, ivLp);
            } else {
                TextView tv = new TextView(this);
                tv.setText(item.senderName.isEmpty() ? "O" : item.senderName.substring(0, 1).toUpperCase());
                tv.setTextColor(Color.WHITE);
                tv.setTextSize(18f);
                tv.setTypeface(Typeface.DEFAULT_BOLD);
                tv.setGravity(Gravity.CENTER);
                chip.addView(tv, new FrameLayout.LayoutParams(
                        FrameLayout.LayoutParams.MATCH_PARENT,
                        FrameLayout.LayoutParams.MATCH_PARENT
                ));
            }

            LinearLayout.LayoutParams chipLp = new LinearLayout.LayoutParams(dp(50), dp(50));
            chipLp.setMargins(dp(5), 0, dp(5), 0);
            chip.setOnClickListener(v -> {
                if (isSelected) {
                    collapseOverlay();
                } else {
                    loadUrlInFloatingWebView(item.convId);
                }
            });
            topBubbleRow.addView(chip, chipLp);
        }

        // 3. Collapse Button
        TextView minBtn = new TextView(this);
        minBtn.setText("✕");
        minBtn.setTextColor(Color.WHITE);
        minBtn.setTextSize(16f);
        minBtn.setGravity(Gravity.CENTER);
        GradientDrawable minBg = new GradientDrawable();
        minBg.setShape(GradientDrawable.OVAL);
        minBg.setColor(Color.parseColor("#CC162B49"));
        minBtn.setBackground(minBg);
        LinearLayout.LayoutParams minLp = new LinearLayout.LayoutParams(dp(38), dp(38));
        minLp.setMargins(dp(8), 0, 0, 0);
        minBtn.setOnClickListener(v -> collapseOverlay());
        topBubbleRow.addView(minBtn, minLp);
    }

    private void collapseOverlay() {
        expanded = false;
        if (expandedRoot != null) {
            expandedRoot.setVisibility(View.GONE);
        }
        ensureCollapsedView();
        if (collapsedRoot != null) {
            collapsedRoot.setVisibility(View.VISIBLE);
        }
        if (!bubbles.isEmpty()) {
            applyAvatarToCollapsed(bubbles.get(0));
        }
    }

    @Override
    public void onDestroy() {
        super.onDestroy();
        handler.removeCallbacks(hidePreviewRunnable);
        hideTrashZone();
        if (collapsedRoot != null && windowManager != null) {
            try { windowManager.removeView(collapsedRoot); } catch (Exception ignored) {}
            collapsedRoot = null;
        }
        if (expandedRoot != null && windowManager != null) {
            try { windowManager.removeView(expandedRoot); } catch (Exception ignored) {}
            expandedRoot = null;
        }
        if (floatingWebView != null) {
            floatingWebView.destroy();
            floatingWebView = null;
        }
    }
}
`;
fs.writeFileSync(
  path.join(javaPkgDir, "OrbitBubbleOverlayService.java"),
  overlayServiceJava,
  "utf8"
);

// 7. OrbitFirebaseMessagingService.java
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
import android.provider.Settings;
import androidx.annotation.NonNull;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.app.Person;
import androidx.core.app.RemoteInput;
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

        String avatarUrl = data.get("avatarUrl");
        if (avatarUrl == null) avatarUrl = "";

        showBubbleNotification(convId, title, senderName, body);

        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M || Settings.canDrawOverlays(this)) {
            try {
                Intent bubbleSvc = new Intent(this, OrbitBubbleOverlayService.class);
                bubbleSvc.putExtra("conversationId", convId);
                bubbleSvc.putExtra("senderName", senderName);
                bubbleSvc.putExtra("body", body);
                bubbleSvc.putExtra("avatarUrl", avatarUrl);
                startService(bubbleSvc);
            } catch (Exception ignored) {}
        }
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

        Intent openIntent = new Intent(this, MainActivity.class);
        openIntent.setAction(Intent.ACTION_VIEW);
        openIntent.putExtra("conversationId", convId);
        openIntent.addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);

        int immutableFlags = PendingIntent.FLAG_UPDATE_CURRENT |
                (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M ? PendingIntent.FLAG_IMMUTABLE : 0);
        PendingIntent contentPendingIntent = PendingIntent.getActivity(
                this, notifId, openIntent, immutableFlags
        );

        ShortcutInfoCompat shortcut = new ShortcutInfoCompat.Builder(this, shortcutId)
                .setShortLabel(title)
                .setLongLived(true)
                .setIcon(avatarIcon)
                .setPerson(person)
                .setIntent(openIntent)
                .build();
        ShortcutManagerCompat.pushDynamicShortcut(this, shortcut);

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

        Intent replyIntent = new Intent(this, OrbitDirectReplyReceiver.class);
        replyIntent.putExtra("conversationId", convId);
        replyIntent.putExtra("notifId", notifId);
        PendingIntent replyPendingIntent = PendingIntent.getBroadcast(
                this, notifId + 20000, replyIntent, mutableFlags
        );
        RemoteInput remoteInput = new RemoteInput.Builder(OrbitDirectReplyReceiver.KEY_TEXT_REPLY)
                .setLabel("Trả lời nhanh...")
                .build();
        NotificationCompat.Action replyAction = new NotificationCompat.Action.Builder(
                android.R.drawable.ic_menu_send,
                "Trả lời",
                replyPendingIntent
        ).addRemoteInput(remoteInput).setAllowGeneratedReplies(true).build();

        NotificationCompat.Builder builder = new NotificationCompat.Builder(this, CHANNEL_ID)
                .setSmallIcon(android.R.drawable.stat_notify_chat)
                .setColor(Color.parseColor("#0A49B5"))
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(style)
                .setShortcutId(shortcutId)
                .setBubbleMetadata(bubbleData)
                .setContentIntent(contentPendingIntent)
                .addAction(replyAction)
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

// 7a. OrbitSecureAuthStore.java — Android Keystore-backed EncryptedSharedPreferences for Supabase JWT + Refresh Token
const secureAuthStoreJava = `package app.orbit.messenger;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;
import androidx.security.crypto.EncryptedSharedPreferences;
import androidx.security.crypto.MasterKey;

public final class OrbitSecureAuthStore {
    private static final String SECURE_PREFS_NAME = "orbit_secure_auth";
    private static final String FALLBACK_PREFS_NAME = "orbit_secure_auth_fallback";

    public static final String KEY_SB_URL = "sb_url";
    public static final String KEY_SB_ANON = "sb_anon";
    public static final String KEY_SB_JWT = "sb_jwt";
    public static final String KEY_SB_REFRESH = "sb_refresh";
    public static final String KEY_SB_EXPIRES_AT = "sb_expires_at";
    public static final String KEY_SB_UID = "sb_uid";
    public static final String KEY_SB_NAME = "sb_name";

    private OrbitSecureAuthStore() {}

    public static SharedPreferences getPrefs(Context context) {
        Context appCtx = context.getApplicationContext();
        try {
            MasterKey masterKey = new MasterKey.Builder(appCtx)
                    .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
                    .build();
            return EncryptedSharedPreferences.create(
                    appCtx,
                    SECURE_PREFS_NAME,
                    masterKey,
                    EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
                    EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
            );
        } catch (Exception firstError) {
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                    appCtx.deleteSharedPreferences(SECURE_PREFS_NAME);
                } else {
                    appCtx.getSharedPreferences(SECURE_PREFS_NAME, Context.MODE_PRIVATE).edit().clear().apply();
                }
                MasterKey masterKey = new MasterKey.Builder(appCtx)
                        .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
                        .build();
                return EncryptedSharedPreferences.create(
                        appCtx,
                        SECURE_PREFS_NAME,
                        masterKey,
                        EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
                        EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
                );
            } catch (Exception ignored) {
                return appCtx.getSharedPreferences(FALLBACK_PREFS_NAME, Context.MODE_PRIVATE);
            }
        }
    }

    public static void saveSession(
            Context context,
            String sbUrl,
            String sbAnon,
            String sbJwt,
            String sbRefresh,
            long expiresAtSec,
            String uid,
            String senderName
    ) {
        SharedPreferences prefs = getPrefs(context);
        SharedPreferences.Editor editor = prefs.edit();
        if (sbUrl != null && !sbUrl.isEmpty()) editor.putString(KEY_SB_URL, sbUrl);
        if (sbAnon != null && !sbAnon.isEmpty()) editor.putString(KEY_SB_ANON, sbAnon);
        if (sbJwt != null && !sbJwt.isEmpty()) editor.putString(KEY_SB_JWT, sbJwt);
        if (sbRefresh != null && !sbRefresh.isEmpty()) editor.putString(KEY_SB_REFRESH, sbRefresh);
        if (expiresAtSec > 0) editor.putLong(KEY_SB_EXPIRES_AT, expiresAtSec);
        if (uid != null && !uid.isEmpty()) editor.putString(KEY_SB_UID, uid);
        if (senderName != null && !senderName.isEmpty()) editor.putString(KEY_SB_NAME, senderName);
        editor.apply();
    }

    public static void clearSession(Context context) {
        getPrefs(context).edit().clear().apply();
    }
}
`;
fs.writeFileSync(
  path.join(javaPkgDir, "OrbitSecureAuthStore.java"),
  secureAuthStoreJava,
  "utf8"
);

// 7b. OrbitDirectReplyReceiver.java — Inline Direct Reply with Secure Auto-Refresh Token + Retry + Expired Fallback Notification!
const directReplyJava = `package app.orbit.messenger;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.app.RemoteInput;
import androidx.core.content.ContextCompat;
import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import org.json.JSONObject;

public class OrbitDirectReplyReceiver extends BroadcastReceiver {
    public static final String KEY_TEXT_REPLY = "orbit_key_text_reply";
    private static final Object REFRESH_LOCK = new Object();

    @Override
    public void onReceive(Context context, Intent intent) {
        Bundle remoteInput = RemoteInput.getResultsFromIntent(intent);
        if (remoteInput == null) return;
        CharSequence replyChars = remoteInput.getCharSequence(KEY_TEXT_REPLY);
        if (replyChars == null) return;
        final String replyText = replyChars.toString().trim();
        if (replyText.isEmpty()) return;

        final String convId = intent.getStringExtra("conversationId");
        final int notifId = intent.getIntExtra("notifId", 0);
        if (convId == null || convId.isEmpty() || convId.equals("test")) {
            NotificationManagerCompat.from(context).cancel(notifId);
            return;
        }

        final Context appCtx = context.getApplicationContext();
        final PendingResult pendingResult = goAsync();

        new Thread(() -> {
            try {
                SharedPreferences prefs = OrbitSecureAuthStore.getPrefs(appCtx);
                String sbUrl = prefs.getString(OrbitSecureAuthStore.KEY_SB_URL, "");
                String sbAnon = prefs.getString(OrbitSecureAuthStore.KEY_SB_ANON, "");
                String sbJwt = prefs.getString(OrbitSecureAuthStore.KEY_SB_JWT, "");
                String sbRefresh = prefs.getString(OrbitSecureAuthStore.KEY_SB_REFRESH, "");
                long expiresAt = prefs.getLong(OrbitSecureAuthStore.KEY_SB_EXPIRES_AT, 0L);
                String uid = prefs.getString(OrbitSecureAuthStore.KEY_SB_UID, "");
                String senderName = prefs.getString(OrbitSecureAuthStore.KEY_SB_NAME, "Orbit");

                if (sbUrl.isEmpty() || sbAnon.isEmpty() || uid.isEmpty()) {
                    showSessionExpiredNotification(appCtx, convId, notifId);
                    return;
                }

                long nowSec = System.currentTimeMillis() / 1000L;
                boolean refreshed = false;

                // Proactive refresh if access_token is missing or expiring within 60 seconds
                if (sbJwt.isEmpty() || (expiresAt > 0L && nowSec >= (expiresAt - 60L))) {
                    String freshJwt = refreshAccessTokenLocked(appCtx, sbUrl, sbAnon, sbJwt, sbRefresh);
                    if (freshJwt == null) {
                        showSessionExpiredNotification(appCtx, convId, notifId);
                        return;
                    }
                    sbJwt = freshJwt;
                    refreshed = true;
                }

                int code = postMessageToSupabase(sbUrl, sbAnon, sbJwt, convId, uid, senderName, replyText);

                // Reactive refresh & single retry on 401/403 (token expired or clock skew)
                if ((code == 401 || code == 403) && !refreshed) {
                    String latestRefresh = OrbitSecureAuthStore.getPrefs(appCtx)
                            .getString(OrbitSecureAuthStore.KEY_SB_REFRESH, sbRefresh);
                    String freshJwt = refreshAccessTokenLocked(appCtx, sbUrl, sbAnon, sbJwt, latestRefresh);
                    if (freshJwt == null) {
                        showSessionExpiredNotification(appCtx, convId, notifId);
                        return;
                    }
                    code = postMessageToSupabase(sbUrl, sbAnon, freshJwt, convId, uid, senderName, replyText);
                }

                if (code >= 200 && code < 300) {
                    NotificationManagerCompat.from(appCtx).cancel(notifId);
                } else if (code == 401 || code == 403) {
                    showSessionExpiredNotification(appCtx, convId, notifId);
                } else {
                    showRetryNetworkNotification(appCtx, convId, notifId);
                }
            } catch (Exception ignored) {
                showRetryNetworkNotification(appCtx, convId, notifId);
            } finally {
                pendingResult.finish();
            }
        }).start();
    }

    private int postMessageToSupabase(
            String sbUrl,
            String sbAnon,
            String sbJwt,
            String convId,
            String uid,
            String senderName,
            String replyText
    ) throws Exception {
        HttpURLConnection conn = null;
        try {
            URL endpoint = new URL(sbUrl.replaceAll("/$", "") + "/rest/v1/messages");
            conn = (HttpURLConnection) endpoint.openConnection();
            conn.setRequestMethod("POST");
            conn.setConnectTimeout(7000);
            conn.setReadTimeout(7000);
            conn.setDoOutput(true);
            conn.setRequestProperty("apikey", sbAnon);
            conn.setRequestProperty("Authorization", "Bearer " + sbJwt);
            conn.setRequestProperty("Content-Type", "application/json");
            conn.setRequestProperty("Prefer", "return=minimal");

            JSONObject payload = new JSONObject();
            payload.put("conversation_id", convId);
            payload.put("sender_id", uid);
            payload.put("sender_name", senderName);
            payload.put("content", replyText);
            payload.put("image_url", "");
            payload.put("audio_url", "");

            byte[] bytes = payload.toString().getBytes(StandardCharsets.UTF_8);
            try (OutputStream os = conn.getOutputStream()) {
                os.write(bytes);
            }
            return conn.getResponseCode();
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private String refreshAccessTokenLocked(
            Context context,
            String sbUrl,
            String sbAnon,
            String failedJwt,
            String fallbackRefresh
    ) {
        synchronized (REFRESH_LOCK) {
            SharedPreferences prefs = OrbitSecureAuthStore.getPrefs(context);
            String currentJwt = prefs.getString(OrbitSecureAuthStore.KEY_SB_JWT, "");
            long currentExp = prefs.getLong(OrbitSecureAuthStore.KEY_SB_EXPIRES_AT, 0L);
            long nowSec = System.currentTimeMillis() / 1000L;

            // If another concurrent reply already refreshed the token, reuse it directly
            if (!currentJwt.isEmpty() && !currentJwt.equals(failedJwt) && currentExp > nowSec + 60L) {
                return currentJwt;
            }

            String refreshToken = prefs.getString(OrbitSecureAuthStore.KEY_SB_REFRESH, fallbackRefresh);
            if (refreshToken == null || refreshToken.isEmpty()) {
                return null;
            }

            HttpURLConnection conn = null;
            try {
                URL endpoint = new URL(sbUrl.replaceAll("/$", "") + "/auth/v1/token?grant_type=refresh_token");
                conn = (HttpURLConnection) endpoint.openConnection();
                conn.setRequestMethod("POST");
                conn.setConnectTimeout(7000);
                conn.setReadTimeout(7000);
                conn.setDoOutput(true);
                conn.setRequestProperty("apikey", sbAnon);
                conn.setRequestProperty("Content-Type", "application/json");

                JSONObject body = new JSONObject();
                body.put("refresh_token", refreshToken);
                byte[] bytes = body.toString().getBytes(StandardCharsets.UTF_8);
                try (OutputStream os = conn.getOutputStream()) {
                    os.write(bytes);
                }

                int status = conn.getResponseCode();
                if (status < 200 || status >= 300) {
                    if (status == 400 || status == 401 || status == 403) {
                        // Refresh token revoked/expired: wipe stale tokens
                        prefs.edit()
                                .remove(OrbitSecureAuthStore.KEY_SB_JWT)
                                .remove(OrbitSecureAuthStore.KEY_SB_REFRESH)
                                .remove(OrbitSecureAuthStore.KEY_SB_EXPIRES_AT)
                                .apply();
                    }
                    return null;
                }

                String rawJson = readStream(conn.getInputStream());
                JSONObject json = new JSONObject(rawJson);
                String newAccess = json.optString("access_token", "");
                String newRefresh = json.optString("refresh_token", refreshToken);
                long newExpiresAt = json.optLong("expires_at", 0L);
                if (newExpiresAt <= 0L) {
                    long expiresIn = json.optLong("expires_in", 3600L);
                    newExpiresAt = nowSec + expiresIn;
                }

                if (newAccess.isEmpty()) return null;

                prefs.edit()
                        .putString(OrbitSecureAuthStore.KEY_SB_JWT, newAccess)
                        .putString(OrbitSecureAuthStore.KEY_SB_REFRESH, newRefresh)
                        .putLong(OrbitSecureAuthStore.KEY_SB_EXPIRES_AT, newExpiresAt)
                        .apply();
                return newAccess;
            } catch (Exception ignored) {
                return null;
            } finally {
                if (conn != null) conn.disconnect();
            }
        }
    }

    private String readStream(InputStream in) throws Exception {
        StringBuilder sb = new StringBuilder();
        try (BufferedReader reader = new BufferedReader(new InputStreamReader(in, StandardCharsets.UTF_8))) {
            String line;
            while ((line = reader.readLine()) != null) {
                sb.append(line);
            }
        }
        return sb.toString();
    }

    private void ensureChannel(Context context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) return;
            if (nm.getNotificationChannel(OrbitFirebaseMessagingService.CHANNEL_ID) == null) {
                NotificationChannel channel = new NotificationChannel(
                        OrbitFirebaseMessagingService.CHANNEL_ID,
                        "Tin nhắn Orbit",
                        NotificationManager.IMPORTANCE_HIGH
                );
                nm.createNotificationChannel(channel);
            }
        }
    }

    private void showSessionExpiredNotification(Context context, String convId, int notifId) {
        postFallbackNotification(
                context,
                convId,
                notifId,
                "Phiên đăng nhập Orbit đã hết hạn",
                "Chạm để mở lại Orbit và gửi tin nhắn của bạn."
        );
    }

    private void showRetryNetworkNotification(Context context, String convId, int notifId) {
        postFallbackNotification(
                context,
                convId,
                notifId,
                "Chưa gửi được trả lời nhanh",
                "Kiểm tra mạng hoặc chạm để mở Orbit gửi lại."
        );
    }

    private void postFallbackNotification(
            Context context,
            String convId,
            int notifId,
            String title,
            String body
    ) {
        if (Build.VERSION.SDK_INT >= 33 &&
                ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS)
                        != PackageManager.PERMISSION_GRANTED) {
            return;
        }
        ensureChannel(context);
        Intent openIntent = new Intent(context, MainActivity.class);
        openIntent.setAction(Intent.ACTION_VIEW);
        openIntent.putExtra("conversationId", convId);
        openIntent.addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);

        int flags = PendingIntent.FLAG_UPDATE_CURRENT |
                (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M ? PendingIntent.FLAG_IMMUTABLE : 0);
        PendingIntent pi = PendingIntent.getActivity(context, notifId + 30000, openIntent, flags);

        NotificationCompat.Builder builder = new NotificationCompat.Builder(
                context,
                OrbitFirebaseMessagingService.CHANNEL_ID
        )
                .setSmallIcon(android.R.drawable.stat_notify_chat)
                .setColor(Color.parseColor("#0A49B5"))
                .setContentTitle(title)
                .setContentText(body)
                .setContentIntent(pi)
                .setAutoCancel(true)
                .setPriority(NotificationCompat.PRIORITY_HIGH);

        NotificationManagerCompat.from(context).notify(notifId, builder.build());
    }
}
`;
fs.writeFileSync(
  path.join(javaPkgDir, "OrbitDirectReplyReceiver.java"),
  directReplyJava,
  "utf8"
);

// 8. MainActivity.java
const mainActivityJava = `package app.orbit.messenger;

import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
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

        if (this.bridge != null && this.bridge.getWebView() != null) {
            this.bridge.getWebView().addJavascriptInterface(new OrbitNativeBridge(), "OrbitNative");
            this.bridge.getWebView().setWebChromeClient(new BridgeWebChromeClient(this.bridge) {
                @Override
                public void onPermissionRequest(final PermissionRequest request) {
                    runOnUiThread(() -> request.grant(request.getResources()));
                }
            });
        }

        requestOrbitPermissions();
        fetchFcmToken();
    }

    @Override
    public void onResume() {
        super.onResume();
        injectFcmTokenToWeb(cachedFcmToken);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        String convId = intent != null ? intent.getStringExtra("conversationId") : null;
        if (convId != null && !convId.isEmpty() && !convId.equals("test")
                && this.bridge != null && this.bridge.getWebView() != null) {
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

        @JavascriptInterface
        public boolean canDrawOverlays() {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return true;
            return Settings.canDrawOverlays(MainActivity.this);
        }

        @JavascriptInterface
        public void openOverlaySettings() {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                Intent intent = new Intent(
                        Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                        Uri.parse("package:" + getPackageName())
                );
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(intent);
            }
        }

        @JavascriptInterface
        public void syncAuthSessionFull(
                String sbUrl,
                String sbAnon,
                String sbJwt,
                String uid,
                String senderName,
                String sbRefresh,
                String expiresAtSecStr
        ) {
            long expiresAtSec = 0L;
            try {
                if (expiresAtSecStr != null && !expiresAtSecStr.isEmpty()) {
                    expiresAtSec = Long.parseLong(expiresAtSecStr);
                }
            } catch (NumberFormatException ignored) {}
            OrbitSecureAuthStore.saveSession(
                    MainActivity.this,
                    sbUrl,
                    sbAnon,
                    sbJwt,
                    sbRefresh,
                    expiresAtSec,
                    uid,
                    senderName
            );
        }

        @JavascriptInterface
        public void syncAuthSession(
                String sbUrl,
                String sbAnon,
                String sbJwt,
                String uid,
                String senderName
        ) {
            OrbitSecureAuthStore.saveSession(
                    MainActivity.this,
                    sbUrl,
                    sbAnon,
                    sbJwt,
                    "",
                    0L,
                    uid,
                    senderName
            );
        }

        @JavascriptInterface
        public void clearAuthSession() {
            OrbitSecureAuthStore.clearSession(MainActivity.this);
        }

        @JavascriptInterface
        public void showTestBubble(String convId, String senderName, String body, String avatarUrl) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && !Settings.canDrawOverlays(MainActivity.this)) {
                return;
            }
            Intent svc = new Intent(MainActivity.this, OrbitBubbleOverlayService.class);
            svc.putExtra("conversationId", convId != null ? convId : "test");
            svc.putExtra("senderName", senderName != null ? senderName : "Orbit");
            svc.putExtra("body", body != null ? body : "Test bong bóng!");
            svc.putExtra("avatarUrl", avatarUrl != null ? avatarUrl : "");
            startService(svc);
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
  "Patched AndroidManifest, Gradle, MainActivity, BubbleChatActivity, Messenger-style OrbitBubbleOverlayService & OrbitFirebaseMessagingService successfully."
);
