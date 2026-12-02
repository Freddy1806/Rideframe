// RIDEFRAME Strength: one View for every screen. The Flow decides which screen shows (like js/watchflow.js), so the
// view stack stays one deep: BACK on the start screen leaves the app, every other BACK is the flow's.
// DRAFT, NOT COMPILED YET.
import Toybox.Graphics;
import Toybox.Lang;
import Toybox.System;
import Toybox.Time;
import Toybox.WatchUi;

class FlowView extends WatchUi.View {
    var flow as Flow;
    var app;
    var pal as Palette;

    function initialize(f as Flow, a) {
        View.initialize();
        flow = f; app = a; pal = new Palette();
    }
    function onUpdate(dc as Dc) as Void {
        var t = Time.now().value();
        app.drawnSec = t; // 27.11.6: RideframeApp.onTick redraws when the second changes
        var t0 = System.getTimer();
        try { Draw.screen(dc, flow, pal, t, app.summary); } // 1.13.4: the crash guard (RideframeApp.guard): a frame that throws draws the fallback
        catch (ex) { app.guard("draw", ex); fallback(dc); }
        app.frameDone(System.getTimer() - t0); // 1.13.1: the frame's cost (Draw.screen; the display's own refresh is not in it)
    }
    // 1.13.4: the ride's time (if one records) and "ERR" in small text; nothing more that could throw again
    function fallback(dc as Dc) as Void {
        try {
            var w = dc.getWidth(), h = dc.getHeight(), s = app.rideSec();
            dc.setColor(Graphics.COLOR_WHITE, Graphics.COLOR_BLACK);
            dc.clear();
            if (s >= 0) { dc.drawText(w / 2, h / 2, Graphics.FONT_NUMBER_MEDIUM, Draw.clock(s), Graphics.TEXT_JUSTIFY_CENTER | Graphics.TEXT_JUSTIFY_VCENTER); }
            dc.drawText(w / 2, h * 3 / 4, Graphics.FONT_XTINY, "ERR", Graphics.TEXT_JUSTIFY_CENTER);
        } catch (ex) { System.println("draw: fallback"); }
    }
}
