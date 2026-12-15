package id.auditkehidupan.app;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * The web app calls ready() once its first real screen has been drawn; until then the
 * native splash stays up, so opening the app never shows a blank or half-loaded page.
 */
@CapacitorPlugin(name = "AppSplash")
public class AppSplashPlugin extends Plugin {

    private static volatile boolean appReady = false;

    static boolean isAppReady() {
        return appReady;
    }

    static void markReady() {
        appReady = true;
    }

    static void reset() {
        appReady = false;
    }

    @PluginMethod
    public void ready(PluginCall call) {
        markReady();
        call.resolve();
    }
}
