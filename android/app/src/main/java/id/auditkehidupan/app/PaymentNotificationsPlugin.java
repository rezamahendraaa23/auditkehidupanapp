package id.auditkehidupan.app;

import android.Manifest;
import android.content.ComponentName;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.provider.Settings;
import androidx.core.app.NotificationManagerCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.util.HashSet;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Bridge between the payment-notification reader and the web app:
 * access status and settings shortcut, the local queue of suggestions, the suggestion
 * the app was opened from, and live events ("suggestion", "suggestionRemoved",
 * "suggestionTapped").
 */
@CapacitorPlugin(
    name = "PaymentNotifications",
    permissions = { @Permission(strings = { Manifest.permission.POST_NOTIFICATIONS }, alias = "notifications") }
)
public class PaymentNotificationsPlugin extends Plugin {

    private static volatile PaymentNotificationsPlugin instance;
    /** Suggestion the app was opened from, until the web app asks for it */
    private static volatile String pendingLaunchId;

    @Override
    public void load() {
        instance = this;
    }

    @Override
    protected void handleOnDestroy() {
        if (instance == this) instance = null;
        super.handleOnDestroy();
    }

    static void emitNew(JSONObject item) {
        PaymentNotificationsPlugin p = instance;
        if (p == null) return;
        try {
            p.notifyListeners("suggestion", JSObject.fromJSONObject(item));
        } catch (Exception ignored) {
            // The app reads the queue again on its next resume
        }
    }

    static void emitRemoved(String id) {
        PaymentNotificationsPlugin p = instance;
        if (p == null) return;
        JSObject data = new JSObject();
        data.put("id", id);
        p.notifyListeners("suggestionRemoved", data);
    }

    /** Called by MainActivity when RÉKA was opened from a suggestion notification */
    static void handleLaunch(String id) {
        pendingLaunchId = id;
        PaymentNotificationsPlugin p = instance;
        if (p == null) return;
        JSObject data = new JSObject();
        data.put("id", id);
        p.notifyListeners("suggestionTapped", data);
    }

    @PluginMethod
    public void getStatus(PluginCall call) {
        JSObject res = new JSObject();
        Set<String> enabled = NotificationManagerCompat.getEnabledListenerPackages(getContext());
        res.put("listenerEnabled", enabled.contains(getContext().getPackageName()));
        res.put("postEnabled", NotificationManagerCompat.from(getContext()).areNotificationsEnabled());
        call.resolve(res);
    }

    /** Opens Android's "Akses notifikasi" screen (straight to RÉKA where supported) */
    @PluginMethod
    public void openListenerSettings(PluginCall call) {
        Intent intent;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            intent = new Intent(Settings.ACTION_NOTIFICATION_LISTENER_DETAIL_SETTINGS);
            intent.putExtra(
                Settings.EXTRA_NOTIFICATION_LISTENER_COMPONENT_NAME,
                new ComponentName(getContext(), PaymentNotificationService.class).flattenToString()
            );
        } else {
            intent = new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS);
        }
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            getActivity().startActivity(intent);
        } catch (Exception e) {
            Intent fallback = new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS);
            fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getActivity().startActivity(fallback);
        }
        call.resolve();
    }

    /**
     * RÉKA's own "App info" screen. Android 13+ blocks notification access for apps
     * installed outside the Play Store until "Allow restricted settings" is chosen in the
     * three-dot menu there.
     */
    @PluginMethod
    public void openAppDetails(PluginCall call) {
        Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
        intent.setData(android.net.Uri.fromParts("package", getContext().getPackageName(), null));
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            getActivity().startActivity(intent);
            call.resolve();
        } catch (Exception e) {
            call.reject("Could not open app info", e);
        }
    }

    /** Android 13+: RÉKA needs permission to post its own "Catat?" notifications */
    @PluginMethod
    public void requestPostPermission(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU
            || getPermissionState("notifications") == PermissionState.GRANTED) {
            resolvePost(call);
            return;
        }
        requestPermissionForAlias("notifications", call, "postPermissionCallback");
    }

    @PermissionCallback
    private void postPermissionCallback(PluginCall call) {
        resolvePost(call);
    }

    private void resolvePost(PluginCall call) {
        JSObject res = new JSObject();
        res.put("postEnabled", NotificationManagerCompat.from(getContext()).areNotificationsEnabled());
        call.resolve(res);
    }

    @PluginMethod
    public void getPending(PluginCall call) {
        SharedPreferences prefs = getContext().getSharedPreferences(PaymentNotificationService.PREFS, 0);
        JSArray items = new JSArray();
        try {
            JSONArray queue = new JSONArray(prefs.getString(PaymentNotificationService.KEY_QUEUE, "[]"));
            for (int i = 0; i < queue.length(); i++) items.put(queue.getJSONObject(i));
        } catch (Exception ignored) {
            // Corrupt queue: report it empty
        }
        JSObject res = new JSObject();
        res.put("items", items);
        res.put("launchId", pendingLaunchId);
        pendingLaunchId = null;
        call.resolve(res);
    }

    @PluginMethod
    public void remove(PluginCall call) {
        JSArray ids = call.getArray("ids");
        Set<String> set = new HashSet<>();
        if (ids != null) {
            for (int i = 0; i < ids.length(); i++) {
                String id = ids.optString(i, null);
                if (id != null) set.add(id);
            }
        }
        if (!set.isEmpty()) PaymentNotificationService.removeFromQueue(getContext(), set);
        call.resolve();
    }
}
