import fs from "node:fs";
import path from "node:path";

const manifestPath = path.join(
  "android",
  "app",
  "src",
  "main",
  "AndroidManifest.xml"
);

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
fs.writeFileSync(manifestPath, xml, "utf8");

// Patch MainActivity.java so Android requests runtime permissions and grants WebRTC getUserMedia inside WebView
const mainActPath = path.join(
  "android",
  "app",
  "src",
  "main",
  "java",
  "app",
  "orbit",
  "messenger",
  "MainActivity.java"
);

const javaCode = `package app.orbit.messenger;

import android.Manifest;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import android.webkit.PermissionRequest;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebChromeClient;
import java.util.ArrayList;
import java.util.List;

public class MainActivity extends BridgeActivity {
    private static final int ORBIT_PERM_CODE = 2026;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        requestOrbitPermissions();
    }

    @Override
    public void onStart() {
        super.onStart();
        if (this.bridge != null && this.bridge.getWebView() != null) {
            this.bridge.getWebView().setWebChromeClient(new BridgeWebChromeClient(this.bridge) {
                @Override
                public void onPermissionRequest(final PermissionRequest request) {
                    runOnUiThread(() -> request.grant(request.getResources()));
                }
            });
        }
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
            ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            needed.add(Manifest.permission.POST_NOTIFICATIONS);
        }
        if (!needed.isEmpty()) {
            ActivityCompat.requestPermissions(this, needed.toArray(new String[0]), ORBIT_PERM_CODE);
        }
    }
}
`;

fs.mkdirSync(path.dirname(mainActPath), { recursive: true });
fs.writeFileSync(mainActPath, javaCode, "utf8");
console.log("Patched AndroidManifest.xml and MainActivity.java successfully.");
