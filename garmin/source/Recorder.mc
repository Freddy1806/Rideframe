// RIDEFRAME on a Garmin watch: run / ride / "more" recordings. Keeps a native ActivityRecording session in step with the
// flow's recording (Flow.rec): created on START, stopped while paused or auto paused, a lap per flow lap, saved as a
// normal Garmin activity on Save (it syncs to Garmin Connect like any watch activity), discarded on Discard.
// GPS (Position) runs from the ready screen to the end for outdoor sports. Once a second the values of the session
// (Activity.getActivityInfo) go into the flow as one "sample" (js/watchflow.js sample), so fields, laps and auto pause
// work exactly like the preview. Kept out of RideframeApp so the glance process does not load it.
// 19.11.: the GPS position also drives the segment tracker and the route following (Feed.mc) once a second; segments near
// the watch are asked for at the start of a run / ride and every 3 km (by RideframeApp, through needSegs / segsAsked / segsLoaded).
// 23.11.: the indoor trainer (Flow.tr) records an indoor ride: Activity.SPORT_CYCLING / SUB_SPORT_INDOOR_CYCLING, no GPS, the trainer's
// power and cadence written once a second through FitContributor fields that carry the native FIT field numbers (record power = 7,
// cadence = 4; Session.createField :nativeNum, API 1.3.0), so Garmin Connect may show them as its own power and cadence (VERIFY), plus
// the ERG target as a developer field. The heart rate comes from the watch's sensor like in every session.
// 1.12.: an outdoor ride with the app's own power meter link (Flow.pm, connected on S_PSCAN) gets the same power and cadence fields (pmFit),
// written once a second from the flow's sample (which takes the meter's values); a meter paired in the watch's own Sensors menu is
// recorded by the session itself (VERIFY: the docs do not say that a session records the watch's paired sensors). The samples carry the
// watch's battery (System.getSystemStats().battery) and the altitude (Activity.Info.altitude) for the ride's pages.
// 1.13.0: the samples carry "x" / "y", the last good fix in metres east / north of the recording's first one (Feed.mc Proj), for the map
// screen's track (Flow.trackPt keeps at most TRK_MAX points: a bounded buffer, no growing list).
import Toybox.Activity;
import Toybox.ActivityRecording;
import Toybox.FitContributor;
import Toybox.Lang;
import Toybox.Math;
import Toybox.Position;
import Toybox.System;
import Toybox.Time;

// true = a demo route on the ready screen and a demo segment 30 s into a run / ride (for the simulator without a phone;
// the real segments and routes come from GET /api/watch/segments and /api/watch/route, see RideframeApp).
const DEMO_FEED = false;
const SEG_EVERY_M = 3000.0;   // segments near the watch: again after this many metres
const SEG_RETRY_S = 60;       // and after a failed call

class Recorder {
    var flow as Flow;
    var session as ActivityRecording.Session or Null = null;
    var laps as Number = 0;
    var gpsOn as Boolean = false;
    var lastMs as Number = 0;
    var lastAsc as Number = -1;
    var lastDist as Float = -1.0;
    var lastAct as Dictionary or Null = null; // the body for POST /api/watch/activity of the activity just saved (RideframeApp queues it)
    // the last GPS fix (onPosition): degrees, heading in compass degrees (-1 = unknown), speed in m/s
    var fix as Boolean = false;
    var lat = 0.0d;
    var lon = 0.0d;
    var head as Float = -1.0;
    var spd as Float = 0.0;
    var feed as SegFeed;
    var track as RouteTrack or Null = null;   // the chosen route (RideframeApp.onRoute)
    var segD as Float = -1.0;                 // metres recorded at the last segments call of this recording (-1 = none yet)
    var segNext as Number = 0;                // no call before this time (after a failure)
    var segBusy as Boolean = false;
    var segLat = 0.0d;
    var segLon = 0.0d;
    var trainer as Boolean = false;           // 23.11.: the session is an indoor trainer ride (Flow.tr)
    var fPw = null;                           // its FitContributor.Field: power, cadence, the ERG target
    var fCad = null;
    var fTgt = null;
    var fSpd = null;                          // 1.15.0: a route ride: the virtual ride's speed (m/s), distance (m) and gradient (%)
    var fDst = null;
    var fGrd = null;
    var pmFit as Boolean = false;             // 1.12.: fPw / fCad carry the own power meter's values (an outdoor ride)
    var trProj as Proj or Null = null;        // 1.13.0: the track's origin (the recording's first good fix), null = none yet

    function initialize(f as Flow) { flow = f; feed = new SegFeed(); }

    // after every event: GPS on / off, session start / stop / lap / discard
    function sync() as Void {
        var wantGps = (flow.scr == S_READY || flow.rec != null) && Sports.gps(flow.sp, flow.type);
        if (wantGps != gpsOn) { setGps(wantGps); }
        var R = flow.rec, T = flow.tr;
        if (R == null && T != null) { // 23.11.: the trainer ride: recording while it runs, stopped while paused
            if (session != null && !trainer) { close(false); }
            if (session == null) { openTrainer(); }
            var ts = session;
            if (ts == null) { return; }
            try { // 1.13.1: after every event: a refused start / stop never takes the app down
                if (T.st == RS_RUN && !ts.isRecording()) { ts.start(); }
                else if (T.st != RS_RUN && ts.isRecording()) { ts.stop(); }
                // 1.14.0: a lap at every step boundary of a workout (Flow wkSec / wkSkip / wkEnd: TRide.lapN), so the FIT and Strava show each
                // interval as a lap; one due while paused is added when it records again. BACK takes no lap on the trainer (it does nothing)
                if (T.lapN > laps && ts.isRecording()) { ts.addLap(); laps = T.lapN; }
            } catch (e) { laps = T.lapN; System.println("rec: trainer start / stop / lap"); }
            return;
        }
        if (R == null) {
            if (session != null) { close(false); }
            return;
        }
        if (session != null && trainer) { close(false); }
        if (session == null) { open(); }
        var s = session;
        if (s == null) { return; }
        var run = R.st == RS_RUN && !R.auto;
        // 1.13.4: start / stop / lap in the crash guard (a refused call never takes the app down; a lap that fails is not tried again);
        // a lap taken while the session is stopped (paused, auto paused) is added when it records again (it was lost before)
        try {
            if (run && !s.isRecording()) { s.start(); }
            else if (!run && s.isRecording()) { s.stop(); }
            if (R.lapN > laps && s.isRecording()) { s.addLap(); laps = R.lapN; }
        } catch (ex) { laps = R.lapN; getApp().guard("rec", ex); }
    }
    function name() as String {
        var n = flow.sp.equals("other") ? flow.tname : flow.homeLabel(flow.sp);
        if (n.length() == 0) { n = "Activity"; }
        return n.length() > 15 ? n.substring(0, 15) as String : n; // createSession :name, 15 characters (doc)
    }
    function open() as Void {
        if (!(Toybox has :ActivityRecording)) { return; }
        // VERIFY (Toybox.ActivityRecording.createSession): Activity.SPORT_* / SUB_SPORT_* are accepted for :sport / :subSport (doc says
        // "ActivityRecording.Sport or Activity.Sport"); the 4.1.6 constants in Sports.mc compile for the API 5.2 targets
        session = ActivityRecording.createSession({ :name => name(), :sport => Sports.sport(flow.sp, flow.type), :subSport => Sports.sub(flow.sp, flow.type) });
        laps = 0; lastAsc = -1; lastDist = -1.0; lastMs = System.getTimer();
        segD = -1.0; segNext = 0; feed.clear(); trainer = false; pmFit = false; fPw = null; fCad = null; fTgt = null; trProj = null;
        // 1.12.: the own power meter (a ride, its link on): power and cadence as the record's own fields, like the trainer's
        if ("ride".equals(flow.sp) && flow.pm.st != TL_OFF) {
            var s = session;
            if (s == null) { return; }
            try {
                var R = FitContributor.MESG_TYPE_RECORD;
                fPw = s.createField("power", 0, FitContributor.DATA_TYPE_UINT16, { :mesgType => R, :units => "W", :nativeNum => 7 });
                fCad = s.createField("cadence", 1, FitContributor.DATA_TYPE_UINT8, { :mesgType => R, :units => "rpm", :nativeNum => 4 });
                pmFit = true;
            } catch (e) { System.println("fit: power meter fields not created"); fPw = null; fCad = null; }
        }
    }
    // 23.11.: the indoor trainer ride as a native indoor cycling activity with the trainer's power and cadence
    // VERIFY (Toybox.FitContributor, Session.createField): :nativeNum makes Garmin Connect take the fields as the record's power / cadence
    // (the Indoor Endurance Coach app does this); if not, they still show as the app's own charts "Power" / "Cadence"
    function openTrainer() as Void {
        if (!(Toybox has :ActivityRecording)) { return; }
        var s = null;
        try { s = ActivityRecording.createSession({ :name => "Indoor ride", :sport => Activity.SPORT_CYCLING, :subSport => Activity.SUB_SPORT_INDOOR_CYCLING }); }
        catch (e) { System.println("rec: no trainer session"); s = null; } // 1.13.1: the ride goes on without a recording rather than crash
        if (s == null) { return; }
        // VERIFY: SUB_SPORT_INDOOR_CYCLING makes Garmin Connect file it as "Indoor Cycling" (no GPS, no distance from the trainer here)
        session = s; trainer = true; laps = 0; lastMs = System.getTimer(); fPw = null; fCad = null; fTgt = null; fSpd = null; fDst = null; fGrd = null;
        var rt = flow.rr != null; // 1.15.0: a route ride has no target
        try {
            var R = FitContributor.MESG_TYPE_RECORD;
            fPw = s.createField("power", 0, FitContributor.DATA_TYPE_UINT16, { :mesgType => R, :units => "W", :nativeNum => 7 });
            fCad = s.createField("cadence", 1, FitContributor.DATA_TYPE_UINT8, { :mesgType => R, :units => "rpm", :nativeNum => 4 });
            if (!rt) { fTgt = s.createField("target_power", 2, FitContributor.DATA_TYPE_UINT16, { :mesgType => R, :units => "W" }); }
        } catch (e) { System.println("fit: trainer fields not created"); } // the ride is still recorded (time, heart rate); RIDEFRAME gets the power
        if (!rt) { return; }
        try {
            // VERIFY (Session.createField): :nativeNum 6 (record speed, m/s) and 5 (record distance, m) with FLOAT make Garmin Connect show the
            // route's speed and distance (the record's own fields are uint16 / uint32 with a scale); if not, they are the app's own charts
            var M = FitContributor.MESG_TYPE_RECORD;
            fSpd = s.createField("speed", 3, FitContributor.DATA_TYPE_FLOAT, { :mesgType => M, :units => "m/s", :nativeNum => 6 });
            fDst = s.createField("distance", 4, FitContributor.DATA_TYPE_FLOAT, { :mesgType => M, :units => "m", :nativeNum => 5 });
            fGrd = s.createField("gradient", 5, FitContributor.DATA_TYPE_FLOAT, { :mesgType => M, :units => "%" });
        } catch (e) { System.println("fit: route fields not created"); fSpd = null; fDst = null; fGrd = null; }
    }
    // once a second while the trainer ride runs: the trainer's values into the FIT record
    function trainerSec(now as Number) as Void {
        var T = flow.tr, L = flow.link;
        if (T == null || T.st != RS_RUN) { return; }
        var a = fPw, b = fCad, c = fTgt, p = L.livePw(now), k = L.liveCad(now), g = T.tgt;
        p = p < 0 ? 0 : (p > 65535 ? 65535 : p); k = k < 0 ? 0 : (k > 254 ? 254 : k); g = g < 0 ? 0 : (g > 65535 ? 65535 : g); // 1.13.1: in the fields' range
        try {
            if (a != null) { a.setData(p); }
            if (b != null) { b.setData(k); }
            if (c != null) { c.setData(g); }
        } catch (e) { System.println("fit: trainer values"); fPw = null; fCad = null; fTgt = null; } // the ride goes on without them
        var Q = flow.rr, d = fSpd, x = fDst, w = fGrd; // 1.15.0
        if (Q == null) { return; }
        try {
            if (d != null) { d.setData(Q.v); }
            if (x != null) { x.setData(Q.x); }
            if (w != null) { w.setData(Q.g); }
        } catch (e) { System.println("fit: route values"); fSpd = null; fDst = null; fGrd = null; }
    }
    // Save (true) or Discard (false); the summary for the server is taken before the session closes
    function close(save as Boolean) as Void {
        var s = session;
        if (s == null) { return; }
        if (save) { lastAct = trainer ? flow.tbody : activityBody(); }
        try { // 1.13.1: a session the system refuses to stop / save never takes the app (and the upload above) with it
            if (s.isRecording()) { s.stop(); }
            if (save) { s.save(); } else { s.discard(); }
        } catch (e) { System.println("rec: session not closed"); }
        if (trainer) { flow.tbody = null; }
        session = null; laps = 0; trainer = false; fPw = null; fCad = null; fTgt = null; fSpd = null; fDst = null; fGrd = null; pmFit = false;
    }
    // the app is closed by the system mid-recording: keep what was recorded (a minute or more), else drop it
    function shutdown() as Void {
        var R = flow.rec, keep = false, T = flow.tr;
        if (R != null) { keep = R.t >= 60; }
        if (T != null && trainer) { // 23.11.: a trainer ride closed by the system: kept from a minute on, with its upload
            keep = T.t >= 60;
            if (keep) {
                var now = Time.now().value(), b = T.body(T.sum(), flow.newId(now), now), W = flow.wkSum;
                if (W != null) { W.close(); W.toBody(b); } // 1.14.0: the workout as ridden
                var Q = flow.rr;
                if (Q != null) { rrBody(b, Q.sum(T.t)); } // 1.15.0: the route as far as ridden
                flow.tbody = b;
            }
        }
        if (session != null) { close(keep); }
        if (gpsOn) { setGps(false); }
    }
    // 24.11. (fenix 8 Solar, Dynamic SatIQ: no fix with the legacy call): the options form of the Connect IQ docs, the best configuration
    // the device has: SatIQ, else all systems L1 + L5, else all systems L1, else the legacy call (API < 3.3.6: fr265 / fenix 7 on old firmware).
    // The CONFIGURATION_GPS* ones are documented as not supported on Dynamic SatIQ devices, so SatIQ goes first. Every symbol is checked
    // with has; an exception (InvalidValueException for a configuration the device refuses) falls back to the legacy call.
    function setGps(on as Boolean) as Void {
        gpsOn = on;
        if (!(Toybox has :Position)) { return; }
        if (!on) { Position.enableLocationEvents(Position.LOCATION_DISABLE, null); flow.gps = 0; fix = false; return; }
        flow.gps = 0; // "GPS search" until the first callback
        try {
            var cfg = gpsConfig();
            if (cfg != null) {
                // VERIFY (Position.enableLocationEvents options, API 3.3.6): { :acquisitionType, :configuration } is accepted as documented
                Position.enableLocationEvents({ :acquisitionType => Position.LOCATION_CONTINUOUS, :configuration => cfg }, method(:onPosition));
                return;
            }
        } catch (e) {
            System.println("gps: configuration refused, legacy call");
        }
        Position.enableLocationEvents(Position.LOCATION_CONTINUOUS, method(:onPosition));
    }
    // the first supported configuration in the order SatIQ, multi-GNSS multi-band, multi-GNSS L1; null = none (use the legacy call)
    function gpsConfig() {
        if (!(Position has :hasConfigurationSupport)) { return null; }
        // VERIFY (Position.hasConfigurationSupport): true for CONFIGURATION_SAT_IQ on the fenix 8 Solar 47 mm (the simulator may say false)
        if (Position has :CONFIGURATION_SAT_IQ) { if (Position.hasConfigurationSupport(Position.CONFIGURATION_SAT_IQ)) { return Position.CONFIGURATION_SAT_IQ; } }
        if (Position has :CONFIGURATION_GPS_GLONASS_GALILEO_BEIDOU_L1_L5) {
            if (Position.hasConfigurationSupport(Position.CONFIGURATION_GPS_GLONASS_GALILEO_BEIDOU_L1_L5)) { return Position.CONFIGURATION_GPS_GLONASS_GALILEO_BEIDOU_L1_L5; }
        }
        if (Position has :CONFIGURATION_GPS_GLONASS_GALILEO_BEIDOU_L1) {
            if (Position.hasConfigurationSupport(Position.CONFIGURATION_GPS_GLONASS_GALILEO_BEIDOU_L1)) { return Position.CONFIGURATION_GPS_GLONASS_GALILEO_BEIDOU_L1; }
        }
        return null;
    }
    function onPosition(info as Position.Info) as Void {
        try { posGo(info); } catch (ex) { getApp().guard("gps", ex); } // 1.13.4: the crash guard
    }
    function posGo(info as Position.Info) as Void {
        var q = info.accuracy; // VERIFY: Position.Info.accuracy is a Position.Quality (QUALITY_* constants)
        // 2 = "GPS ready" (usable / good), 1 = "GPS weak" (poor, or only the last known fix), 0 = "GPS search" (not available)
        flow.gps = (q == Position.QUALITY_GOOD || q == Position.QUALITY_USABLE) ? 2 : ((q == Position.QUALITY_POOR || q == Position.QUALITY_LAST_KNOWN) ? 1 : 0);
        var p = info.position;
        if (p == null) { fix = false; return; }
        if (flow.gps < 2) { fix = false; return; }
        var d = p.toDegrees(); // VERIFY (Position.Location.toDegrees): [lat, lon] as Doubles
        lat = dblOf(d[0]); lon = dblOf(d[1]); fix = true;
        var v = info.speed; spd = v != null ? fltOf(v) : 0.0;
        var h = info.heading; // VERIFY: Position.Info.heading is in radians (0 = north, clockwise); unknown while standing
        head = -1.0;
        if (h != null) { if (spd > 0.5) { head = fdBrg(Math.sin(h).toFloat(), Math.cos(h).toFloat()); } }
    }
    // the app asks for segments near the watch: at the start of a run / ride and every 3 km, never while one is timed
    function needSegs(now as Number) as Boolean {
        var R = flow.rec;
        if (R == null) { return false; }
        if (DEMO_FEED || segBusy || !fix || now < segNext) { return false; }
        if ("other".equals(flow.sp) || !flow.flag("seg") || feed.active >= 0) { return false; }
        return segD < 0.0 || R.d - segD >= SEG_EVERY_M;
    }
    function segsAsked() as Void { var R = flow.rec; segBusy = true; segLat = lat; segLon = lon; segD = 0.0; if (R != null) { segD = R.d; } }
    // the answer of GET /api/watch/segments (null = failed: try again in a minute)
    function segsLoaded(segs as Array or Null, now as Number) as Void {
        segBusy = false;
        if (segs == null) { segD = -1.0; segNext = now + SEG_RETRY_S; return; }
        if (feed.active < 0 && flow.rec != null) { feed.load(segs, segLat, segLon); }
    }
    // once a second while recording: the segment tracker and the route following on the last fix
    function follow(now as Number) as Void {
        if (!fix || DEMO_FEED) { return; }
        if (!"other".equals(flow.sp) && flow.flag("seg")) {
            var e = feed.step(lat, lon, head, spd, now);
            if (e != null) { flow.handle(E_SEG, now, e); }
        }
        var t = track;
        if (t != null && flow.route != null) { t.step(lat, lon, now); if (t.started) { flow.routeNav(t.along, t.off, t.u, t.v); } }
    }

    // every app tick (200 ms): once a second one sample into the flow while the recording runs
    function tick(ms as Number, now as Number) as Void {
        var R = flow.rec;
        if (R == null && trainer) { if (ms - lastMs >= 1000) { lastMs = ms - lastMs > 3000 ? ms : lastMs + 1000; trainerSec(now); } return; }
        if (R == null) { lastMs = ms; return; }
        if (R.st != RS_RUN) { lastMs = ms; return; }
        if (ms - lastMs < 1000) { return; }
        lastMs = ms - lastMs > 3000 ? ms : lastMs + 1000;
        var a = { "dt" => 1, "v" => 0.0, "hr" => flow.hr } as Dictionary;
        var st = System.getSystemStats(); // 1.12.: the watch's battery for the ride's page
        if (st has :battery) { a["batt"] = st.battery; }
        var info = Activity.getActivityInfo();
        if (info != null) {
            var v = info.currentSpeed; if (v != null) { a["v"] = v; }
            var h = info.currentHeartRate; if (h != null) { a["hr"] = h; }
            var p = info.currentPower; if (p != null) { a["pw"] = p; }
            var c = info.currentCadence; if (c != null) { a["cad"] = c; } // VERIFY on a run: steps per minute (the field shows spm)
            var asc = info.totalAscent;
            if (asc != null) { if (lastAsc >= 0 && asc > lastAsc) { a["up"] = asc - lastAsc; } lastAsc = asc; }
            var dist = info.elapsedDistance; // only counts while the session records (auto pause: no metres)
            if (dist != null) { if (lastDist >= 0.0) { var dd = dist - lastDist; a["dd"] = dd > 0.0 ? dd : 0.0; } lastDist = dist; }
            var kc = info.calories; if (kc != null) { a["kcal"] = kc; }
            var al = info.altitude; if (al != null) { a["alt"] = al; } // 1.12.: the gradient and the elevation profile (VERIFY: barometric where the watch has it)
        }
        trackXY(a);
        if (DEMO_FEED) { demoSeg(R, now); }
        flow.handle(E_SAMPLE, now, a);
        if (pmFit) { pmSec(); }
        follow(now);
    }

    // 1.13.0: the last good fix as "x" / "y" (m east / north of the recording's first good fix) into the sample; no fix: none (no point)
    function trackXY(a as Dictionary) as Void {
        if (!fix) { return; }
        var pj = trProj;
        if (pj == null) { pj = new Proj(lat, lon); trProj = pj; }
        a["x"] = pj.x(lon); a["y"] = pj.y(lat);
    }
    // 1.12.: once a second while the ride with the own power meter records: the sample's power and cadence (the meter's) into the FIT record
    function pmSec() as Void {
        var R = flow.rec, a = fPw, b = fCad;
        if (R == null || R.st != RS_RUN || R.auto) { return; }
        if (a != null) { a.setData(R.pw > 65535 ? 65535 : R.pw); }
        if (b != null) { b.setData(R.cad > 254 ? 254 : R.cad); }
    }

    /* ---- after Save: what RIDEFRAME gets (RideframeApp queues it in Storage "aqueue" and sends it like the strength sessions) ---- */
    // POST /api/watch/activity { id, type, start, duration, moving, dist, climb, hr, maxHr, kcal, power?, laps? }
    function activityBody() as Dictionary or Null {
        var s = flow.rsum;
        if (s == null) { return null; }
        var info = Activity.getActivityInfo(), hr = 0, maxHr = 0, now = Time.now().value(), start = numOf(s["start"]);
        if (info != null) {
            var a = info.averageHeartRate; if (a != null) { hr = a; }
            var m = info.maxHeartRate; if (m != null) { maxHr = m; }
        }
        var sp = strOf(s["sp"]);
        var b = { "id" => Math.rand().format("%08x") + now.format("%x"), "type" => sp.equals("other") ? strOf(s["type"]) : (sp.equals("ride") ? "Ride" : "Run"),
                  "start" => start, "duration" => now - start, "moving" => numOf(s["t"]), "dist" => rnd(fltOf(s["d"])), "climb" => rnd(fltOf(s["gain"])),
                  "hr" => hr, "maxHr" => maxHr, "kcal" => rnd(fltOf(s["kcal"])), "laps" => numOf(s["laps"]) } as Dictionary;
        if (sp.equals("ride")) { b["power"] = rnd(fltOf(s["avgPw"])); }
        return b;
    }

    /* ---- demo feed (DEMO_FEED only): a loop with four turns and one segment, like js/watchsim.js demoRoute / segDemo ---- */
    // the flow's flat route form (Feed.mc RouteTrack.face), with street names in "tt"
    function demoRoute(sp as String) as Dictionary {
        var len = sp.equals("ride") ? 42000.0 : 8000.0, pu = [] as Array<Float>, pv = [] as Array<Float>;
        for (var i = 0; i <= 40; i++) {
            var a = i / 40.0 * Math.PI * 1.7 - 2.2;
            pu.add((0.5 + 0.42 * Math.cos(a) + 0.06 * Math.sin(3 * a)).toFloat());
            pv.add((0.5 + 0.36 * Math.sin(a) * (1 + 0.25 * Math.cos(a))).toFloat());
        }
        return { "name" => sp.equals("ride") ? "Lake loop" : "Riverside 8k", "len" => len, "u" => pu, "v" => pv, "ta" => [0.12 * len, 0.38 * len, 0.61 * len, 0.84 * len],
                 "td" => ["L", "R", "R", "L"], "tt" => ["Bridge St", "Harbour Rd", "Mill Lane", "Park Ave"] } as Dictionary;
    }
    function demoSeg(R as Rec, now as Number) as Void {
        if (flow.sp.equals("other")) { return; }
        var ride = flow.sp.equals("ride"), len = ride ? 2400.0 : 800.0, t = R.t - 30, nm = ride ? "Col de la Croix climb" : "Riverside sprint";
        if (t < 0 || t > 19) { return; }
        var a = { "name" => nm, "len" => len } as Dictionary;
        if (t < 7) { a["k"] = "warn"; a["eta"] = 30 - t * 5; a["pr"] = ride ? 244 : 221; }
        else if (t < 19) { a["k"] = "live"; a["done"] = (t - 6) / 12.0 * len * 0.96; a["delta"] = 3 - t / 3; a["need"] = ride ? 10.6 : 3.63; }
        else { a["k"] = "end"; a["time"] = ride ? 241 : 218; a["delta"] = -3; a["pr"] = true; }
        flow.handle(E_SEG, now, a);
    }
}
