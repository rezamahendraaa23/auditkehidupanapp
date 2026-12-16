package id.auditkehidupan.app;

import android.animation.Animator;
import android.animation.AnimatorListenerAdapter;
import android.animation.ValueAnimator;
import android.annotation.SuppressLint;
import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.PathMeasure;
import android.graphics.RectF;
import android.graphics.Typeface;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewAnimationUtils;
import android.view.animation.LinearInterpolator;
import android.view.animation.PathInterpolator;

/**
 * The opening story that plays once the web app is ready (Android 12+), drawn with Canvas on
 * the splash colour, so it continues the native splash instead of being a second splash:
 * RÉKA is drawn stroke by stroke, a gold grain of rice falls onto the É and bounces, melts into
 * Réka's two capsule eyes that open, glance left and right and squint in a smile, then this view
 * closes like an iris into her eyes and the app is underneath. A tap skips straight to the iris.
 *
 * Geometry is the wordmark from design-preview/reka-sunda/splash.html (viewBox -2 -26 182 80).
 */
final class SplashStoryView extends View {

    /* Timeline in ms; the iris starts at STORY_MS and takes IRIS_MS (about 2.5 s in all) */
    private static final long[] LETTER_START = {0, 80, 160, 240};
    private static final long LETTER_MS = 460;
    private static final long GRAIN_FALL_START = 520, GRAIN_FALL_MS = 480;
    private static final long TAGLINE_START = 760, TAGLINE_MS = 500;
    private static final long GRAIN_MELT_START = 1040, GRAIN_MELT_MS = 200;
    private static final long EYES_OPEN_START = 1100, EYES_OPEN_MS = 280;
    private static final long GLANCE_START = 1380, GLANCE_MS = 440;
    private static final long SMILE_START = 1780, SMILE_MS = 180;
    static final long STORY_MS = 1960;
    static final long IRIS_MS = 560;

    private static final int INK = 0xFFEDEAE3;
    private static final int ACCENT = 0xFFC9B37E;
    private static final int TEXT_2 = 0xFFABA79E;
    private static final String TAGLINE = "Merancang keuangan, mengendalikan kehidupan.";

    /* Wordmark centre in viewBox units, and where Réka's eyes sit (above the É) */
    private static final float VB_CX = 89f, VB_CY = 14f;
    private static final float GRAIN_X = 66f, GRAIN_Y = -15f;
    private static final float EYES_Y = GRAIN_Y - 2.5f;

    private final Runnable onDone;
    private final float density;
    private final Paint stroke = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint fill = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint text = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Path[][] letters;
    private final float[][] contourLengths;
    private final float[] letterLengths;
    private final Path grain = new Path();
    private final Path segment = new Path();
    private final RectF eyeRect = new RectF();
    private final PathInterpolator drawEase = new PathInterpolator(0.16f, 1f, 0.3f, 1f);
    private final PathInterpolator irisEase = new PathInterpolator(0.7f, 0f, 0.2f, 1f);

    private ValueAnimator story;
    private float t = 0f;
    private boolean started = false;
    private boolean irisStarted = false;
    private boolean finished = false;

    SplashStoryView(Context context, int background, Runnable onDone) {
        super(context);
        this.onDone = onDone;
        density = context.getResources().getDisplayMetrics().density;
        setBackgroundColor(background);
        setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS);

        stroke.setStyle(Paint.Style.STROKE);
        stroke.setStrokeWidth(8f);
        stroke.setStrokeCap(Paint.Cap.BUTT);
        stroke.setStrokeJoin(Paint.Join.MITER);
        stroke.setColor(INK);
        fill.setStyle(Paint.Style.FILL);
        text.setColor(TEXT_2);
        text.setTextAlign(Paint.Align.CENTER);
        text.setTypeface(Typeface.create("sans-serif", Typeface.NORMAL));
        text.setTextSize(13.5f * context.getResources().getDisplayMetrics().scaledDensity);

        letters = new Path[][] {
            // R
            {poly(4, 48, 4, 4, 26, 4, 34, 12, 34, 18, 26, 26, 8, 26), poly(22, 26, 36, 48)},
            // É (the accent is the grain)
            {poly(50, 0, 50, 48), poly(60, 4, 80, 4), poly(60, 24, 76, 24), poly(60, 44, 80, 44)},
            // K
            {poly(94, 0, 94, 48), poly(128, 0, 100, 24, 128, 48)},
            // A
            {poly(136, 48, 156, 2, 176, 48)},
        };
        contourLengths = new float[letters.length][];
        letterLengths = new float[letters.length];
        for (int i = 0; i < letters.length; i++) {
            contourLengths[i] = new float[letters[i].length];
            for (int j = 0; j < letters[i].length; j++) {
                float len = new PathMeasure(letters[i][j], false).getLength();
                contourLengths[i][j] = len;
                letterLengths[i] += len;
            }
        }
        grain.moveTo(0, -7);
        grain.cubicTo(4, -4, 4, 4, 0, 7);
        grain.cubicTo(-4, 4, -4, -4, 0, -7);
        grain.close();
    }

    private static Path poly(float... xy) {
        Path p = new Path();
        p.moveTo(xy[0], xy[1]);
        for (int i = 2; i < xy.length; i += 2) p.lineTo(xy[i], xy[i + 1]);
        return p;
    }

    private static float clamp01(float v) {
        return v < 0f ? 0f : (v > 1f ? 1f : v);
    }

    private float phase(long start, long duration) {
        return clamp01((t - start) / duration);
    }

    /** easeOutBack: passes the target and settles back, which reads as a small bounce */
    private static float back(float x) {
        float c1 = 2.2f, c3 = c1 + 1f, u = x - 1f;
        return 1f + c3 * u * u * u + c1 * u * u;
    }

    private static float smooth(float x) {
        return x * x * (3f - 2f * x);
    }

    private float scale() {
        return (220f * density) / 182f;
    }

    private float eyesScreenX() {
        return getWidth() / 2f + (GRAIN_X - VB_CX) * scale();
    }

    private float eyesScreenY() {
        return getHeight() / 2f + (EYES_Y - VB_CY) * scale();
    }

    @Override
    protected void onSizeChanged(int w, int h, int oldw, int oldh) {
        super.onSizeChanged(w, h, oldw, oldh);
        if (!started && w > 0 && h > 0) {
            started = true;
            float maxText = w - 48f * density;
            if (text.measureText(TAGLINE) > maxText) {
                text.setTextSize(text.getTextSize() * maxText / text.measureText(TAGLINE));
            }
            post(this::startStory);
        }
    }

    private void startStory() {
        story = ValueAnimator.ofFloat(0f, STORY_MS);
        story.setDuration(STORY_MS);
        story.setInterpolator(new LinearInterpolator());
        story.addUpdateListener(a -> {
            t = (float) a.getAnimatedValue();
            invalidate();
        });
        story.addListener(new AnimatorListenerAdapter() {
            @Override
            public void onAnimationEnd(Animator animation) {
                startIris();
            }
        });
        story.start();
    }

    /** Close like an iris into Réka's eyes; the app is already drawn underneath */
    private void startIris() {
        if (irisStarted) return;
        irisStarted = true;
        t = STORY_MS;
        invalidate();
        float cx = eyesScreenX(), cy = eyesScreenY();
        float r = (float) Math.hypot(Math.max(cx, getWidth() - cx), Math.max(cy, getHeight() - cy));
        try {
            Animator iris = ViewAnimationUtils.createCircularReveal(this, (int) cx, (int) cy, r, 0f);
            iris.setDuration(IRIS_MS);
            iris.setInterpolator(irisEase);
            iris.addListener(new AnimatorListenerAdapter() {
                @Override
                public void onAnimationEnd(Animator animation) {
                    finish();
                }
            });
            iris.start();
        } catch (RuntimeException e) {
            animate().alpha(0f).setDuration(250).withEndAction(this::finish).start();
        }
    }

    void finish() {
        if (finished) return;
        finished = true;
        if (story != null) story.cancel();
        setVisibility(GONE);
        onDone.run();
    }

    @SuppressLint("ClickableViewAccessibility")
    @Override
    public boolean onTouchEvent(MotionEvent event) {
        // While the story plays a tap skips to the iris; during the iris touches go to the app
        if (irisStarted) return false;
        if (event.getActionMasked() == MotionEvent.ACTION_DOWN) {
            if (story != null) story.cancel();
            startIris();
        }
        return true;
    }

    @Override
    protected void onDraw(Canvas canvas) {
        super.onDraw(canvas);
        float s = scale();
        float w = getWidth(), h = getHeight();

        // Tagline, in screen units under the wordmark
        float tag = drawEase.getInterpolation(phase(TAGLINE_START, TAGLINE_MS));
        if (tag > 0f) {
            text.setAlpha((int) (255 * tag));
            canvas.drawText(TAGLINE, w / 2f, h / 2f + 74f * density + (1f - tag) * 8f * density, text);
        }

        canvas.save();
        canvas.translate(w / 2f - VB_CX * s, h / 2f - VB_CY * s);
        canvas.scale(s, s);

        // 1. The letters draw themselves, one after another
        for (int i = 0; i < letters.length; i++) {
            float p = drawEase.getInterpolation(phase(LETTER_START[i], LETTER_MS));
            if (p <= 0f) continue;
            if (p >= 1f) {
                for (Path c : letters[i]) canvas.drawPath(c, stroke);
                continue;
            }
            float left = p * letterLengths[i];
            for (int j = 0; j < letters[i].length && left > 0f; j++) {
                float len = contourLengths[i][j];
                float take = Math.min(len, left);
                segment.reset();
                new PathMeasure(letters[i][j], false).getSegment(0f, take, segment, true);
                canvas.drawPath(segment, stroke);
                left -= take;
            }
        }

        canvas.translate(GRAIN_X, GRAIN_Y);

        // 2. The grain falls onto the É with a bounce, then melts where the eyes open
        float fall = phase(GRAIN_FALL_START, GRAIN_FALL_MS);
        float melt = smooth(phase(GRAIN_MELT_START, GRAIN_MELT_MS));
        if (fall > 0f && melt < 1f) {
            float alpha = clamp01(fall / 0.55f) * (1f - melt);
            float dy = -70f * (1f - back(fall));
            canvas.save();
            canvas.translate(0f, dy);
            canvas.rotate(30f * (1f - melt));
            float sc = 1f - 0.6f * melt;
            canvas.scale(sc, sc);
            fill.setColor(ACCENT);
            fill.setAlpha((int) (255 * alpha));
            canvas.drawPath(grain, fill);
            canvas.restore();
        }

        // 3. Réka's eyes open, glance left and right, then squint in a smile
        float open = phase(EYES_OPEN_START, EYES_OPEN_MS);
        if (open > 0f) {
            float openY = Math.max(0f, back(open));
            float g = phase(GLANCE_START, GLANCE_MS);
            float glance;
            if (g < 0.25f) glance = -3f * smooth(g / 0.25f);
            else if (g < 0.75f) glance = -3f + 6f * smooth((g - 0.25f) / 0.5f);
            else glance = 3f * (1f - smooth((g - 0.75f) / 0.25f));
            float smile = smooth(phase(SMILE_START, SMILE_MS));
            float sy = openY * (1f - 0.65f * smile);
            float lift = -2.5f * smile;
            fill.setColor(INK);
            fill.setAlpha(255);
            drawEye(canvas, -7.5f + glance, -2.5f + lift, sy);
            drawEye(canvas, 7.5f + glance, -2.5f + lift, sy);
        }
        canvas.restore();
    }

    private void drawEye(Canvas canvas, float cx, float cy, float scaleY) {
        float halfH = 8.5f * scaleY;
        if (halfH <= 0.05f) return;
        eyeRect.set(cx - 3.5f, cy - halfH, cx + 3.5f, cy + halfH);
        float r = Math.min(3.5f, halfH);
        canvas.drawRoundRect(eyeRect, 3.5f, r, fill);
    }
}
