package id.auditkehidupan.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import java.util.Collections;

/** "Abaikan" on RÉKA's suggestion notification: drop it from the queue and close it. */
public class SuggestionActionReceiver extends BroadcastReceiver {
    static final String ACTION_DISMISS = "id.auditkehidupan.app.SUGGESTION_DISMISS";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null || !ACTION_DISMISS.equals(intent.getAction())) return;
        String id = intent.getStringExtra(PaymentNotificationService.EXTRA_SUGGESTION_ID);
        if (id == null) return;
        PaymentNotificationService.removeFromQueue(context, Collections.singleton(id));
        PaymentNotificationsPlugin.emitRemoved(id);
    }
}
