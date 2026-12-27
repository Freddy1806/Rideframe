// RIDEFRAME on a Garmin watch, 1.14.0: the lists are the firmware's own. The owner on the fenix 8 with 1.13.6: touch "abgehackt"
// (choppy). The app scrolled its lists itself on onDrag, which Connect IQ delivers at about 15 a second on the fenix 8 (Garmin bug
// CIQQA-4206), so no list could follow a finger smoothly. Now every list screen is a WatchUi.CustomMenu: the firmware scrolls, flings and
// takes taps and keys by itself. The rows draw themselves from the same builders as FlowView's lists (Draw.labelOf / subOf / iconOf /
// rightOf / titleOf / footOf).
// Flow stays the one truth: Nav.sync() runs after every input, timer tick, radio event and web answer, compares flow.scr with what is on
// screen and switches: a list screen (isNative()) gets its menu, any other screen FlowView. The view stack is always one view deep
// (switchToView, never pushView), so it never grows and BACK on the start list still leaves the app (Flow's O_EXIT -> System.exit()).
// A menu's onSelect feeds E_ITEM [index, ms] (the pause screen's CONF_MS guard), its onBack E_BACK.
// API (developer.garmin.com/connect-iq/api-docs/Toybox/WatchUi/): CustomMenu.html (initialize(itemHeight, backgroundColor, options),
// :focus, :title, :footer, :titleItemHeight / :footerItemHeight 4.0.0), Menu2.html (addItem, deleteItem, getItem, setFocus, 3.0.0),
// CustomMenuItem.html (initialize(identifier, options) with :drawable required, draw(dc), isFocused(), 3.0.0), Menu2InputDelegate.html
// (onSelect(item), onBack(), onFooter(), onTitle(); the default onBack pops the view), WatchUi.html (switchToView, requestUpdate,
// SLIDE_IMMEDIATE), Drawable.html (initialize(options), draw(dc)).
import Toybox.Graphics;
import Toybox.Lang;
import Toybox.System;
import Toybox.Time;
import Toybox.WatchUi;

// a select / back within this many ms of a menu appearing is the release of the key (or the end of the tap) that opened it: dropped
const NAV_GUARD_MS = 350;

// an empty Drawable: CustomMenuItem's :drawable is required (CustomMenuItem.html: it throws if it is not a Drawable); RowItem draws itself
class NoDraw extends WatchUi.Drawable {
    function initialize() { Drawable.initialize({}); }
    function draw(dc as Dc) as Void { }
}

// one row: its index in the list; everything it shows comes from Flow through Draw when it is drawn, so a row never goes stale
class RowItem extends WatchUi.CustomMenuItem {
    var nav;
    var idx as Number;
    function initialize(n, i as Number) {
        // VERIFY (CustomMenuItem.html): a CustomMenuItem subclass that overrides draw(dc) still needs a :drawable; this one draws nothing
        CustomMenuItem.initialize(i, { :drawable => new NoDraw() });
        nav = n; idx = i;
    }
    // the crash guard (RideframeApp.guard): a row that throws draws nothing, the app carries on
    function draw(dc as Dc) as Void {
        try { nav.drawRow(dc, idx, isFocused()); } catch (ex) { nav.app.guard("row", ex); }
    }
}

// the menu's title (foot false) or the lines under it (foot true)
class MenuHead extends WatchUi.Drawable {
    var nav;
    var foot as Boolean;
    function initialize(n, ft as Boolean) { Drawable.initialize({}); nav = n; foot = ft; }
    function draw(dc as Dc) as Void {
        try { nav.drawHead(dc, foot); } catch (ex) { nav.app.guard("head", ex); }
    }
}

// a menu's input: a row chosen = E_ITEM [index, ms], BACK = E_BACK (never the default pop: Flow decides; on the start list it leaves)
class MenuDel extends WatchUi.Menu2InputDelegate {
    var nav;
    function initialize(n) { Menu2InputDelegate.initialize(); nav = n; }
    function onSelect(item as WatchUi.MenuItem) as Void {
        try { var id = item.getId(); nav.select(id instanceof Number ? id as Number : -1); } catch (ex) { nav.app.guard("select", ex); }
    }
    function onBack() as Void {
        try { nav.back(); } catch (ex) { nav.app.guard("back", ex); }
    }
    // touch: the footer (S_PICK: "MENU") opens the menu (E_MENU); the menu otherwise needs UP held, which a native list does not report
    function onFooter() as Void {
        try { nav.footer(); } catch (ex) { nav.app.guard("footer", ex); }
    }
}

class Nav {
    var app;
    var flow as Flow;
    var view;                  // FlowView (every screen that is no list)
    var del;                   // FlowDelegate
    var pal as Palette;
    var menu = null;           // the CustomMenu on screen, null: FlowView is
    var mdel = null;
    var key as String = "";    // what the menu shows: the screen and its step (a new key = a new menu)
    var count as Number = 0;   // its rows
    var shownAt as Number = 0; // System.getTimer() when it appeared
    var S as Number = 260;
    var wheel as Number = -1;  // 1.14.2: the set screen's wheel (Wheel.mc) is on top of FlowView: its column; -1 none
    var wheelMs as Number = 0; // System.getTimer() when it was pushed

    function initialize(a, f as Flow, v, d) {
        app = a; flow = f; view = v; del = d; pal = new Palette();
        S = System.getDeviceSettings().screenWidth;
    }
    // the rows of the list on screen (Flow.listItems; the menu: Flow.menu; the start list: homeItems)
    function rows() as Number {
        var s = flow.scr;
        if (s == S_HOME) { return flow.homeItems().size(); }
        if (s == S_MENU) { return flow.menu.size(); }
        return flow.listItems().size();
    }
    // the screen is a list the firmware draws: a list screen with rows and no flash (a PR / lap flash is FlowView's); the trainer's and
    // the power meter's step only while they list what they found; an empty list (Loading, Nothing yet) stays FlowView's
    function isNative() as Boolean {
        var s = flow.scr;
        if (flow.flash != null) { return false; }
        if (s == S_TSCAN) { var v = flow.link.shown(); if (!(v == TL_SCAN || v == TL_OFF) || flow.link.list.size() == 0) { return false; } }
        else if (s == S_PSCAN) { var w = flow.pm.shown(); if (flow.spwOn(Time.now().value()) || !(w == TL_SCAN || w == TL_OFF) || flow.pm.list.size() == 0) { return false; } }
        else if (!flow.isListScr(s)) { return false; }
        return rows() > 0;
    }
    // 1.15.1: + gen: a trainer put before rows already shown: a new menu, so NAV_GUARD_MS drops a press meant for the row before
    function keyOf() as String {
        return flow.scr.toString() + "/" + flow.tlev.toString() + "/" + flow.tcat + "/" + flow.pgrp.toString() + "/" + (flow.pzConf ? "c" : "") + (flow.endConf ? "e" : "") + (flow.scr == S_TPICK && flow.tlev == T_RT ? flow.rtGen.toString() : "") + (flow.scr == S_TSCAN ? flow.link.gen.toString() : (flow.scr == S_PSCAN ? flow.pm.gen.toString() : "")); // 1.15.0: other routes from the phone: a new menu, on the route it was on; 1.14.3: the exercise list's step
    }
    // getInitialView: the view and delegate for the screen the app starts on
    function initial() as Array {
        if (isNative()) { build(); return [menu, mdel]; }
        return [view, del];
    }
    // after every input, tick, radio event and web answer: the right view for flow.scr (switch), else the menu's row count kept in step
    function sync() as Void {
        if (wheel >= 0) { return; } // 1.14.2: the wheel is on top (pushView): nothing is switched under it; wheelDone pops it, then syncs
        if (isNative()) {
            if (menu == null || !keyOf().equals(key)) {
                build();
                // VERIFY (WatchUi.switchToView): called from a Menu2InputDelegate's onSelect / onBack it replaces the menu on screen
                WatchUi.switchToView(menu, mdel, WatchUi.SLIDE_IMMEDIATE);
                return;
            }
            patch();
        } else if (menu != null) {
            menu = null; mdel = null; key = ""; count = 0;
            WatchUi.switchToView(view, del, WatchUi.SLIDE_IMMEDIATE);
        }
    }
    // a new menu for the screen now, focused on flow.sel
    function build() as Void {
        if (flow.scr == S_AREAS) { buildAreas(); return; }
        var n = rows(), f = flow.sel < 0 ? 0 : (flow.sel >= n ? n - 1 : flow.sel);
        var lh = Graphics.getFontHeight(Graphics.FONT_SMALL) + Graphics.getFontHeight(Graphics.FONT_XTINY) + 16, lo = S * 16 / 100, hi = S * 26 / 100;
        var ih = lh < lo ? lo : (lh > hi ? hi : lh), th = S * 22 / 100, fh = S * 18 / 100;
        var m = new WatchUi.CustomMenu(ih, pal.ink, { :focus => f, :title => new MenuHead(self, false), :footer => new MenuHead(self, true), :titleItemHeight => th, :footerItemHeight => fh });
        for (var i = 0; i < n; i++) { m.addItem(new RowItem(self, i)); }
        menu = m; mdel = new MenuDel(self); key = keyOf(); count = n; shownAt = System.getTimer();
        flow.sel = f;
    }
    // the same screen and step: rows that came or went (the trainers found, a history entry, the menu's error row); every row draws
    // from Flow, so the rest is a redraw
    function patch() as Void {
        if (flow.scr == S_AREAS) { return; } // a fixed Menu2 (buildAreas)
        var n = rows(), m = menu as WatchUi.CustomMenu;
        // VERIFY (Menu2.html): CustomMenu has Menu2's addItem / deleteItem (it extends Menu2); deleteItem takes the index
        while (count < n) { m.addItem(new RowItem(self, count)); count++; }
        while (count > n) { count--; m.deleteItem(count); }
    }
    // a row was chosen (the firmware: a tap, or START / ENTER)
    function select(i as Number) as Void {
        var t = System.getTimer();
        if (i < 0 || t - shownAt < NAV_GUARD_MS) { areaSync(); return; }
        flow.sel = i;
        app.input(E_ITEM, [i, t]);
        areaSync();
    }
    // 1.14.0 (the owner 08.12.): a free session's question after Save, "What did you train?": the firmware's own check list, a Menu2 (its
    // :title a String) of ToggleMenuItems (the areas, Flow.AREAS; the firmware flips one on select, before onSelect runs) and two MenuItems,
    // Done and Skip; the identifiers are the row numbers, so onSelect feeds E_ITEM as on every list. Flow keeps the ticks (areas, by E_ITEM);
    // areaSync sets the toggles from it after each select, also when NAV_GUARD_MS dropped one the firmware had flipped. BACK = E_BACK = Skip.
    // API (developer.garmin.com/connect-iq/api-docs/Toybox/WatchUi/): Menu2.html (initialize :title / :focus, addItem: any MenuItem but a
    // CheckboxMenuItem, getItem(index), 3.0.0), ToggleMenuItem.html (initialize(label, subLabel, identifier, enabled, options), isEnabled,
    // setEnabled, 3.0.0: "A ToggleMenuItem can be added to a Menu2"), MenuItem.html (initialize(label, subLabel, identifier, options), getId,
    // 3.0.0). CheckboxMenu was not taken: its addItem takes only CheckboxMenuItems, so Done and Skip would need check boxes.
    function buildAreas() as Void {
        var m = new WatchUi.Menu2({ :title => AREA_Q, :focus => 0 });
        for (var i = 0; i < AREAS.size(); i++) { m.addItem(new WatchUi.ToggleMenuItem(AREAS[i], null, i, (flow.areas & (1 << i)) != 0, null)); }
        m.addItem(new WatchUi.MenuItem(AREA_DONE, null, AREAS.size(), null));
        m.addItem(new WatchUi.MenuItem(AREA_SKIP, null, AREAS.size() + 1, null));
        menu = m; mdel = new MenuDel(self); key = keyOf(); count = AREAS.size() + 2; shownAt = System.getTimer();
        flow.sel = 0;
    }
    function areaSync() as Void {
        var m = menu;
        if (m == null || flow.scr != S_AREAS) { return; }
        for (var i = 0; i < AREAS.size(); i++) {
            // VERIFY (Menu2.getItem): returns the item at the index (null past the end); setEnabled on a shown ToggleMenuItem redraws it
            var it = (m as WatchUi.Menu2).getItem(i);
            if (it instanceof WatchUi.ToggleMenuItem) { (it as WatchUi.ToggleMenuItem).setEnabled((flow.areas & (1 << i)) != 0); }
        }
    }
    // 1.14.2 (Wheel.mc): the wheel for column c (Flow.wheelOn; -1 none) pushed on top of FlowView, the only view ever pushed: the stack
    // is two deep while it is open and one deep again after wheelDone's popView
    function openWheel(c as Number) as Void {
        if (c < 0 || wheel >= 0 || menu != null || flow.scr != S_SET) { return; }
        var pk = wheelPicker(flow, c, pal);
        wheel = c; wheelMs = System.getTimer();
        // VERIFY (WatchUi.pushView): called from FlowDelegate.onTap it shows the Picker at once with WheelDel as its delegate
        WatchUi.pushView(pk, new WheelDel(self, c), WatchUi.SLIDE_IMMEDIATE);
    }
    // the wheel accepted (ok, v its value) or cancelled: popped, then the value into Flow (E_SETVAL; app.input syncs and redraws)
    function wheelDone(c as Number, v, ok as Boolean) as Void {
        if (wheel < 0) { return; }
        // an accept within NAV_GUARD_MS of opening is the end of the tap that opened it: dropped, the wheel stays (VERIFY on the fenix 8:
        // whether the firmware sends one at all; a real accept that soon is impossible for a finger)
        if (ok && System.getTimer() - wheelMs < NAV_GUARD_MS) { return; }
        wheel = -1;
        WatchUi.popView(WatchUi.SLIDE_IMMEDIATE);
        if (ok && v != null) { app.input(E_SETVAL, [c, v]); } else { app.redraw(); }
    }
    function back() as Void {
        if (System.getTimer() - shownAt < NAV_GUARD_MS) { return; }
        app.input(E_BACK, null);
    }
    function footer() as Void {
        if (flow.scr == S_PICK && System.getTimer() - shownAt >= NAV_GUARD_MS) { app.input(E_MENU, null); }
    }
    // the firmware draws the focused row: that is Flow's selection (the footers, BACK's way back use it)
    function seen(i as Number) as Void { if (i != flow.sel && i >= 0 && i < count) { flow.sel = i; } }

    // ---- drawing (VERIFY: the dc of an item, the title and the footer is that area alone, (0, 0) its top left; CustomMenuItem.html says
    //      only "the item's drawing context") ----
    // ink background. 1.14.1 (the owner 09.12. on the fenix 8: the orange pill "jumps after" the finger, because the firmware reports the
    // new focus only once its scroll is done): no filled focus any more. Every row is drawn the same, in the same place and size; the
    // focused row only gets a white label (the others grey), its icon in orange (the others grey) and a short orange bar left of its
    // content, so a late focus is a quiet change, not a jump. A label too wide for SMALL takes TINY before it is cut ("Indoor trainer" on
    // a narrow row or a big font size). 1.14.0 (the owner 08.12.): the start list's last row, History & settings, is set apart: a line above
    // it, smaller (XTINY), a gear; today's workout on its sport's choice is orange (Draw.hotOf) while not focused; a sub line that does not
    // fit under the label (a big font size) goes (js/watchscreens.js drawRow draws the same in the preview)
    function drawRow(dc as Dc, i as Number, foc as Boolean) as Void {
        var w = dc.getWidth(), h = dc.getHeight(), P = pal, c = w / 2, oy = 0;
        if (foc) { seen(i); }
        dc.setColor(P.ink, P.ink); dc.clear();
        var st = Draw.setRow(flow, i), hot = Draw.hotOf(flow, i);
        var lab = Draw.labelOf(flow, i), sub = Draw.subOf(dc, flow, S, i, Time.now().value()), su = Draw.subU(flow, i), ic = Draw.iconOf(flow, i), rv = Draw.rightOf(flow, i);
        if (st) { dc.setColor(P.line, P.line); dc.fillRectangle(w * 0.3, oy, w * 0.4, 1); }
        var sf = Graphics.FONT_XTINY, is = h * (st ? 0.3 : 0.42), iw = ic != null ? is + w * 0.03 : 0, rw = rv != null ? Draw.twC(dc, rv as String, sf) + w * 0.03 : 0;
        var tw = (w * 0.72 - iw - rw).toNumber(), lf = st ? Graphics.FONT_XTINY : Graphics.FONT_SMALL;
        if (!st && Draw.twC(dc, Draw.first(lab), lf) > tw) { lf = Graphics.FONT_TINY; } // 1.14.1: one font step down before the label is cut (VERIFY on the fenix 8: "Indoor trainer" as the row above the focus sits ~2 px inside the round edge in SMALL)
        var lhh = Graphics.getFontHeight(lf), shh = Graphics.getFontHeight(sf), hs = sub != null && lhh + shh <= h * 0.9, top = (h - lhh - (hs ? shh : 0)) / 2.0;
        var lt = Draw.pf(dc, lab, lf, tw, true), lw = Draw.twC(dc, lt, lf);
        var x0 = c - (iw + lw + rw) / 2.0, ly = oy + top + lhh / 2.0;
        if (foc) { var bw = w * 0.014 + 1, bh = lhh * 0.7; dc.setColor(P.acc, P.acc); dc.fillRectangle(x0 - w * 0.035 - bw, ly - bh / 2.0, bw, bh); } // the bar (VERIFY: Float arguments, as in Draw; legible on MIP)
        if (ic != null) { Draw.icon(dc, ic, x0 + is / 2.0, ly, is, foc ? P.acc : P.dim); }
        Draw.txtL(dc, x0 + iw, ly, lf, lt, foc && !Draw.offOf(flow, i) ? P.fg : (hot ? P.acc : P.dim));
        if (rv != null) { Draw.txtL(dc, x0 + iw + lw + w * 0.03, ly, sf, rv, P.dim); }
        if (hs) { Draw.txt(dc, c, oy + top + lhh + shh / 2.0, sf, Draw.pf(dc, sub as String, sf, (w * 0.8).toNumber(), su), P.dim); }
    }
    // the title (the screen's, Draw.titleOf) or the lines under the list (Draw.footOf; S_PICK: MENU for touch, onFooter)
    function drawHead(dc as Dc, foot as Boolean) as Void {
        var w = dc.getWidth(), h = dc.getHeight(), P = pal, c = w / 2, now = Time.now().value();
        dc.setColor(P.ink, P.ink); dc.clear();
        if (!foot) { // the short form as the last variant ("INDOOR TRAINER|TRAINER"), so a big font size never cuts a fixed title
            var t = Draw.titleOf(flow, now), tt = t[0] as String, ts = t[1];
            if (ts != null) { if (!Draw.lastV(tt).equals(ts as String)) { tt = tt + "|" + ts; } }
            Draw.txt(dc, c, h * 0.62, Graphics.FONT_XTINY, Draw.pf(dc, tt, Graphics.FONT_XTINY, (w * 0.6).toNumber(), t[1] == null), flow.scr == S_HOME ? P.acc : P.dim);
            return;
        }
        var ls = Draw.footOf(flow, P, now, app.summary);
        if (flow.scr == S_PICK) { ls.add(["MENU", P.acc, false]); } // the start list has its own History & settings row
        var lh = Graphics.getFontHeight(Graphics.FONT_XTINY), y = h * 0.3;
        for (var k = 0; k < ls.size() && y + lh / 2.0 <= h; k++) {
            var l = ls[k] as Array;
            Draw.txt(dc, c, y, Graphics.FONT_XTINY, Draw.pf(dc, l[0] as String, Graphics.FONT_XTINY, (w * 0.6).toNumber(), l[2] == true), l[1] as Number);
            y += lh;
        }
    }
}
