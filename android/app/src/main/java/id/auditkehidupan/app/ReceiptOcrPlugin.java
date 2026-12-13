package id.auditkehidupan.app;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Rect;
import android.util.Base64;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.Text;
import com.google.mlkit.vision.text.TextRecognition;
import com.google.mlkit.vision.text.TextRecognizer;
import com.google.mlkit.vision.text.latin.TextRecognizerOptions;

/**
 * On-device offline receipt OCR using Google ML Kit Text Recognition.
 * Returns both full text and per-line bounding boxes so the TypeScript
 * receipt parser can align left item columns with right price columns accurately.
 */
@CapacitorPlugin(name = "ReceiptOcr")
public class ReceiptOcrPlugin extends Plugin {
    private TextRecognizer recognizer;

    private synchronized TextRecognizer getRecognizer() {
        if (recognizer == null) {
            recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS);
        }
        return recognizer;
    }

    @PluginMethod
    public void recognizeImage(PluginCall call) {
        String rawBase64 = call.getString("base64", "");
        if (rawBase64 == null || rawBase64.trim().isEmpty()) {
            call.reject("Data gambar kosong.");
            return;
        }

        String cleanBase64 = rawBase64.trim();
        int commaIdx = cleanBase64.indexOf(',');
        if (commaIdx >= 0) {
            cleanBase64 = cleanBase64.substring(commaIdx + 1);
        }

        final byte[] bytes;
        try {
            bytes = Base64.decode(cleanBase64, Base64.DEFAULT);
        } catch (IllegalArgumentException e) {
            call.reject("Format gambar base64 tidak valid.");
            return;
        }

        BitmapFactory.Options opts = new BitmapFactory.Options();
        opts.inPreferredConfig = Bitmap.Config.ARGB_8888;
        final Bitmap bitmap = BitmapFactory.decodeByteArray(bytes, 0, bytes.length, opts);
        if (bitmap == null) {
            call.reject("Gagal membaca file gambar struk.");
            return;
        }

        final int width = bitmap.getWidth();
        final int height = bitmap.getHeight();
        InputImage inputImage = InputImage.fromBitmap(bitmap, 0);

        getRecognizer()
            .process(inputImage)
            .addOnSuccessListener(visionText -> {
                JSArray linesArray = new JSArray();
                for (Text.TextBlock block : visionText.getTextBlocks()) {
                    for (Text.Line line : block.getLines()) {
                        String text = line.getText();
                        if (text == null || text.trim().isEmpty()) continue;
                        Rect box = line.getBoundingBox();
                        JSObject lineObj = new JSObject();
                        lineObj.put("text", text.trim());
                        if (box != null) {
                            lineObj.put("left", box.left);
                            lineObj.put("top", box.top);
                            lineObj.put("right", box.right);
                            lineObj.put("bottom", box.bottom);
                        } else {
                            lineObj.put("left", 0);
                            lineObj.put("top", 0);
                            lineObj.put("right", 0);
                            lineObj.put("bottom", 0);
                        }
                        linesArray.put(lineObj);
                    }
                }

                JSObject result = new JSObject();
                result.put("text", visionText.getText() != null ? visionText.getText() : "");
                result.put("width", width);
                result.put("height", height);
                result.put("lines", linesArray);

                bitmap.recycle();
                call.resolve(result);
            })
            .addOnFailureListener(e -> {
                bitmap.recycle();
                String msg = e.getMessage() != null ? e.getMessage() : "Gagal menjalankan OCR lokal.";
                call.reject(msg);
            });
    }

    @Override
    protected void handleOnDestroy() {
        if (recognizer != null) {
            recognizer.close();
            recognizer = null;
        }
        super.handleOnDestroy();
    }
}
