// RIDEFRAME on a Garmin watch: the app. Owns the Flow (Flow.mc = js/watchflow.js), the server calls (Api.mc), the offline
// queue and the caches in Application.Storage, heart rate (Sensor), vibration cues (Attention), the run / ride / more
// recordings (Recorder.mc) and the optional native strength activity (ActivityRecording). The JS twin of this file is the
// controller part of js/watchsim.js.
// Storage: token, setup (strength setup), summary (week points), cfg (watch config), last (sport used last), queue,
// aqueue (19.11.: saved runs / rides / more for POST /api/watch/activity, sent like the strength queue).
// 19.11.: the routes for the ready screen's Route choice (GET /api/watch/routes, /route) and the segments near the watch
// (GET /api/watch/segments at the start of a run / ride and every 3 km; timed on the watch by Feed.mc).
// 23.11.: the indoor trainer: TrainerBle.mc (made on the first radio action) carries Flow.link's actions to Bluetooth and its callbacks
// back as E_BLE; Storage "trainer" (the trainer used last, connected by itself) and "tgt" (the last ERG target).
// 25.11.: Garmin's recovery values of the day (Health.mc healthSnapshot) go to POST /api/watch/health at the start and before each
// upload, at most every 10 minutes; nothing is stored on the watch, a failed send waits for the next start / upload.
// 1.12.1: the training of today (GET /api/watch/today, Storage "today" with its day, Flow.setToday); the outdoor ride's power meter: the
// watch's own one as E_SPW (Activity.Info.currentPower once a second on S_PSCAN), the app's own link Flow.pm over the same TrainerBle
// (its events as E_PBLE while it is on, Storage "pm" = the meter used last).
// 1.13.4 (the app closed itself on an outdoor ride, about 30 min in): the crash guard. Every entry point the system calls (the timer,
// the sensor, the radio, every web answer through Api.onResponse, the delegate's input, FlowView.onUpdate) runs in one shallow try; an
// exception is noted by guard (System.println, flow.err = the menu's first row, Storage "err" { e, v, t, n, at }) and the app carries on,
// the recording untouched. Only Lang.Exception (an API that throws) can be caught: the VM's own errors (null reference, unexpected type,
// array index, out of memory, stack overflow, watchdog) end the app whatever the try. For those, Storage "crumb" { t, at, v, scr, mem,
// free, stop? } is written every CRUMB_S seconds while a ride records and deleted when it ends: found at the next start, the menu's
// error row says how the last one ended (onStop ran = "closed", else "crash?") with the ride's time and the memory then.
// 1.15.0: a route's height profile for the trainer (GET /api/watch/profile, Flow O_PROFILE -> setProfile): from the phone, else the copy kept in
// Storage (the last PROF_KEEP profiles: "pf0" .. "pf3", their ids newest first in "pfx"); the list of the routes in "routes".
import Toybox.Activity;
import Toybox.ActivityRecording;
import Toybox.Application;
import Toybox.Attention;
import Toybox.Lang;
import Toybox.Sensor;
import Toybox.System;
import Toybox.Time;
import Toybox.Time.Gregorian;
import Toybox.Timer;
import Toybox.WatchUi;

// VERIFY ("Glances" core topic): the app class must carry (:glance) so the glance process can start it; check that the
// compiler accepts getInitialView() referring to non-glance classes (it is never called in the glance process).
(:glance)
class RideframeApp extends Application.AppBase {
    var flow = null;
    var api = null;
    var timer = null;
    var recorder = null;        // Recorder: run / ride / more (a normal Garmin activity)
    var rec = null;             // ActivityRecording.Session of a strength workout (only with the recordActivity setting)
    var sending as Boolean = false;
    var lastTry as Number = 0;
    var summary = null;
    var lastKey as String = "";
    var acts as Array<Dictionary> = [] as Array<Dictionary>;   // saved activities waiting for the phone (Storage "aqueue")
    var actSending as Boolean = false;
    var histId as String = "";   // 1.13.5: the upload id of the activity just queued (its history entry shows SENT once it went)
    var actTry as Number = 0;
    var ble = null;             // 23.11.: TrainerBle, the indoor trainer's radio (only once the trainer screen is opened)
    var hrAt as Number = 0;     // 24.11.: System.getTimer() of the last heart rate a sensor event brought
    var hrPoll as Number = 0;   // and of the last poll (once a second while the events are silent)
    var healthAt as Number = 0; // 25.11.: Time.now() seconds of the last recovery snapshot sent
    // 27.11.6: one timer, two speeds (retime; 1.14.0: nothing animates any more): TICK_MS on the live screens (pause, rest, a recording /
    // ride / strength session), IDLE_MS on the others. Input redraws at once (input); the timer redraws only when the second changed
    // (every clock on screen counts whole seconds) or the screen changed in the tick.
    var tickP as Number = 0;    // the timer's period now
    var slowAt as Number = 0;   // System.getTimer() of the last full tick
    var drawnSec as Number = -1; // Time.now() of the last frame (FlowView.onUpdate)
    var spwPoll as Number = 0;  // 1.12.1: System.getTimer() of the last E_SPW (the watch's own power, once a second on S_PSCAN)
    // 1.13.1 (the owner on the fenix 8 with 1.13.0: "everything is extremely jerky"): what a frame costs on this watch (FlowView.onUpdate,
    // Draw.screen timed; smoothed, 0 = none yet) and whether a frame asked for is not drawn yet. The timer never runs faster than about
    // 1.5 frames (retime)
    var frameMs as Number = 0;
    var pending as Boolean = false;
    var nav = null;             // 1.14.0: Nav.mc, the firmware's lists (a CustomMenu per list screen) and FlowView for the rest

    function initialize() { AppBase.initialize(); }

    function onStart(state) as Void {
        // the glance process runs this too: keep it to reading Storage (VERIFY: what a glance may do, "Glances" core topic)
        summary = Application.Storage.getValue("summary");
    }

    function getInitialView() {
        var token = Application.Storage.getValue("token");
        var q = Application.Storage.getValue("queue");
        var f = new Flow(Application.Storage.getValue("setup"), token != null, q instanceof Array ? q : [], Application.Storage.getValue("cfg"), Application.Storage.getValue("last"),
            Application.Storage.getValue("trainer"), Application.Storage.getValue("tgt"), Application.Storage.getValue("pm"));
        flow = f; lastKey = f.last;
        try { loadErr(f); } catch (ex) { System.println("err: not loaded"); } // 1.13.4
        try { f.setHist(Application.Storage.getValue("hist")); } catch (ex) { System.println("hist: not loaded"); } // 1.13.5
        f.setAcct(Application.Storage.getValue("name")); // 1.14.0: the paired account's name (the menu's Connected row)
        f.setRcm(Application.Storage.getValue("rcue")); // 1.14.5: Round cues (History & settings)
        var rd = Application.Storage.getValue("rides"); // 27.11.: the trainer's workouts (GET /api/watch/rides), kept for the next start
        if (rd instanceof Dictionary) { f.setRides((rd as Dictionary)["rides"], (rd as Dictionary)["ftp"]); }
        var rl = Application.Storage.getValue("routes"); // 1.15.0: the routes of the last time (GET /api/watch/routes): shown until the phone answers
        if (rl instanceof Dictionary) { f.setRoutes((rl as Dictionary)["routes"], true); }
        f.setHrZones(bikeZones()); // 27.11.4: the trainer summary's heart rate zones (only the profile's)
        var td = Application.Storage.getValue("today"); // 1.12.1: the training of today, only on its day
        if (td instanceof Dictionary) { if (numOf((td as Dictionary)["day"]) == Time.today().value()) { f.setToday((td as Dictionary)["today"], null); } }
        api = new Api();
        recorder = new Recorder(f);
        var aq = Application.Storage.getValue("aqueue");
        if (aq instanceof Array) { acts = aq as Array<Dictionary>; }
        sensorsOn();
        timer = new Timer.Timer();
        retime();
        if (token != null) { sendHealth(); refresh(); push(); pushAct(); }
        // 1.14.0: the one view on the stack: the screen's menu (Nav.native) or FlowView; Nav switches between them from now on
        var n = new Nav(self, f, new FlowView(f, self), new FlowDelegate(f, self));
        nav = n;
        return n.initial();
    }

    (:glance)
    function getGlanceView() {
        return [new RideframeGlance()];
    }

    function onStop(state) as Void {
        if (timer != null) { timer.stop(); }
        // 1.13.1: the recording first (a ride the system closes is saved before anything else can fail), every step on its own
        // a run / ride the system closes keeps what was recorded (Recorder.shutdown); an open strength workout is lost
        // (VERIFY on the device: does the system close the app mid-workout, e.g. on a notification? then keep a draft)
        if (recorder != null) { // not in the glance process (it never loads the queues, so it must not write them)
            var rs = rideSec(); // 1.13.4: a ride the system closes leaves its crumb with "stop" (the next start shows "closed")
            try { recorder.shutdown(); } catch (e) { System.println("stop: recording not closed"); }
            var b = recorder.lastAct; // an activity saved but not queued yet goes into the queue for the next start
            if (b != null) { acts.add(b); recorder.lastAct = null; }
            saveActs();
            if (rs >= 0) { try { store("crumb", crumbOf(rs, now(), true)); } catch (ex) { System.println("stop: crumb not kept"); } }
        }
        try { Sensor.enableSensorEvents(null); } catch (e) { }
        if (flow != null) { try { Application.Storage.setValue("queue", flow.queue); } catch (e) { System.println("stop: queue not kept"); } }
        if (rec != null && rec.isRecording()) { rec.stop(); rec.discard(); rec = null; }
        if (ble != null) { ble.close(); ble = null; } // no scan left on, the trainer free for the laptop or the Wahoo app
    }

    function now() as Number { return Time.now().value(); }

    // ---- 1.13.4: the crash guard ----
    var errN as Number = 0;     // exceptions caught since the app started
    var errAt as Number = 0;    // Time.now() of the last Storage "err" (at most one write every 10 s)
    var crumbAt as Number = 0;  // Time.now() of the last Storage "crumb"
    // the running recording's seconds (a run / ride / more, else the trainer ride), -1 = none
    function rideSec() as Number {
        if (flow == null) { return -1; }
        var R = flow.rec;
        if (R != null) { return R.t; }
        var T = flow.tr;
        if (T != null) { return T.t; }
        return -1;
    }
    // an exception at an entry point: noted, never rethrown; nothing here may throw (no Storage write outside store)
    function guard(where as String, ex) as Void {
        errN += 1;
        var m = "";
        if (ex instanceof Lang.Exception) {
            var x = ex as Lang.Exception;
            var g = x.getErrorMessage();
            if (g != null) { m = g; }
            x.printStackTrace();
        }
        var t = rideSec(), txt = where + (m.length() > 0 ? ": " + m : "") + (t >= 0 ? " @" + Draw.clock(t) : "") + " #" + errN.toString();
        System.println("ERR " + txt + " v" + RF_VERSION);
        if (flow != null) { flow.setErr(txt); }
        healthAt = 0; // the next upload sends a health snapshot, which carries it (sendHealth)
        var n = now();
        if (n - errAt < 10) { return; }
        errAt = n;
        store("err", { "e" => txt, "v" => RF_VERSION, "t" => t, "n" => errN, "at" => n } as Dictionary);
    }
    // every CRUMB_S seconds while a ride records: where it was (deleted when the recording ends, see the header)
    function crumb(t as Number) as Void {
        var s = rideSec();
        if (s < 0) {
            if (crumbAt != 0) { crumbAt = 0; try { Application.Storage.deleteValue("crumb"); } catch (ex) { System.println("storage: crumb not deleted"); } }
            return;
        }
        if (crumbAt != 0 && t - crumbAt < CRUMB_S) { return; }
        crumbAt = t;
        store("crumb", crumbOf(s, t, false));
    }
    function crumbOf(s as Number, t as Number, stop as Boolean) as Dictionary {
        var st = System.getSystemStats();
        var d = { "t" => s, "at" => t, "v" => RF_VERSION, "scr" => flow.scr, "mem" => st.usedMemory, "free" => st.freeMemory } as Dictionary;
        if (stop) { d["stop"] = true; }
        return d;
    }
    // at the start: the last run's crumb (a recording that did not end in the app) becomes the last error; then "err" itself
    function loadErr(f as Flow) as Void {
        var c = Application.Storage.getValue("crumb");
        if (c instanceof Dictionary) {
            var d = c as Dictionary;
            var txt = (d["stop"] == true ? "closed" : "crash?") + " @" + Draw.clock(numOf(d["t"])) + " mem " + (numOf(d["mem"]) / 1024).toString() + "/" + ((numOf(d["mem"]) + numOf(d["free"])) / 1024).toString() + "k " + strOf(d["v"]);
            System.println("ERR last ride: " + txt);
            Application.Storage.deleteValue("crumb");
            store("err", { "e" => txt, "v" => strOf(d["v"]), "t" => numOf(d["t"]), "n" => 0, "at" => numOf(d["at"]) } as Dictionary);
        }
        var e = Application.Storage.getValue("err");
        if (e instanceof Dictionary) { f.setErr((e as Dictionary)["e"]); }
    }

    // ---- inputs from the delegate and the timer ----
    function input(ev as Number, arg) as Void {
        try { inputGo(ev, arg); } catch (ex) { guard("input", ex); }
    }
    function inputGo(ev as Number, arg) as Void {
        var wasStart = flow.start;
        flow.msNow = System.getTimer(); // 1.13.2: the pause screen's tap guard (Flow.pzMs, CONF_MS)
        flow.handle(ev, now(), arg);
        if (wasStart == 0 && flow.start != 0) { startRecording(false); }
        drain();
        navSync();
        pending = true; WatchUi.requestUpdate();
        retime();
    }
    // 1.14.0: the right view for flow.scr (Nav.sync) and a frame; after every web answer, radio event and tick that may change the screen
    function navSync() as Void {
        if (nav == null) { return; }
        try { nav.sync(); } catch (ex) { guard("nav", ex); }
    }
    function redraw() as Void { navSync(); WatchUi.requestUpdate(); }
    // 1.14.2: the set screen's wheel for column c (Flow.wheelOn after a tap on the weight / the reps; -1 none), Nav.openWheel (Wheel.mc)
    function wheel(c as Number) as Void {
        if (nav == null || c < 0) { return; }
        try { nav.openWheel(c); } catch (ex) { guard("wheel", ex); }
    }
    // 1.13.1: FlowView.onUpdate drew a frame in ms milliseconds; Flow.frameDone keeps the smoothed frame time (the menu title, the
    // timer's floor); the timer follows a new frame time
    function frameDone(ms as Number) as Void {
        pending = false;
        flow.frameDone(ms);
        if (frameMs != flow.frameMs) { frameMs = flow.frameMs; retime(); }
    }
    // the timer's speed for what is on screen now (Timer: at most 3 timers, 50 ms minimum; this one is restarted, never a second one)
    function retime() as Void {
        var s = flow.scr, p = IDLE_MS;
        if (s == S_PAUSE || s == S_REST || s == S_SET || flow.rec != null || flow.tr != null || flow.start != 0) { p = TICK_MS; }
        var fl = ((frameMs * 3 / 2 + 49) / 50) * 50; // 1.13.1: never faster than about 1.5 frames (in steps of 50 ms): a tick per frame at most
        if (p < fl) { p = fl; }
        if (p == tickP) { return; }
        tickP = p;
        // VERIFY (Toybox.Timer.Timer start / stop): restarting the one repeating timer from its own callback is allowed
        timer.stop(); timer.start(method(:onTick), p, true);
    }
    function onTick() as Void {
        try { tick(); } catch (ex) { guard("timer", ex); }
    }
    function tick() as Void {
        var ms = System.getTimer();
        if (tickP < TICK_MS && ms - slowAt < TICK_MS - 20) { return; } // the rest only every TICK_MS (a timer faster than that: none since 1.14.0)
        slowAt = ms;
        var t = now(), sc = flow.scr;
        flow.msNow = ms;
        try { flow.handle(E_TICK, t, ms); } catch (ex1) { guard("tick", ex1); }   // 1.13.4: the flow's tick and the sample on their own,
        try { recorder.tick(ms, t); } catch (ex2) { guard("sample", ex2); }      // so one that throws never stops the other
        pollHr(ms);
        pollPw(ms, t);
        drain();
        crumb(t);
        // retry the queue every 30 s while the app is open (the phone may be back)
        if (flow.queue.size() > 0 && !sending && t - lastTry >= 30 && flow.paired) { push(); }
        if (acts.size() > 0 && !actSending && t - actTry >= 30 && flow.paired) { pushAct(); }
        // segments near the watch: at the start of a run / ride and every 3 km (Recorder.needSegs), through the phone
        if (flow.paired && recorder.needSegs(t) && System.getDeviceSettings().phoneConnected) {
            recorder.segsAsked();
            api.segments(recorder.segLat, recorder.segLon, flow.sp, method(:onSegs));
        }
        navSync(); // a screen the tick changed (the heart rate step's NEXT, a rest's end), rows that came (a trainer found)
        if (t != drawnSec || flow.scr != sc) {
            if (nav != null && nav.menu != null) { drawnSec = t; } // 1.14.0: a menu on screen (FlowView.onUpdate does not run): once a second
            pending = true; WatchUi.requestUpdate();
        }
        retime();
    }
    // 23.11.: an event of the trainer's radio (TrainerBle callbacks); 1.12.: the power meter's while its link is on (never both at once)
    // 1.13.1: the trainer's data (Indoor Bike Data, Cycling Power: several notifications a second) draws no frame of its own: the timer
    // draws once a second (onTick, a new second), so a slow MIP watch does not draw four to eight frames a second for it on the ride
    function bleEv(d as Dictionary) as Void {
        try { bleGo(d); } catch (ex) { guard("ble", ex); }
    }
    function bleGo(d as Dictionary) as Void {
        if (flow == null) { return; }
        flow.handle(flow.pm.st != TL_OFF ? E_PBLE : E_BLE, now(), d);
        drain();
        if (!"ind".equals(d["k"])) { navSync(); pending = true; WatchUi.requestUpdate(); }
    }
    // the link's actions to the radio; TrainerBle is made the first time there is one (it registers the GATT profiles then)
    // 1.12.: both links (the trainer's, the power meter's), one after the other
    function runBle() as Void {
        var ls = [flow.link, flow.pm] as Array<TLink>;
        for (var i = 0; i < ls.size(); i++) {
            var L = ls[i];
            if (L.act.size() == 0) { continue; }
            if (ble == null) {
                if (!(Toybox has :BluetoothLowEnergy)) { L.act = [] as Array<Dictionary>; continue; } // no radio: the scan screens stay at Searching
                ble = new TrainerBle(self);
            }
            ble.run(L);
        }
    }
    function onSensor(info as Sensor.Info) as Void {
        if (flow == null) { return; }
        try { sensorGo(info); } catch (ex) { guard("sensor", ex); }
    }
    function sensorGo(info as Sensor.Info) as Void {
        if (info has :heartRate && info.heartRate != null) { var h = numOf(info.heartRate); if (h > 0 && h < 255) { hrAt = System.getTimer(); flow.handle(E_HR, now(), h); } } // 1.13.1: a Number, in range
    }
    // 24.11. (no heart rate seen): the heart rate sensors on, the wrist (onboard optical) one too where the API has it (3.2.0)
    function sensorsOn() as Void {
        try {
            Sensor.setEnabledSensors([Sensor.SENSOR_HEARTRATE]);
            // VERIFY (Sensor.enableSensorType, SENSOR_ONBOARD_HEARTRATE, API 3.2.0): turns the wrist heart rate on for the app
            if ((Sensor has :enableSensorType) && (Sensor has :SENSOR_ONBOARD_HEARTRATE)) { Sensor.enableSensorType(Sensor.SENSOR_ONBOARD_HEARTRATE); }
        } catch (e) {
            System.println("sensors: not enabled");
        }
        Sensor.enableSensorEvents(method(:onSensor));
    }
    // back in the foreground (API 4.2.3; never called on older firmware): the sensors again (their state cannot change while inactive)
    function onActive(state as Dictionary or Null) as Void {
        if (flow != null) { hrAt = 0; sensorsOn(); }
    }
    // once a second while no sensor event brought a heart rate for 5 s: the activity's, else the sensor's current value
    function pollHr(ms as Number) as Void {
        if (ms - hrPoll < 900 || ms - hrAt < 5000) { return; } // 27.11.6: 900, so a 1 s timer polls every second
        hrPoll = ms;
        var h = null;
        var ai = Activity.getActivityInfo(); // VERIFY: currentHeartRate is filled outside a recording session (wrist sensor)
        if (ai != null && (ai has :currentHeartRate)) { h = ai.currentHeartRate; }
        if (h == null) { var si = Sensor.getInfo(); if (si has :heartRate) { h = si.heartRate; } }
        if (h != null) { var b = numOf(h); if (b > 0) { flow.handle(E_HR, now(), b); } }
    }

    // 1.12.1: the watch's own power meter (paired in its Sensors menu) once a second while the power meter step is on screen; null = none
    // VERIFY on the fenix 8: Activity.Info.currentPower is filled outside a recording session (the docs only say "may return null")
    function pollPw(ms as Number, t as Number) as Void {
        if (flow.scr != S_PSCAN || ms - spwPoll < 900) { return; }
        spwPoll = ms;
        var p = null, ai = Activity.getActivityInfo();
        if (ai != null && (ai has :currentPower)) { p = ai.currentPower; }
        flow.handle(E_SPW, t, p);
    }

    // ---- what the flow asks for ----
    function cuesGo() as Void {
        var cues = flow.cues as Array<Number>;
        if (cues.size() > 0) { vibe(cues[cues.size() - 1]); flow.cues = [] as Array<Number>; }
    }
    function drain() as Void {
        cuesGo();
        if (flow.sets.size() > 0 && rec != null) { lap(); }
        var out = flow.out as Array<Dictionary>;
        flow.out = [] as Array<Dictionary>;
        for (var i = 0; i < out.size(); i++) {
            var o = out[i], k = numOf(o["k"]);
            if (k == O_SEND) { push(); saveQueue(); }
            else if (k == O_SETUP) { refresh(); }
            else if (k == O_PAIR) { api.pair(strOf(o["code"]), method(:onPair)); }
            else if (k == O_EXIT) { System.exit(); }
            else if (k == O_SAVEACT) { recorder.close(true); queueAct(); } // saved on the watch (Garmin Connect) and queued for RIDEFRAME
            else if (k == O_ROUTES) { loadRoutes(); }
            else if (k == O_ROUTE) { loadRoute(strOf(o["id"])); }
            else if (k == O_PROFILE) { loadProfile(strOf(o["id"])); cuesGo(); } // 1.15.0 (a copy from Storage answers at once)
            else if (k == O_TPL) { keepTpl(); }
            else if (k == O_KEEP) { store("setup", flow.setup); } // 24.11.: last time's sets of the session just finished
            else if (k == O_TRAINER) { // the trainer used last and the last target, for the next ride
                Application.Storage.setValue("trainer", flow.link.want); Application.Storage.setValue("tgt", flow.tTgt);
            }
            else if (k == O_ERRCLR) { errN = 0; try { Application.Storage.deleteValue("err"); } catch (ex) { System.println("storage: err not deleted"); } } // 1.13.4
            else if (k == O_PM) { Application.Storage.setValue("pm", flow.pm.want); } // 1.12.: the power meter used last
            else if (k == O_HIST) { histKeep(numOf(o["w"])); } // 1.13.5: after the native save (O_SAVEACT / O_KEEP came first)
            else if (k == O_RCUE) { try { Application.Storage.setValue("rcue", flow.rcm); } catch (ex) { System.println("storage: rcue not kept"); } } // 1.14.5
            else if (k == O_KREC) { if (rec == null) { startRecording(true); } } // 1.14.0: a free session is a recording of its own
        }
        if (flow.routeId == null) { recorder.track = null; }
        recorder.sync();
        if (rec != null && flow.start != 0) { pauseRecording((flow.scr == S_PAUSE || flow.scr == S_AREAS) && flow.rec == null); } // a paused strength workout stops its timer (1.14.0: also while asked what it was)
        if (flow.scr == S_SUM && rec != null) { stopRecording(true); }
        else if (flow.start == 0 && rec != null) { stopRecording(false); } // discarded, or back to the choice before a set (23.11.)
        if (!lastKey.equals(flow.last)) { lastKey = flow.last; Application.Storage.setValue("last", lastKey); }
        runBle();
    }
    // 1.13.5: the history's entry of the activity just saved, kept in Storage "hist"; its own try (the crash guard notes a failure, the
    // save itself is done already and the rest of drain carries on)
    function histKeep(w as Number) as Void {
        try {
            if (flow.histAdd(w, histId, localStamp())) { Application.Storage.setValue("hist", flow.hist); }
        } catch (ex) { guard("hist", ex); }
        histId = "";
    }
    function storeHist() as Void {
        try { Application.Storage.setValue("hist", flow.hist); } catch (ex) { System.println("storage: hist not kept"); }
    }
    // the local time now as MMDDhhmm (js localStamp)
    function localStamp() as Number {
        var g = Gregorian.info(Time.now(), Time.FORMAT_SHORT);
        return (g.month as Number) * 1000000 + g.day * 10000 + g.hour * 100 + g.min;
    }
    function saveQueue() as Void {
        // VERIFY (Toybox.Application.Storage): the size limit of one value; a queue of a few sessions (~2 KB each) should fit
        Application.Storage.setValue("queue", flow.queue);
    }
    // 1.14.5: cue c from THE cue table (Flow.mc cueVibe / cueTone / cueTone0 = js CUE_TAB): its vibration, and its tone with Round cues =
    // Tone + vibration while the watch's own tones are on (DeviceSettings.tonesOn); a ToneProfile run where the watch has it, else the
    // built-in tone. VERIFY (1.14.5): the tones come from the watch's speaker / buzzer; whether a fenix 8 also plays them on paired
    // Bluetooth headphones is not documented (Garmin's own spoken prompts go there, an app's tone may not)
    function vibe(c as Number) as Void {
        if (Attention has :vibrate) {
            var v = cueVibe(c), p = [] as Array<Attention.VibeProfile>;
            for (var i = 0; i + 1 < v.size(); i += 2) { p.add(new Attention.VibeProfile(v[i], v[i + 1])); }
            Attention.vibrate(p);
        }
        if (flow.rcm == RC_TV) { tone(c); }
    }
    function tone(c as Number) as Void {
        if (!(Attention has :playTone) || !System.getDeviceSettings().tonesOn) { return; }
        var t = cueTone(c), t0 = cueTone0(c);
        try {
            // VERIFY (1.14.5): playTone with the options form { :toneProfile, :repeatCount } (API 3.1.0) and ToneProfile(frequency Hz, ms)
            if ((Attention has :ToneProfile) && t.size() >= 2) {
                var tp = [] as Array<Attention.ToneProfile>;
                for (var j = 0; j + 1 < t.size(); j += 2) { tp.add(new Attention.ToneProfile(t[j], t[j + 1])); }
                Attention.playTone({ :toneProfile => tp, :repeatCount => 0 });
            } else if (t0 == TN_HI) { Attention.playTone(Attention.TONE_ALERT_HI); }
            else if (t0 == TN_LO) { Attention.playTone(Attention.TONE_ALERT_LO); }
            else if (t0 == TN_KEY) { Attention.playTone(Attention.TONE_KEY); }
            else if (t0 == TN_OK) { Attention.playTone(Attention.TONE_SUCCESS); }
        } catch (ex) { System.println("tone: not played"); }
    }

    // ---- server ----
    function refresh() as Void {
        api.setup(method(:onSetup));
        api.summary(method(:onSummary));
        api.rides(method(:onRides));
        api.today(method(:onToday)); // 1.12.1
        api.account(method(:onMe)); // 1.14.0: the account's name
        // the watch config: after pairing and at every start while the phone is reachable (else the cached one or the defaults)
        if (System.getDeviceSettings().phoneConnected) { api.config(method(:onConfig)); }
    }
    function onSetup(code as Number, data) as Void {
        if (code == 401) { unpair(); return; }
        if (code == 200 && data instanceof Dictionary) { flow.setSetup(data); store("setup", data as Dictionary); redraw(); }
    }
    // 27.11.: { ftp, rides }: the trainer's workouts in watts, a Storage value of their own (the setup stays small)
    function onRides(code as Number, data) as Void {
        if (code == 200 && data instanceof Dictionary) { var d = data as Dictionary; flow.setRides(d["rides"], d["ftp"]); store("rides", d); redraw(); }
    }
    // 1.12.1: { today, sug }: the plan's workout of today, kept with the day (an old day's is not shown); 1.14.1: the suggestions (sug)
    // are ignored and not stored
    function onToday(code as Number, data) as Void {
        if (code == 200 && data instanceof Dictionary) {
            var d = data as Dictionary;
            flow.setToday(d["today"], null);
            store("today", { "day" => Time.today().value(), "today" => d["today"] } as Dictionary);
            redraw();
        }
    }
    // 1.14.0: { name, label }: the account's name, kept in Storage "name" (a String: Storage.setValue directly)
    function onMe(code as Number, data) as Void {
        if (code == 401) { unpair(); return; }
        if (code == 200 && data instanceof Dictionary) { var n = (data as Dictionary)["name"]; if (n instanceof String) { flow.setAcct(n); keepName(); redraw(); } }
    }
    function keepName() as Void {
        try { Application.Storage.setValue("name", flow.acct); } catch (ex) { System.println("storage: name not kept"); }
    }
    function onSummary(code as Number, data) as Void {
        if (code == 200 && data instanceof Dictionary) { summary = data; store("summary", data as Dictionary); WatchUi.requestUpdate(); }
    }
    function onConfig(code as Number, data) as Void {
        if (code == 401) { unpair(); return; }
        if (code == 200 && cfgOk(data)) { flow.setConfig(data); store("cfg", data as Dictionary); redraw(); }
    }
    // a cache that does not fit is simply not kept (the app then uses what it has in memory now, the defaults next time)
    function store(key as String, v as Dictionary) as Void {
        try { Application.Storage.setValue(key, v); } // VERIFY (Application.Storage.setValue): which exception a too large value throws
        catch (e) { System.println("storage: " + key + " not kept"); }
    }
    function onPair(code as Number, data) as Void {
        if (code == 200 && data instanceof Dictionary && (data as Dictionary)["token"] != null) {
            Application.Storage.setValue("token", strOf((data as Dictionary)["token"]));
            flow.setAcct((data as Dictionary)["name"]); keepName(); // 1.14.0: the pairing's answer carries the account's name
            flow.pairedResult(true, null);
        } else {
            flow.pairedResult(false, null);
        }
        drain(); redraw();
    }
    // 23.11.: a workout saved on the watch: the strength list has it at once; setup and cfg keep it until the server sends it back
    function keepTpl() as Void {
        if (flow.setup["workouts"] instanceof Array) { store("setup", flow.setup); }
        store("cfg", flow.cfg);
    }
    // the queue, oldest first, one at a time; kept on any trouble, dropped only when the server refuses a session for good.
    // 23.11.: an entry with "tpl" is a workout saved on the watch (POST /api/watch/workout), the rest are sessions
    function push() as Void {
        if (sending || flow.queue.size() == 0 || !flow.paired) { return; }
        sendHealth();
        sending = true; lastTry = now();
        var q = flow.queue[0] as Dictionary, t = q["tpl"];
        if (t instanceof Dictionary) { api.workout(t as Dictionary, method(:onSent)); } else { api.session(q, method(:onSent)); }
    }
    function onSent(code as Number, data) as Void {
        sending = false;
        if (flow.queue.size() == 0) { return; }
        var id = strOf((flow.queue[0] as Dictionary)["id"]);
        if (code == 401) { flow.sent(id, R_RETRY); unpair(); return; }
        var res = code == 200 ? R_OK : ((code == 400 || code == 413) ? R_DROP : R_RETRY);
        flow.sent(id, res);
        saveQueue();
        if (res == R_OK) { storeHist(); } // 1.13.5: a strength entry shows SENT
        redraw();
        if (res != R_RETRY && flow.queue.size() > 0) { push(); }
        else if (res == R_OK) { refresh(); }
    }
    /* ---- 19.11.: activities, routes, segments ---- */
    // 1.14.0 (audit): Storage takes at most 32 KB per value (Application.Storage doc: "values are limited to 32 KB in size"; too large =
    // not saved, an exception). Trainer bodies with their series and the workout's steps are up to ~14 KB each, so three of them made
    // the whole queue fail to save (the copy from before stayed: a ride closed before it was sent was lost). Now the newest that fit
    // are kept; the queue in memory stays whole and is sent as before.
    function saveActs() as Void {
        for (var k = 0; k <= acts.size(); k++) {
            try { Application.Storage.setValue("aqueue", k == 0 ? acts : acts.slice(k, acts.size())); if (k > 0) { System.println("storage: aqueue kept without the " + k + " oldest"); } return; }
            catch (e) { } // VERIFY (Application.Storage.setValue): which exception a too large value throws (any is caught)
        }
        System.println("storage: aqueue not kept");
    }
    // the activity just saved (Recorder.activityBody) goes into the queue; at most 10 wait, the oldest goes first
    function queueAct() as Void {
        var b = recorder.lastAct;
        histId = "";
        if (b == null) { return; }
        histId = strOf(b["id"]); // 1.13.5: O_HIST comes next
        recorder.lastAct = null;
        acts.add(b);
        if (acts.size() > 10) { acts = acts.slice(acts.size() - 10, acts.size()) as Array<Dictionary>; }
        saveActs(); pushAct();
    }
    function pushAct() as Void {
        if (actSending || acts.size() == 0 || !flow.paired) { return; }
        sendHealth();
        actSending = true; actTry = now();
        api.activity(acts[0], method(:onActSent));
    }
    // 200 (also dup / merged with a Strava twin) and 400 / 413 (refused for good) drop it; anything else keeps it for the next try
    function onActSent(code as Number, data) as Void {
        actSending = false;
        if (code == 401) { unpair(); return; }
        if (acts.size() == 0) { return; }
        if (code == 200 || code == 400 || code == 413) {
            if (code == 200) { try { if (flow.histUp(strOf(acts[0]["id"]))) { storeHist(); } } catch (ex) { System.println("hist: not marked"); } } // 1.13.5: SENT
            acts = acts.slice(1, acts.size()) as Array<Dictionary>;
            saveActs();
            if (acts.size() > 0) { pushAct(); } else if (code == 200) { api.summary(method(:onSummary)); }
        }
    }
    // the routes for RPICK; without the phone the list stays unknown, so the next ready screen asks again
    function loadRoutes() as Void {
        if (DEMO_FEED) {
            flow.setRoutes([{ "id" => "demo-run", "name" => "Riverside 8k", "dist" => 8000 }, { "id" => "demo-ride", "name" => "Lake loop", "dist" => 42000 }], false);
            if (flow.routeId == null) { flow.routeId = "demo-" + flow.sp; flow.setRoute(recorder.demoRoute(flow.sp)); }
            return;
        }
        if (flow.paired && System.getDeviceSettings().phoneConnected) { api.routes(method(:onRoutes)); }
    }
    function onRoutes(code as Number, data) as Void {
        if (code == 401) { unpair(); return; }
        if (code == 200 && data instanceof Dictionary) {
            var l = (data as Dictionary)["routes"];
            flow.setRoutes(l, false);
            store("routes", { "routes" => l } as Dictionary); // 1.15.0: for a start without the phone
            redraw();
        }
    }
    /* ---- 1.15.0: a route's profile for the trainer. The phone first (the route may have changed), else the copy in Storage; a profile is
     *      about 5 KB (n <= 300 points, the e-bike's table), each in a value of its own (32 KB at most per value) ---- */
    const PROF_KEEP = 4;
    var profAsk as Array<String> = [] as Array<String>; // the ids asked for, in order (Api answers one after the other, a failed answer has no id)
    function loadProfile(id as String) as Void {
        if (flow.paired && System.getDeviceSettings().phoneConnected) { profAsk.add(id); api.profile(id, method(:onProfile)); return; }
        flow.setProfile(id, profKept(id), now());
    }
    function onProfile(code as Number, data) as Void {
        if (profAsk.size() == 0) { return; }
        var id = profAsk[0], j = null;
        profAsk = profAsk.slice(1, profAsk.size()) as Array<String>;
        if (code == 200 && data instanceof Dictionary) { j = data; profKeep(id, data as Dictionary); }
        else if (code != 404) { j = profKept(id); } // no phone, no server: the copy; 404: the route is gone or has no heights
        flow.setProfile(id, j, now()); // the answer for an earlier choice changes nothing (Flow.rtLd)
        if (code == 401) { unpair(); }
        drain(); redraw(); retime();
    }
    // the ids kept, newest first: [[id, slot] ...]
    function profIdx() as Array {
        var x = Application.Storage.getValue("pfx"), r = [] as Array;
        if (x instanceof Dictionary) { var a = arrOf((x as Dictionary)["l"]); for (var i = 0; i < a.size() && i < PROF_KEEP; i++) { if (arrOf(a[i]).size() == 2) { r.add(a[i]); } } }
        return r;
    }
    function profKept(id as String) {
        var l = profIdx();
        for (var i = 0; i < l.size(); i++) { var e = l[i] as Array; if (id.equals(e[0])) { return Application.Storage.getValue("pf" + numOf(e[1]).toString()); } }
        return null;
    }
    // kept in its own slot, a free one, or the oldest's (the value has its id: Flow.setProfile takes no other route's)
    function profKeep(id as String, d as Dictionary) as Void {
        var l = profIdx(), slot = -1, r = [] as Array;
        for (var i = 0; i < l.size(); i++) { var e = l[i] as Array; if (id.equals(e[0])) { slot = numOf(e[1]); } }
        if (slot < 0) { slot = l.size() < PROF_KEEP ? l.size() : numOf((l[l.size() - 1] as Array)[1]); }
        r.add([id, slot]);
        for (var i1 = 0; i1 < l.size(); i1++) { var e1 = l[i1] as Array; if (numOf(e1[1]) != slot) { r.add(e1); } }
        store("pf" + slot.toString(), d);
        store("pfx", { "l" => r } as Dictionary);
    }
    function loadRoute(id as String) as Void {
        if (DEMO_FEED && id.find("demo-") == 0) { flow.setRoute(recorder.demoRoute(id.equals("demo-ride") ? "ride" : "run")); return; }
        if (!System.getDeviceSettings().phoneConnected) { flow.routeId = null; return; } // shown as "No route"
        api.route(id, method(:onRoute));
    }
    // the route: followed by Recorder.track, drawn from its flat face; a failed or late answer leaves no route
    function onRoute(code as Number, data) as Void {
        var want = flow.routeId;
        if (want == null) { return; }
        if (code == 401) { unpair(); }
        if (code == 200 && data instanceof Dictionary) {
            var d = data as Dictionary;
            if (!want.equals(strOf(d["id"]))) { return; } // the answer for an earlier choice
            var p = arrOf(d["p"]);
            if (fdPtsOk(p)) {
                var t = new RouteTrack(p);
                recorder.track = t;
                flow.setRoute(t.face(d));
                WatchUi.requestUpdate();
                return;
            }
        }
        flow.routeId = null; recorder.track = null; // shown as "No route"
        WatchUi.requestUpdate();
    }
    // 1.13.4: segBusy is cleared first (segsLoaded), so an answer that throws later never stops the next call
    function onSegs(code as Number, data) as Void {
        if (code == 401) { recorder.segsLoaded(null, now()); unpair(); return; }
        if (code == 200 && data instanceof Dictionary) { recorder.segsLoaded(arrOf((data as Dictionary)["segs"]), now()); }
        else { recorder.segsLoaded(null, now()); }
    }
    // 25.11.: the recovery snapshot (Health.mc), at most every 10 minutes and only with the phone in reach; any trouble only skips it
    function sendHealth() as Void {
        if (flow == null || api == null || !flow.paired || now() - healthAt < 600) { return; }
        if (!System.getDeviceSettings().phoneConnected) { return; }
        var h = null;
        try { h = healthSnapshot(); } catch (e) { h = null; }
        if (h == null) { return; }
        var hd = h as Dictionary;
        if (flow.err.length() > 0) { hd["err"] = flow.err; } // 1.13.4: the last error (the server drops keys it does not know, so this is safe)
        healthAt = now();
        api.health(h as Dictionary, method(:onHealth));
    }
    function onHealth(code as Number, data) as Void {
        if (code == 401) { unpair(); return; }
        if (code != 200) { healthAt = 0; } // not taken (phone, server): the next start or upload tries again
    }
    function unpair() as Void {
        Application.Storage.deleteValue("token");
        flow.paired = false;
        // 1.14.0 (the owner 08.12.): not paired is no screen of its own any more: whatever runs goes on (a recording, the trainer, a strength
        // session: before, only the outdoor recording was spared); History & settings says Pair with phone (an open one: its rows again)
        flow.lInval();
        if (flow.scr == S_MENU && flow.start == 0) { flow.menu = flow.menuFor(); }
        redraw();
    }

    // ---- optional: the strength workout as a native strength activity, so it also lands in Garmin Connect ----
    // Dedupe: Garmin Connect may pass it on to Strava; RIDEFRAME links a Strava "WeightTraining" within 2 minutes of a watch
    // session to it instead of keeping two (tools/watch-feed.mjs linkStrength, js/actimport.js), in either order.
    // 1.14.0: force = a free session (Free session): it is a timed recording by design, so it records even without the setting
    function startRecording(force as Boolean) as Void {
        if ((!force && Application.Properties.getValue("recordActivity") != true) || !(Toybox has :ActivityRecording)) { return; }
        rec = ActivityRecording.createSession({ :name => "Strength", :sport => Activity.SPORT_TRAINING, :subSport => Activity.SUB_SPORT_STRENGTH_TRAINING });
        rec.start();
    }
    var laps as Number = 0;
    function lap() as Void { // one lap per set, so the activity shows the sets as laps (real "sets" in the FIT file are not open to Connect IQ: VERIFY)
        if (flow.sets.size() > laps && rec.isRecording()) { rec.addLap(); }
        laps = flow.sets.size();
    }
    // VERIFY (Toybox.ActivityRecording.Session): stop() then start() again on the same session pauses and resumes its timer
    function pauseRecording(paused as Boolean) as Void {
        if (paused && rec.isRecording()) { rec.stop(); }
        else if (!paused && !rec.isRecording()) { rec.start(); }
    }
    function stopRecording(save as Boolean) as Void {
        if (rec.isRecording()) { rec.stop(); }
        if (save) { rec.save(); } else { rec.discard(); }
        rec = null; laps = 0;
    }
}

function getApp() as RideframeApp { return Application.getApp() as RideframeApp; }
