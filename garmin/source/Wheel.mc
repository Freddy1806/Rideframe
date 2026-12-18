// RIDEFRAME on a Garmin watch, 1.14.2: the set screen's wheel. The owner 18.12.: in strength he wants to set weight and reps "by
// scrolling, really nice", not only with the buttons. A hand-built finger-following wheel cannot be smooth on these watches (onDrag
// comes at about 15 a second on the fenix 8, Garmin bug CIQQA-4206; 1.13.6's wheel was removed in 1.14.0 for that), so this is the
// firmware's own: a WatchUi.Picker with one column (a PickerFactory over Flow.wheelVals). The firmware scrolls it by touch (smooth,
// with its own fling) and by UP / DOWN; START (or its confirm) accepts, BACK cancels.
// A tap on the weight or the reps on S_SET (FlowDelegate.tapAt: E_FOCUS first, so the buttons' focus is the tapped value) opens the
// wheel for that value (Flow.wheelOn; RideframeApp.wheel -> Nav.openWheel: pushView on top of FlowView). Accept: popView, then
// E_SETVAL [column, value] into Flow (the buttons' limits, the focus kept); cancel: popView, nothing changes. While it is open Nav.sync()
// leaves the view stack alone (Nav.wheel), the timer keeps ticking (heart rate, the hold clock's cue) and redraws the picker.
// API (developer.garmin.com/connect-iq/api-docs/Toybox/WatchUi/, checked 18.12.): Picker.html (initialize(options): :title a Drawable,
// required; :pattern an Array of Drawable or PickerFactory, required; :defaults an Array of Number, the start index per column; 1.2.0),
// PickerFactory.html (getDrawable(item as Number, isSelected as Boolean) as Drawable or Null, getSize() as Number, getValue(item as
// Number) as Object or Null; 1.2.0), PickerDelegate.html (onAccept(values as Array) as Boolean: values[i] the chosen getValue of column i;
// onCancel() as Boolean; "popView() is not automatically called once a Picker selection is made"), Text.html (initialize with :text,
// :color, :font, :justification, :locX, :locY; the doc's example centres with LAYOUT_HALIGN_CENTER / LAYOUT_VALIGN_CENTER).
import Toybox.Graphics;
import Toybox.Lang;
import Toybox.System;
import Toybox.WatchUi;

// a wheel value as the set screen shows it: column 0 the weight (Draw.kgTxt; a bodyweight exercise's 0 is "BW"), column 1 the reps,
// a timed exercise's seconds as a clock (Draw.clock)
function wheelTxt(v, c as Number, bw as Boolean, timed as Boolean) as String {
    if (c == 0) { var k = fltOf(v); return bw && k == 0.0 ? "BW" : Draw.kgTxt(k); }
    return timed ? Draw.clock(numOf(v)) : numOf(v).toString();
}

// one column: the values of Flow.wheelVals(c), drawn as big numbers (white when selected, grey otherwise)
class WheelFactory extends WatchUi.PickerFactory {
    var vals as Array;
    var col as Number;
    var bw as Boolean;
    var timed as Boolean;
    var pal as Palette;
    function initialize(v as Array, c as Number, b as Boolean, t as Boolean, p as Palette) {
        PickerFactory.initialize();
        vals = v; col = c; bw = b; timed = t; pal = p;
    }
    function getSize() as Number { return vals.size(); }
    function getValue(item as Number) as Object? {
        if (item < 0 || item >= vals.size()) { return null; }
        return vals[item];
    }
    // VERIFY (PickerFactory.getDrawable): the firmware places the Text in the row it draws (centred by LAYOUT_HALIGN_CENTER /
    // LAYOUT_VALIGN_CENTER as in the Text doc's example) and calls this for the selected row and its neighbours; FONT_NUMBER_MEDIUM fits
    // the selected row on 260 px, the neighbours a text font (FONT_MEDIUM: smaller; "BW" has no digits, the number fonts have digits,
    // ':' and '.' only)
    function getDrawable(item as Number, isSelected as Boolean) as WatchUi.Drawable? {
        if (item < 0 || item >= vals.size()) { return null; }
        var t = wheelTxt(vals[item], col, bw, timed);
        var f = t.equals("BW") ? (isSelected ? Graphics.FONT_LARGE : Graphics.FONT_SMALL) : (isSelected ? Graphics.FONT_NUMBER_MEDIUM : Graphics.FONT_MEDIUM);
        return new WatchUi.Text({ :text => t, :color => isSelected ? pal.fg : pal.dim, :font => f,
            :locX => WatchUi.LAYOUT_HALIGN_CENTER, :locY => WatchUi.LAYOUT_VALIGN_CENTER });
    }
}

// the factory for column c of the flow's set screen now
function wheelFactory(F as Flow, c as Number, P as Palette) as WheelFactory {
    var e = F.curEx();
    return new WheelFactory(F.wheelVals(c), c, "bw".equals(F.exT(e)), F.isTime(e), P);
}
// the start index: the value now (Flow.wheelAt over the factory's values)
function wheelStart(F as Flow, W as WheelFactory) as Number { return F.wheelAt(W.vals, W.col == 0 ? F.kg : F.reps); }

// the Picker for column c: the title (Flow.wheelTitle, "Bench press · kg" / "Reps"), one column, opened on the value now
// VERIFY (Picker :title): a WatchUi.Text with LAYOUT_HALIGN_CENTER / LAYOUT_VALIGN_BOTTOM sits in the picker's title area (the SDK's
// Picker sample does this); FONT_XTINY (the app's titles' font) and WHEEL_TITLE (16) characters fit its width on 260 px (the preview:
// "Bench press · kg" 120 px in XTINY on the fenix 8)
function wheelPicker(F as Flow, c as Number, P as Palette) as WatchUi.Picker {
    var W = wheelFactory(F, c, P);
    var t = new WatchUi.Text({ :text => F.wheelTitle(c), :color => P.acc, :font => Graphics.FONT_XTINY,
        :locX => WatchUi.LAYOUT_HALIGN_CENTER, :locY => WatchUi.LAYOUT_VALIGN_BOTTOM });
    return new WatchUi.Picker({ :title => t, :pattern => [W], :defaults => [wheelStart(F, W)] });
}

// the wheel's input: accept = the chosen value to Nav (E_SETVAL), cancel = nothing; Nav pops the picker either way
class WheelDel extends WatchUi.PickerDelegate {
    var nav;
    var col as Number;
    function initialize(n, c as Number) { PickerDelegate.initialize(); nav = n; col = c; }
    // VERIFY (PickerDelegate.onAccept): values is the Array of the columns' getValue (here one: a Float weight or a Number reps)
    function onAccept(values as Array) as Boolean {
        try { nav.wheelDone(col, values.size() > 0 ? values[0] : null, true); } catch (ex) { nav.app.guard("wheel", ex); }
        return true;
    }
    function onCancel() as Boolean {
        try { nav.wheelDone(col, null, false); } catch (ex) { nav.app.guard("wheel", ex); }
        return true;
    }
}
