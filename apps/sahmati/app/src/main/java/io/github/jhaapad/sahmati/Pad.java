package io.github.jhaapad.sahmati;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Path;
import android.view.MotionEvent;
import android.view.View;

/** A box to sign in with a finger. */
public final class Pad extends View {
    final Path path = new Path(); final Paint ink = new Paint(Paint.ANTI_ALIAS_FLAG), line = new Paint(); boolean used;
    public Pad(Context c) {
        super(c);
        ink.setColor(Color.BLACK); ink.setStyle(Paint.Style.STROKE); ink.setStrokeWidth(4 * getResources().getDisplayMetrics().density); ink.setStrokeCap(Paint.Cap.ROUND); ink.setStrokeJoin(Paint.Join.ROUND);
        line.setColor(0xffbbbbbb); line.setStrokeWidth(2);
        setBackgroundColor(Color.WHITE);
    }
    @Override protected void onDraw(Canvas c) { float y = getHeight() * 0.78f; c.drawLine(getWidth() * 0.06f, y, getWidth() * 0.94f, y, line); c.drawPath(path, ink); }
    @Override public boolean onTouchEvent(MotionEvent e) {
        getParent().requestDisallowInterceptTouchEvent(true);
        if (e.getAction() == MotionEvent.ACTION_DOWN) path.moveTo(e.getX(), e.getY());
        else if (e.getAction() == MotionEvent.ACTION_MOVE) { for (int i = 0; i < e.getHistorySize(); i++) path.lineTo(e.getHistoricalX(i), e.getHistoricalY(i)); path.lineTo(e.getX(), e.getY()); used = true; }
        invalidate(); return true;
    }
    public void clear() { path.reset(); used = false; invalidate(); }
    public Bitmap image() { Bitmap b = Bitmap.createBitmap(Math.max(1, getWidth()), Math.max(1, getHeight()), Bitmap.Config.ARGB_8888); Canvas c = new Canvas(b); c.drawColor(Color.WHITE); c.drawPath(path, ink); return b; }
}
