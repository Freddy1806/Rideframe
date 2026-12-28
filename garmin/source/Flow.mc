// RIDEFRAME on a Garmin watch: the state machine. A function-by-function port of js/watchflow.js (the browser preview and
// its Node tests use that file): same screens, same events, same numbers. Keep both in step when one changes.
// Time is in seconds (Time.now().value()); kg is a Float, reps a Number (a timed exercise: seconds).
// Outputs drained by RideframeApp: cues (vibrations) and out (requests to the server, saveAct).
// 23.11. (the owner's first day on his fenix 8): BACK goes back (SET / REST -> PICK -> END once sets are logged), START goes weight -> reps ->
// logged, E_DONE (the DONE pill) logs at once, E_START_HOLD switches the field, E_SCROLL (a dragged finger) moves lists, SMODE = Exercises or
// a saved workout, a workout keeps its items in the exercise list (sets carry "pi"), the paged summary, SAVEQ saves the session as a workout.
// Watch-only additions (not in the JS, the preview has no clock to hold): the hold timer of a timed exercise (holdAt,
// first START starts it, the second logs the seconds held, C_HOLD at the planned time) and the gps quality (gps).
// 19.11.: READY (run / ride) -> RPICK (UP / DOWN or a tap on the route line): None or a route sent from the phone; O_ROUTES asks
// for the list (GET /api/watch/routes), O_ROUTE for one route; the app answers with setRoutes / setRoute. The route is kept in
// the flat form of Feed.mc RouteTrack.face; routeNav takes the watch's own position on it.
// 23.11.: the indoor trainer (ERG, js/watchflow.js tOpen ... onTRec): HOME -> S_TSCAN (find / connect, Trainer.mc TLink) -> S_TREC (target, - / +,
// power, cadence, heart rate; 28.11.: the pages of tPages) <-> S_PAUSE (1.13.2: START; the ride menu is gone) -> S_TSUM. E_BLE carries the radio's
// events (TrainerBle.mc), O_TRAINER keeps the trainer's name and the last target, O_SAVEACT with tsum saves the ride (tbody = the upload).
// 1.14.1 (the owner: choose first, connect second): HOME -> S_TPICK (Free ride or a workout) -> S_TSCAN (find / connect; goes on by itself
// once the trainer is ready) -> S_THR -> S_TREC with the choice (tw); BACK: S_THR -> S_TSCAN -> S_TPICK (the choice focused) -> HOME.
// 23.11.7: a swipe without drag events moves a list SWIPE_ROWS rows (1.14.0: the wheel and lists that followed the finger are gone; the
// lists are the firmware's, Nav.mc), the six standard workouts (stdWorkouts) after the saved ones.
// 28.11. (27.11.3): the ride's pages (tPages: target, workout, body, stats, 1.15.2 dist; the phone's config "tp"), UP / DOWN page, held = +/- a step, the
// menu says "Back to ride" (it never paused). 27.11.: trainer workouts (js/watchflow.js tPick ... wkStep): S_TSCAN START -> S_TPICK (Free ride or a workout of rideList: the server's,
// GET /api/watch/rides, else the built-in 30 / 15) -> S_TREC steps through it (Trainer.mc TWork) by the ride's clock; + / - = the offsets.
// 1.12. (js 1.12 / 1.12.1): HOME's first row "Today" (today, the plan's workout, or sug, up to two suggestions; setToday, GET /api/watch/today)
// -> S_TODAY (START = the workout, the rows = a suggestion) -> its sport's start; 1.14.0: no "Today" row any more: the sport carries
// it (homeSub), S_TODAY is that sport's choice (Today's workout / Start), the trainer's is the first row of S_TPICK. The outdoor ride: HOME -> S_PSCAN (the power meter: the watch's own one first, E_SPW = Activity.Info.currentPower once
// a second; else pm, a second TLink with its own scan list and Skip) -> S_THR (hrTo "ready") -> S_READY -> S_REC with the new pages
// (Fields.mc: lap fields, gradient, batteries, the fuel reminder with its banner fuel, the lap page for LAP_SECS after a lap). S_TSCAN
// got a Skip too (a ride without a trainer, tnone). E_PBLE carries the power meter's radio, O_PM keeps its name (Storage "pm").
// 1.13.0 (js 1.12.2, the configurator): the config comes in the new watch's form (GET /api/watch/config?v=RF_VERSION): pages of 1 to 6
// fields, a map screen ["map"] (with a route the route page, else the track so far: trackPt, a point every TRK_M metres from the samples'
// "x" / "y", Recorder.mc), a graphic alone; an older config without a map screen keeps its route page ("map" on) last.
// 1.13.1 (the owner's first ride with 1.13.0: "everything is extremely jerky; in the workout chooser the touchscreen does not work at all,
// not even the buttons scroll"): the list model is kept (listItems / lInval, tSub) instead of being made again for every frame and every
// event; (1.14.0: step mode is gone with the finger-following lists); UP / DOWN held on a list = a row per repeat; frameMs (the app's frame time, the menu title shows it); the trainer's SKIP
// page (tPages "skip", wkSkip, the pill E_ITEM 3).
// 1.13.2 (the owner: "I cannot stop. I pressed every button"; js/watchflow.js PAUSE_ROWS ... keyUp): one pause list in every mode. START
// (top right) pauses on S_REC, S_TREC and strength's rest (strength's menu: Pause) and opens S_PAUSE: Resume (selected) / Save / Discard,
// the sport and the time on top; Discard asks once there (Keep / Discard). BACK = Resume (the confirm step: Keep). No hold to finish, no
// ride menu: the watts only on the target page. BACK = lap outdoors, nothing on the trainer. The keys act when they go down
// (FlowDelegate.mc KeyPad); taps within CONF_MS of the pause screen opening / changing step are dropped (ms: the app's System.getTimer()).
// 1.15.0 (the owner 23.12.: "plan a route in the app, send it to the watch, with the original climbing; simulate an e-bike"): the route ride on
// the trainer (RouteRide.mc, js/watchroute.js): S_TPICK's row Route (tlev T_RT: the routes from the phone; O_PROFILE loads one, setProfile) ->
// S_TSCAN -> S_THR -> S_TREC with the pages "route", "prof", "supp" (tw T_ROUTE, rr); the trainer follows the road's gradient (TLink.setGrade).
// An e-bike's support: UP / DOWN held or the page's - / + (E_ITEM SUP_ITEM, + 1), paused the list's last row (S_SUPP). A stage's end is a lap.
import Toybox.Lang;
import Toybox.Math;

// screens (js: SCR)
const S_START = 0;          // 24.11.: no longer shown (Strength opens the choice / the list at once); the number stays free
const S_PICK = 1;
const S_SET = 2;
const S_REST = 3;
const S_MENU = 4;
const S_SUM = 5;
const S_PAIR = 6;
const S_GLANCE = 7;
const S_HOME = 8;
const S_SMODE = 9;          // 23.11.: Exercises or a saved workout in one list (10 was WPICK)
const S_MORE = 11;
const S_READY = 12;
const S_REC = 13;
const S_PAUSE = 14;
const S_RSUM = 15;
const S_RPICK = 16;
const S_END = 17;          // 23.11.: BACK on the exercise list with sets logged: Keep training, Finish & save, Discard (asks once more)
const S_SAVEQ = 18;        // 23.11.: after the summary: save the session as a workout
const S_TSCAN = 19;        // 23.11.: the indoor trainer: the trainers nearby, or the state of the one chosen
const S_TREC = 20;         // the ERG ride
// 21: the ride menu until 1.13.1, free
const S_TSUM = 22;         // its summary
// 23.11.7 (js DRAG_ROW, DRAG_MENU, SWIPE_ROWS): a finger moves a list one row per distance between two rows as drawn (lists 0.2 of the
// screen, menus 0.17, the start menu HOME_DY), summed over the drag events; a swipe without drag events moves SWIPE_ROWS rows
const DRAG_ROW = 0.2;
const DRAG_MENU = 0.17;
const SWIPE_ROWS = 3;
// the start menu (js/watchflow.js HOME_FIT, HOME_LAY): four rows at once; first row y, row step (= touch target) in screen fractions
const HOME_FIT = 4;
const HOME_Y0 = 0.27;
const HOME_DY = 0.155;
const S_THR = 24;          // 27.11.2: the heart rate step, 27.11.7: between the connected trainer and the choice
const HR_LIVE_S = 15;      // a heart rate older than this is not there any more
const HR_SHOW_S = 2;       // the step shows a heart rate this long, then the choice opens by itself (27.11.7)
const S_TPICK = 23;        // 27.11.: the trainer: Free ride (ERG) or a workout (rideList); 27.11.6: in three steps (tlev)
const S_TODAY = 25;        // 1.14.0: a sport's choice with today's entry: Today's workout / Start (a list; dsp the sport)
const S_PSCAN = 26;        // 1.12.: the outdoor ride's power meter step (the watch's own one, else the app's own link pm)
const S_HIST = 27;         // 1.13.5: the history (the start menu's MENU: History), a list of the last activities
const S_HDET = 28;         // 1.13.5: one of them (UP / DOWN the one before / after)
const S_KREC = 29;         // 1.14.0 (js SCR.KREC): the free strength session (Free session): the time, the heart rate; START = the pause list
const S_AREAS = 30;        // 1.14.0 (js SCR.AREAS): after its Save, once: What did you train? (Nav.mc: a Menu2 of ToggleMenuItems)
const S_SUPP = 31;         // 1.15.0 (js SCR.SUPP): the pause list's Support: Off, the bike's modes, Auto
// events (js: the ev strings of handle())
const E_UP = 1;
const E_DOWN = 2;
const E_UP_HOLD = 3;
const E_DOWN_HOLD = 4;
const E_START = 5;
const E_BACK = 6;
const E_MENU = 7;
const E_SWIPE_UP = 8;
const E_SWIPE_DOWN = 9;
const E_SWIPE_LEFT = 10;
const E_SWIPE_RIGHT = 11;
const E_TAP = 12;
const E_ITEM = 13;
// 1.14.0: the watt page's buttons (js WQ_ITEM, WQ_D): E_ITEM WQ_ITEM + q, q = 0 top left -5, 1 top right +5, 2 bottom left -1, 3 bottom right +1
const WQ_ITEM = 4;
const SUP_ITEM = 8;        // 1.15.0 (js SUP_ITEM): the support page's buttons: 8 = one mode down, 9 = one up
const E_FOCUS = 14;
const E_HR = 15;
const E_TICK = 16;
const E_SAMPLE = 17;
const E_SEG = 18;
// 19, 20: E_HOLD_START / E_HOLD_END until 1.13.1 (the pause screen's hold to finish), free
const E_SCROLL = 21;       // 23.11.: a finger dragged over a list or the summary, arg = rows (+ = on down the list)
const E_DONE = 22;         // 23.11.: the set screen's DONE pill (logs at once; START goes weight -> reps -> logged)
const E_START_HOLD = 23;   // 23.11.: START held: weight <-> reps
const E_BLE = 24;          // 23.11.: the trainer's radio (TrainerBle.mc): arg = { "k" => "found" | "conn" | "drop" | "done" | "ind", ... }
// 25 .. 29, 32: E_WHEEL, E_DRAG, E_DRAG_END, E_ANIM, E_PRESS, E_TOUCH until 1.13.6 (the wheel, lists that followed the finger, the tap
// flash, the lit row); 1.14.0: the lists are the firmware's (Nav.mc), a tap acts at once; the numbers stay free
const E_PBLE = 30;         // 1.12.: the power meter's radio (TrainerBle.mc while pm is on), arg as E_BLE
const E_SPW = 31;          // 1.12.1: the watch's own power (Activity.Info.currentPower) once a second, arg = watts, null = none
const E_SETVAL = 33;       // 1.14.2 (js 'setval'): the set screen's firmware wheel (Wheel.mc) accepted: arg = [column (0 kg, 1 reps / seconds), value]
const TICK_MS = 200;       // RideframeApp's timer on the live screens
const IDLE_MS = 1000;      // and on the others
// vibration cues
const C_SET = 1;
const C_PR = 2;
const C_REST = 3;
const C_DONE = 4;
const C_ERROR = 5;
const C_START = 6;
const C_STOP = 7;
const C_LAP = 8;
const C_SEG = 9;
const C_HOLD = 10;
const C_TICK = 11;         // 23.11.7: one wheel step (js 'tick'): a very short vibration
const C_TAP = 12;          // 27.11.6: a tap taken (js 'tap'): a short light vibration
const C_FUEL = 13;         // 1.12.: the drink / eat reminder (js 'fuel')
// 1.14.5 (js 'work', 'recov', 'last', 'pre', 'fin'): a round of work starts, recovery / rest starts, the last round of a block starts, the
// 3-2-1 tick before a timed step ends, the workout is over (cueVibe / cueTone: what each one plays)
const C_WORK = 14;
const C_RECOV = 15;
const C_LASTR = 16;
const C_PRE = 17;
const C_FIN = 18;
// requests
const O_SEND = 1;
const O_PAIR = 2;
const O_SETUP = 3;
const O_EXIT = 4;
const O_SAVEACT = 5;
const O_ROUTES = 6;
const O_ROUTE = 7;
const O_TPL = 8;           // 23.11.: a workout saved on the watch: keep setup and cfg in Storage (it is queued for POST /api/watch/workout)
const O_TRAINER = 9;       // 23.11.: keep the trainer's name (link.want) and the last target (tTgt) in Storage
const O_PM = 11;           // 1.12.: keep the power meter's name (pm.want) in Storage "pm"
const O_KEEP = 10;         // 24.11.: keep the setup in Storage (a finished session changed last time's sets, js 'keep')
// menu items (js: MENU)
const M_EX = "Change exercise";
const M_SKIP = "Skip exercise";
const M_UNDO = "Undo last set";
const M_FIN = "Finish";
const M_PAUSE = "Pause";
const M_SYNC = "Sync now";
const M_PAIR = "Pair with phone";
const M_HIST = "History";             // 1.13.5
const M_CONN = "Connected";           // 1.14.0 (js MENU.CONN): paired: the account's name as its sub line (Draw.subOf), nothing on select
const M_REPAIR = "Pair again";        // 1.14.0 (js MENU.REPAIR): below Sync now, instead of "Pair with phone"
const M_CUES = "Round cues";          // 1.14.5 (js MENU.CUES): History & settings, below History: START switches RC_LABS (Storage "rcue")
const SET_ROW = "set";                // 1.14.0 (js SET_ROW, SET_LAB): the start list's last row, History & settings
const SET_LAB = "History & settings";
const ACCT_MAX = 40;                  // 1.14.0 (js ACCT_MAX)
const FREE_ROW = "Free";
// 1.14.0 (js FREE_SESS, AREAS, AREA_KEYS, AREA_DONE, AREA_SKIP, AREA_Q, SMODE_SEL): the strength choice's first row, the areas a free
// session may name (the upload's keys: tools/watch-api.mjs AREAS), the last two rows, the question; the choice opens on Exercises (row 1)
const FREE_SESS = "Free session";
const AREAS = ["Push", "Pull", "Legs", "Core", "Full body", "Mobility"];
const AREA_KEYS = ["push", "pull", "legs", "core", "full", "mobility"];
const AREA_DONE = "Done";
const AREA_SKIP = "Skip";
const AREA_Q = "What did you train?";
const SMODE_SEL = 1;
const FREE_RIDE = "Free ride (ERG)";   // 27.11.: js FREE_RIDE
const T_FREE_SUB = "One target, + / - change it|One target"; // 1.13.1: js T_FREE_SUB (Free ride's sub line)
// 27.11.6 (js TRAINING, CATS): S_TPICK is a chooser in three steps (tlev): Free ride / Training, the categories with workouts, a category's
// workouts. The server sends each workout's category letter as "c" (tools/watch-api.mjs rideWorkouts); one without it is under Other
const TRAINING = "Training";
// 1.15.0 (js ROUTE_ROW, SUPPORT, T_ROUTE, T_RT): the first step's row Route, the pause list's Support, tw of a route ride, tlev of its list
const ROUTE_ROW = "Route";
const SUPPORT = "Support: ";
const T_ROUTE = -2;
const T_RT = 3;
const CAT_K = ["e", "t", "v", "a", "f", "o"];
const CAT_N = ["Endurance", "Threshold", "VO2max", "Anaerobic", "FTP test", "Other"];
// 1.14.3 (js GROUPS, G_OTHER, PG_RECENT, RECENT_LAB, RECENT_MAX, EX_GROUP, EX_START; the owner 18.12.: "put the exercises into groups:
// legs, shoulders, back, chest and arms"): S_PICK in two steps (pgrp: -1 the first step, 0 .. 6 a group, PG_RECENT Recent). A group row is
// [-1 - g, -1]. EXG_ID / EXG_G: the group of every standard exercise, the one table (tools/watchflow-test.mjs compares it with js EX_GROUP);
// an exercise not in it takes the server's "g" (the phone's group), else Other. EXS_ID / EXS_KG / EXS_R: start values other than 20 x 8
const GROUPS = ["Legs", "Shoulders", "Back", "Chest", "Arms", "Core", "Other"];
const G_OTHER = 6;
const PG_RECENT = 7;
const RECENT_LAB = "Recent";
const RECENT_MAX = 8;
const EXG_ID = ["squat", "frontsquat", "legpress", "rdl", "lunge", "legcurl", "calf",
    "ohp", "lateral",
    "pull", "lat", "row", "cable", "dead", "oap_90_l", "oap_90_r", "oap_neg_l", "oap_neg_r", "oap_asst_l", "oap_asst_r",
    "oap_hold_l", "oap_hold_r", "oap_negr_l", "oap_negr_r", "wpull",
    "bench", "incline", "dip", "push", "oapu_inc_l", "oapu_inc_r", "archer_pu", "oapu_neg_l", "oapu_neg_r",
    "oapu_hold_l", "oapu_hold_r", "oapu_negr_l", "oapu_negr_r", "wpush",
    "curl", "tri",
    "plank"];
const EXG_G = [0, 0, 0, 0, 0, 0, 0,
    1, 1,
    2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2,
    2, 2, 2, 2, 2,
    3, 3, 3, 3, 3, 3, 3, 3, 3,
    3, 3, 3, 3, 3,
    4, 4,
    5];
// 1.14.4: the weighted pull-ups / push-ups start on 5 kg x 5 / 10 kg x 8 added (js EX_START)
const EXS_ID = ["lateral", "wpull", "wpush"];
const EXS_KG = [7.5, 5.0, 10.0];
const EXS_R = [12, 5, 8];
const WK_DONE_S = 30;                  // "Workout done" shows this long
// 1.13.2 (js PAUSE_ROWS, PAUSE_CONF, CONF_MS): the pause list, its confirm step, the ms a tap is dropped after it opened / changed step
const PAUSE_ROWS = ["Resume", "Save", "Discard"];
const PAUSE_CONF = ["Keep", "Discard"];
const CONF_MS = 600;
// js/watchflow.js VERSION: the menu title shows it
const RF_VERSION = "1.15.2";
// pairing states / sum states
const P_ENTER = 0;
const P_SENDING = 1;
const P_FAIL = 2;
const ST_SENDING = 0;
const ST_SAVED = 1;
const ST_QUEUED = 2;
const ST_FAILED = 3;
const R_OK = 0;
const R_RETRY = 1;
const R_DROP = 2;
// recording states (js: rec.st 'run' / 'pause')
const RS_RUN = 0;
const RS_PAUSE = 1;

const KG_STEP = 2.5;
const KG_HOLD = 10.0;
const KG_MAX = 500.0;
const REPS_HOLD = 5;
const REPS_MAX = 100;
const SEC_STEP = 5;
const SEC_HOLD = 15;
const SEC_MAX = 600;
const WHEEL_TITLE = 16;    // 1.14.2 (js WHEEL_TITLE): the weight wheel's title "<exercise> · kg" up to this many characters, else "kg"
const REST_STEP = 15;
const PR_SECS = 3;
const LAP_SECS = 5;
const SEG_SECS = 5;
const PAUSE_MS = 0.7;
// 1.13.4 (js RESUME_MS, RESUME_N; the owner: auto pause resumed as soon as he moved his arm): paused below PAUSE_MS at once, resumed only
// after RESUME_N samples in a row at RESUME_MS or more (Rec.mv counts them). No auto lap any more (laps only by BACK)
const RESUME_MS = 1.5;
const RESUME_N = 3;
// 1.13.4 (js ERR_ROW, ERR_MAX): the crash guard's last error as the start menu's first row (RideframeApp.guard); START on it clears it
const ERR_ROW = "Error: ";
const ERR_MAX = 60;
const O_ERRCLR = 12;       // 1.13.4: the last error was read (the menu row): the app deletes Storage "err"
// 1.13.5 (js HIST_MAX ... H_ID, MON): the history: after a save (the native save first) O_HIST asks the app for the entry ("w": HW_REC run /
// ride / more, HW_TR the trainer, HW_SUM strength); the app makes it (histAdd) inside its crash guard and keeps hist in Storage "hist".
// An entry is an Array of HN values: [sport, name, start (Unix s), local MMDDhhmm, moving s, metres, avg HR, max HR, avg W, NP, kcal (the
// trainer: kJ), laps (strength: exercises), sets, 1 = uploaded, the upload's id]
const O_HIST = 13;
const O_KREC = 14;         // 1.14.0 (js 'krec'): a free session started: the app records the native strength activity (even without recordActivity)
const SESS_NAME = 40;      // 1.14.5 (js SESS_NAME): the most characters of a workout's name in the strength upload ("name")
const O_RCUE = 15;         // 1.14.5 (js 'rcue'): Round cues changed: the app keeps rcm in Storage "rcue"
// 1.14.5 (js RC_*, RK_*, CARD_S, PRE_LONG, PRE_MIN, TN_*): the setting Round cues (Tone + vibration / Vibration only / Off), a round's kind
// (recovery / rest, work, the last round of a block, the workout over), the card's seconds, the 3-2-1 rule, the built-in tones
const RC_TV = 0;
const RC_VIB = 1;
const RC_OFF = 2;
const RC_LABS = ["Tone + vibration", "Vibration only", "Off"];
const RK_REST = 0;
const RK_WORK = 1;
const RK_LAST = 2;
const RK_DONE = 3;
const CARD_S = 4;
const PRE_LONG = 20;
const PRE_MIN = 5;
const TN_HI = 1;
const TN_LO = 2;
const TN_KEY = 3;
const TN_OK = 4;
// 1.13.5 (js F.pcal '', 'ask', 'cal'): the power meter's calibration on S_PSCAN
const PC_OFF = 0;
const PC_ASK = 1;
const PC_CAL = 2;
const HW_REC = 0;
const HW_TR = 1;
const HW_SUM = 2;
const HIST_MAX = 10;
const HN = 15;
const H_K = 0;
const H_N = 1;
const H_AT = 2;
const H_LT = 3;
const H_T = 4;
const H_D = 5;
const H_HR = 6;
const H_HX = 7;
const H_PW = 8;
const H_NP = 9;
const H_KC = 10;
const H_LAPS = 11;
const H_SETS = 12;
const H_UP = 13;
const H_ID = 14;
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const O_PROFILE = 15;      // 1.15.0 (js 'profile'): a route's height profile ("id"): the app answers with setProfile
const CRUMB_S = 30;        // 1.13.4: RideframeApp.crumb: where a recording is, written this often (s) while it runs
// 1.12. (js EL_M ... FUEL_S, SKIP, SPW_S): the elevation profile (a point each EL_M metres, at most EL_MAX, then every other one
// goes and the step doubles); the gradient over the last GRADE_M metres (points at least GRADE_DM apart), shown from GRADE_MIN metres on;
// the fuel banner FUEL_S seconds; the scan lists' last row; the watch's own power older than SPW_S s is gone
const EL_M = 50.0;
const EL_MAX = 64;
const GRADE_M = 100.0;
const GRADE_DM = 10.0;
const GRADE_MIN = 20.0;
const FUEL_S = 10;
const SKIP_ROW = "Skip";
const SPW_S = 5;
// 1.13.0 (js TRK_M, TRK_MAX): the map screen's track: a point each TRK_M metres, at most TRK_MAX (then every other one goes, the step doubles)
const TRK_M = 25.0;
const TRK_MAX = 120;

// ---- small typed readers for JSON values (Dictionary / Array elements are untyped) ----
function numOf(v) as Number {
    if (v instanceof Number) { return v as Number; }
    if (v instanceof Float) { return (v as Float).toNumber(); }
    if (v instanceof Double) { return (v as Double).toNumber(); }
    if (v instanceof Long) { return (v as Long).toNumber(); }
    return 0;
}
function fltOf(v) as Float {
    if (v instanceof Float) { return v as Float; }
    if (v instanceof Number) { return (v as Number).toFloat(); }
    if (v instanceof Double) { return (v as Double).toFloat(); }
    if (v instanceof Long) { return (v as Long).toFloat(); }
    return 0.0;
}
function strOf(v) as String { return v instanceof String ? v as String : ""; }
function arrOf(v) as Array { return v instanceof Array ? v as Array : [] as Array; }
// 1.14.5 (js roundCue): the cue when a round starts: p / c the step before / now (the same: none, -1), k its kind (RK_*), m the setting;
// the end of a workout (C_FIN) cues in every setting, Off silences only the rounds
function roundCue(p as Number, c as Number, k as Number, m as Number) as Number {
    if (p == c) { return -1; }
    if (k == RK_DONE) { return C_FIN; }
    if (m == RC_OFF) { return -1; }
    return k == RK_WORK ? C_WORK : (k == RK_LAST ? C_LASTR : C_RECOV);
}
// 1.14.5 (js preCue): the 3-2-1 before a timed step of d s ends (left = whole seconds left): 3, 2, 1 when d > PRE_LONG, only 1 when
// PRE_MIN < d <= PRE_LONG, none for d <= PRE_MIN or with Off; C_PRE or -1
function preCue(d as Number, left as Number, m as Number) as Number {
    if (m == RC_OFF || d <= PRE_MIN || left < 1) { return -1; }
    return (d > PRE_LONG ? left <= 3 : left == 1) ? C_PRE : -1;
}
// 1.14.5: THE cue table (js CUE_TAB): the vibration of cue c [duty %, ms, duty, ms, ...] (RideframeApp.vibe makes the VibeProfiles)
function cueVibe(c as Number) as Array<Number> {
    // VERIFY (1.14.5): on the fenix 8 the 40 ms tick (C_PRE) and the 50 % soft pulse (C_RECOV) are felt while riding, and the strong double is told from them
    if (c == C_WORK) { return [100, 250, 0, 120, 100, 250] as Array<Number>; }
    if (c == C_RECOV) { return [50, 300] as Array<Number>; }
    if (c == C_LASTR) { return [100, 250, 0, 120, 100, 250, 0, 120, 100, 250] as Array<Number>; }
    if (c == C_PRE) { return [40, 40] as Array<Number>; }
    if (c == C_FIN) { return [100, 800] as Array<Number>; }
    if (c == C_HOLD || c == C_REST) { return [80, 200, 0, 120, 80, 200, 0, 120, 80, 200] as Array<Number>; }
    if (c == C_PR || c == C_LAP) { return [100, 300, 0, 150, 100, 300] as Array<Number>; }
    if (c == C_DONE) { return [100, 500] as Array<Number>; }
    if (c == C_ERROR) { return [50, 100, 0, 100, 50, 100] as Array<Number>; }
    if (c == C_TICK) { return [30, 20] as Array<Number>; }
    if (c == C_TAP) { return [50, 40] as Array<Number>; }
    if (c == C_STOP || c == C_SEG) { return [80, 150, 0, 120, 80, 150] as Array<Number>; }
    return [60, 150] as Array<Number>; // set, start, fuel
}
// 1.14.5 (js CUE_TAB): the tone of cue c [Hz, ms, ...] for Attention.ToneProfile ([] none); played only with Round cues = Tone + vibration
function cueTone(c as Number) as Array<Number> {
    if (c == C_WORK) { return [660, 90, 880, 90, 1320, 180] as Array<Number>; }
    if (c == C_RECOV) { return [1320, 90, 880, 90, 587, 200] as Array<Number>; }
    if (c == C_LASTR) { return [660, 90, 880, 90, 1320, 120, 1760, 220] as Array<Number>; }
    if (c == C_PRE) { return [1760, 40] as Array<Number>; }
    if (c == C_FIN) { return [880, 150, 1100, 150, 1320, 150, 1760, 400] as Array<Number>; }
    if (c == C_HOLD) { return [1320, 90, 880, 90, 587, 200] as Array<Number>; }
    return [] as Array<Number>;
}
// 1.14.5 (js CUE_TAB): the built-in tone where the watch has no ToneProfile (TN_*, 0 none)
function cueTone0(c as Number) as Number {
    if (c == C_WORK) { return TN_HI; }
    if (c == C_RECOV) { return TN_LO; }
    if (c == C_LASTR) { return TN_HI; }
    if (c == C_PRE) { return TN_KEY; }
    if (c == C_FIN) { return TN_OK; }
    if (c == C_HOLD) { return TN_LO; }
    return 0;
}
function rnd(x as Float) as Number { return x >= 0.0 ? (x + 0.5).toNumber() : -((0.5 - x).toNumber()); }
function imax(a as Number, b as Number) as Number { return a > b ? a : b; }
function imin(a as Number, b as Number) as Number { return a < b ? a : b; }

// Epley, like kraftlib.js
function e1rm(kg as Float, r as Number) as Float {
    if (kg <= 0 || r <= 0) { return 0.0; }
    return r == 1 ? kg : kg * (1.0 + r / 30.0);
}
// the index of exercise id in a list of exercise Dictionaries, or -1
function exIndex(ex as Array, id) as Number {
    var s = strOf(id);
    for (var i = 0; i < ex.size(); i++) {
        var e = ex[i];
        if (e instanceof Dictionary && s.equals(strOf((e as Dictionary)["id"]))) { return i; }
    }
    return -1;
}
// js: exGroup(e) (1.14.3): the group index of exercise e: the table, else the "g" the server sent (one of GROUPS), else Other
function exGroup(e) as Number {
    if (!(e instanceof Dictionary)) { return G_OTHER; }
    var d = e as Dictionary, k = EXG_ID.indexOf(strOf(d["id"]));
    if (k >= 0) { return EXG_G[k]; }
    var g = d["g"];
    if (g instanceof String) { var i = GROUPS.indexOf(g); if (i >= 0) { return i; } }
    return G_OTHER;
}
// js: order(setup): the free picker's order: done lately, then the 20 standard exercises, then everything else
function order(s as Dictionary) as Array<Number> {
    var ex = arrOf(s["ex"]), out = [] as Array<Number>, ids = [] as Array;
    ids.addAll(arrOf(s["recent"]));
    ids.addAll(arrOf(s["top"]));
    for (var k = 0; k < ids.size(); k++) { var i = exIndex(ex, ids[k]); if (i >= 0 && out.indexOf(i) < 0) { out.add(i); } }
    for (var i = 0; i < ex.size(); i++) { if (out.indexOf(i) < 0) { out.add(i); } }
    return out;
}
// js: keepLast(setup, sess): a finished session in the cached setup at once (no phone for days, or the server's setup back before the
// upload): each exercise done gets these sets as its last ("s", at most 6) and the best ("b") raised; "recent" and "last" updated
function keepLast(st as Dictionary, sess) as Void {
    if (!(sess instanceof Dictionary)) { return; }
    var ss = arrOf((sess as Dictionary)["sets"]), ex = arrOf(st["ex"]), ids = [] as Array<String>;
    if (ss.size() == 0) { return; }
    for (var i0 = 0; i0 < ss.size(); i0++) { var id = strOf((ss[i0] as Dictionary)["ex"]); if (ids.indexOf(id) < 0) { ids.add(id); } }
    for (var k = 0; k < ids.size(); k++) {
        var j = exIndex(ex, ids[k]);
        if (j < 0) { continue; }
        var e = ex[j] as Dictionary, t = strOf(e["t"]), l = [] as Array, best = 0.0;
        for (var i = 0; i < ss.size(); i++) {
            var x = ss[i] as Dictionary;
            if (!ids[k].equals(strOf(x["ex"]))) { continue; }
            var kg = fltOf(x["kg"]), r = numOf(x["reps"]);
            if (l.size() < 6) { l.add("time".equals(t) ? [0, r] : [kg, r]); }
            e["ls"] = "time".equals(t) ? [0, r] : [kg, r]; // 1.14.2: its last set (the next session starts on it, prefillOf)
            var v = "bw".equals(t) || "time".equals(t) ? r.toFloat() : e1rm(kg, r);
            if (v > best) { best = v; }
        }
        e["s"] = l;
        if (best > fltOf(e["b"])) { e["b"] = rnd(best * 10.0) / 10.0; }
    }
    var rc = ids.slice(0, ids.size()) as Array, old = arrOf(st["recent"]);
    for (var i2 = 0; i2 < old.size(); i2++) { if (ids.indexOf(strOf(old[i2])) < 0) { rc.add(old[i2]); } }
    st["recent"] = rc.size() > 8 ? rc.slice(0, 8) : rc;
    var at = numOf((sess as Dictionary)["start"]), la = st["last"];
    if (!(la instanceof Dictionary) || numOf((la as Dictionary)["at"]) <= at) { st["last"] = { "at" => at, "sets" => ss.size(), "n" => "" }; }
}
// a config from GET /api/watch/config (or the cache) that the flow can use (js: setConfig's check)
function cfgOk(c) as Boolean {
    if (!(c instanceof Dictionary)) { return false; }
    var d = c as Dictionary;
    var ks = ["run", "ride", "other"] as Array<String>;
    for (var i = 0; i < ks.size(); i++) {
        var s = d[ks[i]];
        if (!(s instanceof Dictionary) || !((s as Dictionary)["p"] instanceof Array)) { return false; }
    }
    return true;
}

// js: STD_W (23.11.7, Freddy: "standard workouts"): six workouts built into the watch, no account or phone needed; items
// [ex, sets, reps, kg (0 = last time's / the start value), rest, name, type] from the 20 standard exercises; made once, then kept
var gStd as Array<Dictionary> or Null = null;
function stdW(id as String, n as String, it as Array) as Dictionary { return { "id" => id, "n" => n, "it" => it, "std" => true } as Dictionary; }
function stdWorkouts() as Array<Dictionary> {
    var r = gStd;
    if (r != null) { return r; }
    r = [
        stdW("std-push", "Push day", [["bench", 4, 6, 0, 120, "Bench press", "w"], ["ohp", 3, 8, 0, 120, "Overhead press", "w"], ["incline", 3, 10, 0, 90, "Incline bench press", "w"],
            ["dip", 3, 10, 0, 90, "Dips", "bw"], ["lateral", 3, 12, 0, 60, "Lateral raise", "w"], ["tri", 3, 12, 0, 60, "Triceps pushdown", "w"]]),
        stdW("std-pull", "Pull day", [["pull", 4, 6, 0, 120, "Pull-ups", "bw"], ["row", 4, 8, 0, 120, "Barbell row", "w"], ["lat", 3, 10, 0, 90, "Lat pulldown", "w"],
            ["cable", 3, 12, 0, 90, "Cable row", "w"], ["curl", 3, 12, 0, 60, "Biceps curl", "w"]]),
        stdW("std-legs", "Leg day", [["squat", 4, 6, 0, 120, "Squat", "w"], ["rdl", 3, 8, 0, 120, "Romanian deadlift", "w"], ["legpress", 3, 10, 0, 90, "Leg press", "w"],
            ["legcurl", 3, 12, 0, 60, "Leg curl", "w"], ["calf", 3, 15, 0, 60, "Calf raise", "w"]]),
        stdW("std-upper", "Upper body", [["bench", 3, 8, 0, 120, "Bench press", "w"], ["row", 3, 8, 0, 120, "Barbell row", "w"], ["ohp", 3, 10, 0, 90, "Overhead press", "w"],
            ["lat", 3, 10, 0, 90, "Lat pulldown", "w"], ["curl", 3, 12, 0, 60, "Biceps curl", "w"], ["tri", 3, 12, 0, 60, "Triceps pushdown", "w"]]),
        stdW("std-lower", "Lower body", [["frontsquat", 3, 8, 0, 120, "Front squat", "w"], ["dead", 3, 5, 0, 120, "Deadlift", "w"], ["lunge", 3, 10, 0, 90, "Lunges", "w"],
            ["legcurl", 3, 12, 0, 60, "Leg curl", "w"], ["calf", 3, 15, 0, 60, "Calf raise", "w"]]),
        stdW("std-full", "Full body", [["squat", 3, 8, 0, 120, "Squat", "w"], ["bench", 3, 8, 0, 120, "Bench press", "w"], ["row", 3, 8, 0, 90, "Barbell row", "w"],
            ["ohp", 3, 10, 0, 90, "Overhead press", "w"], ["plank", 3, 60, 0, 60, "Plank", "time"]]),
        // 1.14.4 (the owner 19.12., js STD_DEF): an 8th value 1 = this item and the next alternate set by set (the arms, altOf)
        stdW("std-oapull", "One-arm pull-up", [["pull", 2, 6, 0, 60, "Pull-ups", "bw"], ["oap_hold_r", 3, 10, 0, 30, "OA lock-off right", "time", 1], ["oap_hold_l", 3, 10, 0, 60, "OA lock-off left", "time"],
            ["oap_negr_r", 3, 4, 0, 60, "Negatives right", "bw", 1], ["oap_negr_l", 3, 4, 0, 90, "Negatives left", "bw"], ["wpull", 3, 5, 0, 120, "Weighted pull-ups", "w"]]),
        stdW("std-oapush", "One-arm push-up", [["push", 2, 10, 0, 60, "Push-ups", "bw"], ["oapu_hold_r", 3, 10, 0, 30, "OA hold right", "time", 1], ["oapu_hold_l", 3, 10, 0, 60, "OA hold left", "time"],
            ["oapu_negr_r", 3, 4, 0, 60, "Negatives right", "bw", 1], ["oapu_negr_l", 3, 4, 0, 90, "Negatives left", "bw"], ["wpush", 3, 8, 0, 120, "Weighted push-ups", "w"]])
    ] as Array<Dictionary>;
    gStd = r;
    return r;
}

// js: newRec(now): one recording (run, ride, other). Rings instead of growing arrays: p3 (3 s power), p30 (NP).
class Rec {
    var st as Number = RS_RUN;
    var start as Number = 0;
    var t as Number = 0;            // seconds moving (the timer, stops on pause and auto pause)
    var d as Float = 0.0;           // metres
    var v as Float = 0.0;           // m/s now
    var hr as Number = 0;
    var hrMax as Number = 190;
    var cad as Number = 0;
    var pw as Number = 0;
    var p3 as Array<Number> = [0, 0, 0] as Array<Number>;
    var p3N as Number = 0;
    var p3I as Number = 0;
    var pwSum as Float = 0.0;
    var p30 as Array<Number> = [] as Array<Number>;
    var p30N as Number = 0;
    var p30I as Number = 0;
    var p30Sum as Number = 0;
    var np4 as Float = 0.0;
    var npN as Number = 0;
    var gain as Float = 0.0;
    var kcal as Float = 0.0;
    var auto as Boolean = false;
    var mv as Number = 0;            // 1.13.4: samples in a row at RESUME_MS or more while auto paused (js mv)
    var pg as Number = 0;
    var lapT0 as Number = 0;
    var lapD0 as Float = 0.0;
    var lapN as Number = 0;          // js: laps.length (the laps themselves are not kept)
    // 1.12.: heart rate sums (the lap's average), the lap's start sums and max, the finished lap shown (lv: "t0", "d0", "p0", "h0", "n0",
    // "hrMax", "until") and the page it opened (lpg: "back", "until"); the altitude, the gradient's points and value, the elevation
    // profile (el, a point every elDm metres from elD on); the batteries; the fuel intervals and when they are due (s of ride time)
    var hrS as Number = 0;
    var hrN as Number = 0;
    var hx as Number = 0;            // 1.13.5: the ride's max heart rate (js hx, the history)
    var lapP0 as Float = 0.0;
    var lapH0 as Number = 0;
    var lapN0 as Number = 0;
    var lhMax as Number = 0;
    var lv as Dictionary or Null = null;
    var lpg as Dictionary or Null = null;
    var done as Boolean = false;     // js lapView's done: this is the lap just finished (the lap page's header)
    var alt as Float or Null = null;
    var gq as Array<Array<Float>> = [] as Array<Array<Float>>;
    var gr as Float or Null = null;
    var el as Array<Number> = [] as Array<Number>;
    var elD as Float = 0.0;
    var elDm as Float = EL_M;
    var batt as Number = -1;
    var pmBatt as Number = -1;
    var drI as Number = 0;
    var drk as Number = 0;
    var eaI as Number = 0;
    var eak as Number = 0;
    // 1.13.0 (js trk, trD, trDm): the track for the map screen as two flat lists (m east / north of the start), a point every trDm metres
    // from trD on; the pool swim's values (js lens, strk, restS; no swim recording on the watch yet)
    var trX as Array<Number> = [] as Array<Number>;
    var trY as Array<Number> = [] as Array<Number>;
    var trD as Float = 0.0;
    var trDm as Float = TRK_M;
    var lens as Number = 0;
    var strk as Number = 0;
    var restS as Number = -1;

    function initialize(now as Number) {
        start = now;
        for (var i = 0; i < 30; i++) { p30.add(0); }
    }
}

class Flow {
    var setup as Dictionary = {} as Dictionary;
    var list as Array<Number> = [] as Array<Number>;
    var cfg as Dictionary;
    var last as String = "run";
    var paired as Boolean;
    var queue as Array<Dictionary>;
    var scr as Number = S_HOME;
    var back as Number = S_HOME;
    var sel as Number = 0;
    var menu as Array<String> = [] as Array<String>;
    var cur as Number = 0;
    var focus as Number = 0;
    var kg as Float = 0.0;
    var reps as Number = 0;
    var sets as Array<Dictionary> = [] as Array<Dictionary>;   // [{ "ex", "kg", "reps", "t", "pr"? }]
    var start as Number = 0;
    var restEnd as Number = 0;
    var restLen as Number = 0;
    var plan as Array<Number> or Null = null;                  // js: plan { w, i, on } as [w, i, on (1 / 0)]; sets on a planned item carry "pi"
    var planSkip as Array<Number> = [] as Array<Number>;       // js: plan.skip
    var endConf as Boolean = false;                            // S_END: the Discard step
    var saveq as Dictionary or Null = null;                    // js: F.saveq { "it", "n", "rows", "wid"?, "wn"? }
    var flash as Dictionary or Null = null;                    // { "k" => "pr" | "lap", "until", ... }
    var sum as Dictionary or Null = null;                      // { "id", "dur", "sets", "vol", "exs", "prs", "st", "hr" ({ avg, max } or null), "ex" ([{ n, t, s: [[kg, reps, pr]] }]) }
    var hr as Number = 0;
    var hrN as Number = 0;
    var hrSum as Number = 0;
    var hrMax as Number = 0;
    var pairD as Array<Number> = [0, 0, 0, 0, 0, 0] as Array<Number>;
    var pairI as Number = 0;
    // 1.13.1 (js F.frameMs, F.lc): the app's smoothed frame time in ms (0 = none yet), the kept list model: its rows, TPICK's sub lines,
    // and its key (the screen, tlev, tcat)
    var frameMs as Number = 0;
    var bsel as Number = 0;        // 1.13.6 (js F.bsel): the row of the screen the menu came from
    var lItems as Array<String> or Null = null;
    var lSubs as Array or Null = null;
    var lkScr as Number = -1;
    var lkLev as Number = -1;
    var lkCat as String = "";
    var lkGrp as Number = -1;      // 1.14.3: the list model's exercise list step
    var pkG as Array<Number> or Null = null;              // 1.14.3 (js F.pkG): the group of every setup index, kept with the list model
    var pRows as Array<Array<Number>> or Null = null;     // 1.14.3 (js F.pkR): the rows of the exercise list's step pRowsG
    var pRowsG as Number = -99;
    var pairSt as Number = P_ENTER;
    var cues as Array<Number> = [] as Array<Number>;
    var out as Array<Dictionary> = [] as Array<Dictionary>;    // [{ "k" => O_..., "code" => "123456" }]
    // run / ride / other
    var sp as String = "run";
    var type as String = "";                                    // the Strava type of a "more" sport
    var tname as String = "";                                   // its label (cfg.more[i][1])
    var pages as Array<Array<String>> = [] as Array<Array<String>>;  // js: recPages without the route page
    var rec as Rec or Null = null;
    var seg as Dictionary or Null = null;
    var route as Dictionary or Null = null;                     // { "name", "len", "u", "v" (points 0..1 in the box), "ta", "td" (turns), "tt"? }
    var rsum as Dictionary or Null = null;
    var routes as Array<Dictionary> or Null = null;             // GET /api/watch/routes: [{ id, name, dist, climb }], null = not asked yet
    var routeId as String or Null = null;
    var navOn as Boolean = false;                                // js: F.nav (the watch's own tracking of the route)
    var navAlong as Float = 0.0;
    var navOff as Number = 0;
    var navU as Float = 0.0;
    var navV as Float = 0.0;
    // watch only
    var holdAt as Number = 0;
    var holdCued as Boolean = false;
    // the pause screen, every mode (js: F.pz { from, sel0, at, conf, ms } and F.pauseT; pzOn = F.pz != null)
    var pauseT as Number = 0;                                   // strength: seconds paused in this session
    var free as Boolean = false;                                // 1.14.0 (js F.free, F.areas, F.fEnd): a free session runs; the areas ticked (bits); its end
    var areas as Number = 0;
    var fEnd as Number = 0;
    var pzOn as Boolean = false;
    var pzFrom as Number = S_HOME;
    var pzSel0 as Number = 0;
    var pzAt as Number = 0;
    var pzConf as Boolean = false;                              // the confirm step: Keep / Discard
    var pzMs as Number = 0;                                     // System.getTimer() when it opened / changed step (taps dropped for CONF_MS)
    var msNow as Number = 0;                                    // js F.ms: System.getTimer() of the input being handled (RideframeApp sets it)
    var gps as Number = 0;                                      // 0 none, 1 poor, 2 usable / good (set by Recorder)
    // 23.11.: the indoor trainer (js: F.link, F.tr, F.tsum, F.tbody, F.tTgt)
    var link as TLink;
    var tr as TRide or Null = null;
    var tsum as Dictionary or Null = null;                      // TRide.sum() + "name"
    var tbody as Dictionary or Null = null;                     // POST /api/watch/activity of the ride just saved (Recorder takes it)
    var tTgt as Number = TW_START;
    // 27.11.: the trainer's workouts (js: F.rides, F.ftp, F.wk, F.tw, F.wkDone)
    var rides as Array<Dictionary> = [] as Array<Dictionary>;
    var ftp as Number = 0;
    var wk as TWork or Null = null;
    var tw as Number = -1;                                      // the choice on S_TPICK: -1 none, 0 free ride, k = rideList()[k - 1]
    var tlev as Number = 0;                                     // 27.11.6: the chooser's step (0 Free ride / Route / Training, 1 categories, 2 workouts, 1.15.0: 3 = T_RT routes)
    var tcat as String = "";                                    // 27.11.6: the category of step 2 (a CAT_K letter)
    var pgrp as Number = -1;                                    // 1.14.3: the exercise list's step (-1 the first, a group, PG_RECENT)
    var wkDone as Number = 0;
    var wkSum as TWork or Null = null;                          // 27.11.4 (js F.wkSum): the workout's numbers for the summary (stays after wkEnd)
    var hrZ as Array<Number> or Null = null;                    // 27.11.4 (js F.hrZ): the profile's cycling heart rate zones (hrZones), null none
    var hrAt as Number = 0;                                     // 27.11.2: the second the last heart rate came (hrOn)
    var thr as Number = 0;                                      // S_THR: the second from which a heart rate was there (0 none)
    // 1.12. (js F.today, F.tnone, F.hrTo, F.pm, F.fuel; 1.12.1 F.spw, F.spwAt)
    var today as Dictionary or Null = null;                     // the plan's workout of today { "id", "n", "sp", "min", "s"?, "c"? }
    var dsp as String = "";                                     // 1.14.0 (js F.dsp): the sport whose choice S_TODAY shows
    var tnone as Boolean = false;                               // a trainer ride without a trainer (Skip)
    var tgo as Boolean = false;                                 // 1.14.1 (js F.tgo): S_TSCAN goes on by itself the first time the trainer is ready
    var hrTo as String = "trec";                                // what follows S_THR: "trec" (1.14.1: the trainer's ride) or "ready" (the outdoor ride)
    var pm as TLink;                                            // the outdoor ride's power meter (the app's own link)
    var fuel as Dictionary or Null = null;                      // the fuel banner { "k" => "drink" | "eat" | "both", "until" }
    var spw as Number = -1;                                     // the watch's own power (its Sensors menu), -1 none
    var spwAt as Number = -1000000000;
    var err as String = "";                                     // 1.13.4 (js F.err): the crash guard's last error, "" none
    var hist as Array = [] as Array;                            // 1.13.5 (js F.hist): the last activities, newest first (Storage "hist")
    var hi as Number = 0;                                       // 1.13.5: the entry on S_HDET
    var pcs as Number = 0;                                      // 1.13.5 (js F.pcs): PSCAN connected: the pill 0 NEXT, 1 CALIBRATE
    var pcal as Number = PC_OFF;                                // 1.13.5 (js F.pcal): the calibration's step: PC_OFF, PC_ASK (crank down), PC_CAL (under way / its result)
    // 1.15.0 (js F.rr, F.prof, F.rtLd, F.rtBad, F.rtOld): the route ride, the profile loaded last, the route being loaded, the one that could
    // not be ("" none), the list is the one of the last time (Storage "routes": asked for again)
    var rr as RouteRide or Null = null;
    var prof as RouteProf or Null = null;
    var rtLd as String = "";
    var rtBad as String = "";
    var rtOld as Boolean = false;
    var rtGen as Number = 0;       // watch only (Nav.keyOf): counts up when the routes are other ones than before
    var acct as String = "";                                    // 1.14.0 (js F.acct): the paired account's name (Storage "name"), "" none
    // 1.14.5 (js F.rcm, F.rcU, F.rcI, F.sfU, F.sfN, F.preL): Round cues (Storage "rcue"), the trainer's card (until, its step), the set
    // screen's marked lines (until, the exercise changed), the rest's last 3-2-1 second
    var rcm as Number = RC_TV;
    var rcU as Number = 0;
    var rcI as Number = -1;
    var sfU as Number = 0;
    var sfN as Boolean = false;
    var preL as Number = -1;

    // js: newFlow(setup, { paired, queue, cfg, last })
    function initialize(setupIn, isPaired as Boolean, q, cfgIn, lastIn, trainerIn, tgtIn, pmIn) {
        setup = { "ex" => [], "rest" => 90 } as Dictionary;
        link = new TLink(trainerIn, false);
        pm = new TLink(pmIn, true);
        var tg = numOf(tgtIn); if (tg >= TW_MIN && tg <= TW_MAX) { tTgt = tg; }
        cfg = cfgOk(cfgIn) ? cfgIn as Dictionary : Fields.defaultCfg();
        if (lastIn instanceof String && homeKeys().indexOf(lastIn) >= 0) { last = lastIn as String; }
        paired = isPaired;
        queue = q instanceof Array ? q as Array<Dictionary> : [] as Array<Dictionary>;
        setSetup(setupIn);
        scr = S_HOME; // 1.14.0: not paired the start list too (recording needs no phone); History & settings says Pair with phone
    }

    function exList() as Array { return arrOf(setup["ex"]); }
    function exCount() as Number { return exList().size(); }
    // js: curEx(F)
    function curEx() as Dictionary {
        var l = exList();
        if (cur >= 0 && cur < l.size() && l[cur] instanceof Dictionary) { return l[cur] as Dictionary; }
        return { "id" => "", "n" => "Exercise", "t" => "w" } as Dictionary;
    }
    function exT(e as Dictionary) as String { var t = e["t"]; return t instanceof String ? t as String : "w"; }
    function isBw(e as Dictionary) as Boolean { return "bw".equals(exT(e)); }
    function isTime(e as Dictionary) as Boolean { return "time".equals(exT(e)); }
    // the sets of exercise id in this session
    function setsOf(id as String) as Array<Dictionary> {
        var r = [] as Array<Dictionary>;
        for (var i = 0; i < sets.size(); i++) { if (id.equals(sets[i]["ex"])) { r.add(sets[i]); } }
        return r;
    }
    // js: planIts(F): the items of the workout in progress
    function planIts() as Array {
        var p = plan, ws = workouts();
        if (p == null) { return [] as Array; }
        if (p[0] < 0 || p[0] >= ws.size()) { return [] as Array; }
        return arrOf(ws[p[0]]["it"]);
    }
    // item j of the workout: [ex, sets, reps, kg, rest, name?] or null
    function itAt(j as Number) as Array or Null {
        var a = planIts();
        if (j < 0 || j >= a.size() || !(a[j] instanceof Array)) { return null; }
        var x = a[j] as Array;
        return x.size() >= 5 ? x : null;
    }
    // js: planItem(F): the planned item now, null without a workout or while a free exercise is done in between
    function planItem() as Array or Null {
        var p = plan;
        if (p == null) { return null; }
        if (p[2] == 0) { return null; }
        return itAt(p[1]);
    }
    // js: doneOf(F, j): sets logged on planned item j
    function doneOf(j as Number) as Number {
        var n = 0;
        for (var i = 0; i < sets.size(); i++) { var pi = sets[i]["pi"]; if (pi != null) { if (numOf(pi) == j) { n++; } } }
        return n;
    }
    // js: setNo(F)
    function setNo() as Number {
        var p = plan;
        if (p != null && planItem() != null) { return doneOf(p[1]) + 1; }
        return setsOf(strOf(curEx()["id"])).size() + 1;
    }
    // js: altOf(F, j) (1.14.4, the owner 19.12.: "10 s right, a pause, then the other arm ... that 3 times"): the item that alternates
    // with item j set by set, -1 none. An item with an 8th value 1 alternates with the next one; each keeps its own sets, reps and rest
    function altOf(j as Number) as Number {
        var a = itAt(j), b = itAt(j + 1), c = itAt(j - 1);
        if (a != null && b != null) { if (a.size() > 7) { if (numOf(a[7]) == 1) { return j + 1; } } }
        if (c != null) { if (c.size() > 7) { if (numOf(c[7]) == 1) { return j - 1; } } }
        return -1;
    }
    // js: altNext(F) (1.14.4): after a set on the item now: its partner when that one has sets left (and is not skipped), else -1
    function altNext() as Number {
        var p = plan;
        if (p == null) { return -1; }
        var j = altOf(p[1]);
        if (j < 0 || planSkip.indexOf(j) >= 0) { return -1; }
        var x = itAt(j);
        if (x == null) { return -1; }
        return doneOf(j) < numOf(x[1]) ? j : -1;
    }
    // js: nextOpen(F): the next item with sets left (after the one now, wrapping, skipped ones not), -1 = all done
    function nextOpen() as Number {
        var p = plan;
        if (p == null) { return -1; }
        var n = planIts().size();
        for (var k = 1; k <= n; k++) {
            var j = (p[1] + k) % n, x = itAt(j);
            if (x != null) { if (planSkip.indexOf(j) < 0 && doneOf(j) < numOf(x[1])) { return j; } }
        }
        return -1;
    }
    function unskip(j as Number) as Void {
        var r = [] as Array<Number>;
        for (var i = 0; i < planSkip.size(); i++) { if (planSkip[i] != j) { r.add(planSkip[i]); } }
        planSkip = r;
    }
    // js: recentIdx(F) (1.14.3): Recent: setup indices, this session's exercises newest first, then setup "recent", at most RECENT_MAX
    function recentIdx() as Array<Number> {
        var out = [] as Array<Number>, l = exList(), ids = [] as Array;
        for (var k = sets.size() - 1; k >= 0; k--) { ids.add(sets[k]["ex"]); }
        ids.addAll(arrOf(setup["recent"]));
        for (var m = 0; m < ids.size() && out.size() < RECENT_MAX; m++) { var i = exIndex(l, ids[m]); if (i >= 0 && out.indexOf(i) < 0) { out.add(i); } }
        return out;
    }
    // js: planOf(F, i) (1.14.3): the planned item of setup index i (its first), -1 none
    function planOf(i as Number) as Number {
        var a = planIts(), l = exList();
        if (i < 0 || i >= l.size() || !(l[i] instanceof Dictionary)) { return -1; }
        var id = strOf((l[i] as Dictionary)["id"]);
        for (var j = 0; j < a.size(); j++) { var x = arrOf(a[j]); if (x.size() > 0) { if (id.equals(strOf(x[0]))) { return j; } } }
        return -1;
    }
    // js: exGroups(F) (1.14.3): the group of every setup index, made once per list model (lInval drops it)
    function exGroups() as Array<Number> {
        var g = pkG;
        if (g == null) {
            var l = exList(), r = [] as Array<Number>;
            for (var i = 0; i < l.size(); i++) { r.add(exGroup(l[i])); }
            pkG = r; return r;
        }
        return g as Array<Number>;
    }
    // js: rowsOf(F, g) (1.14.3): the rows [setup index, planned item or -1] of step g. -1 the first step: a workout's items (in its order),
    // Recent's row when it holds an exercise not in them, then a row [-1 - k, -1] for every group with exercises; a group: its exercises
    // in the free order; PG_RECENT: Recent's exercises
    function rowsOf(g as Number) as Array<Array<Number>> {
        var r = [] as Array<Array<Number>>, gs = exGroups();
        if (g == PG_RECENT) {
            var ri = recentIdx();
            for (var a0 = 0; a0 < ri.size(); a0++) { r.add([ri[a0], planOf(ri[a0])] as Array<Number>); }
            return r;
        }
        if (g >= 0) {
            for (var b0 = 0; b0 < list.size(); b0++) { var li = list[b0]; if (li < gs.size() && gs[li] == g) { r.add([li, planOf(li)] as Array<Number>); } }
            return r;
        }
        var a = planIts(), l = exList(), inPlan = [] as Array<Number>;
        for (var j = 0; j < a.size(); j++) {
            var x = arrOf(a[j]);
            if (x.size() > 0) { var i = exIndex(l, x[0]); if (i >= 0) { r.add([i, j] as Array<Number>); inPlan.add(i); } }
        }
        var rc = recentIdx(), anyR = false;
        for (var c0 = 0; c0 < rc.size(); c0++) { if (inPlan.indexOf(rc[c0]) < 0) { anyR = true; } }
        if (anyR) { r.add([-1 - PG_RECENT, -1] as Array<Number>); }
        for (var k = 0; k < GROUPS.size(); k++) {
            var hit = false;
            for (var m = 0; m < list.size() && !hit; m++) { var li2 = list[m]; if (li2 < gs.size() && gs[li2] == k) { hit = true; } }
            if (hit) { r.add([-1 - k, -1] as Array<Number>); }
        }
        return r;
    }
    // js: pickRows(F): the rows of the step on screen (1.14.3: rowsOf(pgrp)), kept with the list model
    function pickRows() as Array<Array<Number>> {
        var r = pRows;
        if (r == null || pRowsG != pgrp) { var n = rowsOf(pgrp); pRows = n; pRowsG = pgrp; return n; }
        return r as Array<Array<Number>>;
    }
    // js: pickLab(F, r) (1.14.3): a row's label: the exercise's name, a group's name, Recent
    function pickLab(rw as Array<Number>) as String {
        var x = rw[0];
        if (x >= 0) { var l = exList(); if (x < l.size() && l[x] instanceof Dictionary) { return strOf((l[x] as Dictionary)["n"]); } return ""; }
        var g = -1 - x;
        if (g == PG_RECENT) { return RECENT_LAB; }
        return g < GROUPS.size() ? GROUPS[g] : "";
    }
    // js: pickUp(F) (1.14.3): BACK in a group (or Recent): the first step, on that group's row
    function pickUp() as Void {
        var g = pgrp, k = 0;
        pgrp = -1;
        var rows = pickRows();
        for (var i = 0; i < rows.size(); i++) { if (rows[i][0] == -1 - g) { k = i; break; } }
        sel = k;
    }
    // js: savedW(F): the workouts from the setup, else from the config, only those with exercises
    function savedW() as Array<Dictionary> {
        var src = setup["workouts"] instanceof Array ? setup["workouts"] : cfg["w"];
        var a = arrOf(src), r = [] as Array<Dictionary>;
        for (var i = 0; i < a.size(); i++) {
            var w = a[i];
            if (w instanceof Dictionary && arrOf((w as Dictionary)["it"]).size() > 0) { r.add(w as Dictionary); }
        }
        return r;
    }
    // js: workouts(F) (23.11.7): the saved ones first, then the standard ones (stdWorkouts); a saved one with a standard one's name hides it
    function workouts() as Array<Dictionary> {
        var r = savedW(), nm = [] as Array<String>, st = stdWorkouts();
        for (var i = 0; i < r.size(); i++) { nm.add(strOf(r[i]["n"]).toLower()); }
        for (var j = 0; j < st.size(); j++) { if (nm.indexOf(strOf(st[j]["n"]).toLower()) < 0) { r.add(st[j]); } }
        return r;
    }
    // js: HOME and homeItems(F)
    function homeKeys() as Array<String> { return ["run", "ride", "trainer", "kraft", "more"] as Array<String>; }
    // 1.14.0 (the owner 08.12., js homeItems): ONE kind of row: the sports (the one used last on top, then HOME's order; the sport of
    // today's first entry on top for the day), More, and History & settings last (set apart, Nav.drawRow)
    function homeItems() as Array<String> {
        var r = [] as Array<String>, k = ["run", "ride", "trainer", "kraft"] as Array<String>;
        if (k.indexOf(last) >= 0) { r.add(last); }
        for (var i = 0; i < k.size(); i++) { if (!k[i].equals(last)) { r.add(k[i]); } }
        var d = todayList();
        var sp0 = d.size() > 0 ? strOf(d[0]["sp"]) : "", o = [] as Array<String>;
        if (r.indexOf(sp0) > 0) { o.add(sp0); } // today's sport first, for the day
        for (var j = 0; j < r.size(); j++) { if (o.indexOf(r[j]) < 0) { o.add(r[j]); } }
        o.add("more"); o.add(SET_ROW);
        return o;
    }
    // js homeSub(F, k): a sport with a workout planned today says which (a name, cut at its end); the settings row says Pair with phone unpaired
    function homeSub(k as String) as String or Null {
        if (SET_ROW.equals(k)) { return paired ? null : M_PAIR; }
        var e = todayOf(k);
        if (e == null) { return null; }
        return "Today · " + strOf(e["n"]);
    }
    // js todayOf(F, k): today's planned workout for sport k, null none
    function todayOf(k as String) as Dictionary or Null {
        var l = todayList();
        for (var i = 0; i < l.size(); i++) { if (k.equals(strOf(l[i]["sp"]))) { return l[i]; } }
        return null;
    }
    // js dayLab(F, e), daySub(e): the row that starts entry e on its sport's choice, and its sub line (a name)
    function dayLab(e as Dictionary) as String { return "Today's workout"; }
    function daySub(e as Dictionary) as String { return numOf(e["min"]).toString() + " min · " + strOf(e["n"]); }
    /* ---- 1.12.: the training of today (js setToday, todayList, todaySteps). today = { "id", "n", "sp" ("trainer" | "ride" | "run" |
     *      "kraft"), "min", "s"? (a ride workout's steps), "c"? } or null (the account's plan); without "s" a trainer workout is the trainer
     *      list's (rideList) by id, a strength one the workouts'. 1.14.1 (the owner 09.12.): the server's suggestions are no longer kept or
     *      shown anywhere on the watch; it may still send them (sg), setToday ignores them ---- */
    function dayOk(x) as Boolean {
        if (!(x instanceof Dictionary)) { return false; }
        var d = x as Dictionary, sp0 = d["sp"];
        if (strOf(d["id"]).length() == 0 || strOf(d["n"]).length() == 0 || !(sp0 instanceof String)) { return false; }
        return (["trainer", "ride", "run", "kraft"] as Array<String>).indexOf(sp0 as String) >= 0 && fltOf(d["min"]) > 0.0;
    }
    function dayOf(d as Dictionary) as Dictionary {
        var n = strOf(d["n"]), o = { "id" => strOf(d["id"]), "n" => n.length() > 40 ? n.substring(0, 40) as String : n, "sp" => strOf(d["sp"]), "min" => rnd(fltOf(d["min"])) } as Dictionary;
        if (d["s"] instanceof Array) { o["s"] = d["s"]; }
        if (d["c"] instanceof String) { o["c"] = d["c"]; }
        return o;
    }
    // js: setToday(F, today, sug): GET /api/watch/today (kept in Storage "today" for the day), next to setRides; sg (the suggestions) ignored
    function setToday(t, sg) as Void {
        lInval();
        today = dayOk(t) ? dayOf(t as Dictionary) : null;
    }
    // js: todayList(F): the planned workout or nothing (1.14.1: no suggestions)
    function todayList() as Array<Dictionary> {
        var r = [] as Array<Dictionary>, t = today;
        if (t != null) { r.add(t); }
        return r;
    }
    // js: todaySteps(F, e): the steps of a ride / trainer entry: its own, else the trainer list's workout with its id; null = none
    function todaySteps(e) as Array or Null {
        if (!(e instanceof Dictionary)) { return null; }
        var d = e as Dictionary, sp0 = strOf(d["sp"]);
        if (!sp0.equals("trainer") && !sp0.equals("ride")) { return null; }
        var st = d["s"];
        if (st instanceof Array) { if ((st as Array).size() > 0) { return st as Array; } }
        var k = rideIdx(strOf(d["id"]));
        return k < 0 ? null : arrOf(rideList()[k]["s"]);
    }
    // the index of workout id in rideList(), -1 none (js rides(F).findIndex)
    function rideIdx(id as String) as Number {
        var l = rideList();
        for (var k = 0; k < l.size(); k++) { if (id.equals(strOf(l[k]["id"]))) { return k; } }
        return -1;
    }
    // js: homeTop(sel, n): the first row shown (0 while all entries fit; a longer list keeps the selection on the last row)
    function homeTop(n as Number) as Number {
        if (sel < HOME_FIT) { return 0; }
        var t = sel - HOME_FIT + 1, m = n - HOME_FIT;
        return t < m ? t : m;
    }
    function homeLabel(k as String) as String {
        if (k.equals("run")) { return "Run"; }
        if (k.equals("ride")) { return "Ride"; }
        if (k.equals("kraft")) { return "Strength"; }
        if (k.equals("trainer")) { return "Indoor trainer"; }
        if (k.equals("more")) { return "More"; }
        return k.equals(SET_ROW) ? SET_LAB : "";
    }
    function moreList() as Array { return arrOf(cfg["more"]); }
    // js: restLeft(F, now)
    function restLeft(now as Number) as Number { var l = restEnd - now; return l > 0 ? l : 0; }
    function volume() as Float {
        var v = 0.0;
        for (var i = 0; i < sets.size(); i++) { v += fltOf(sets[i]["kg"]) * numOf(sets[i]["reps"]); }
        return v;
    }
    function distinctEx() as Number {
        var seen = [] as Array<String>;
        for (var i = 0; i < sets.size(); i++) { var x = strOf(sets[i]["ex"]); if (seen.indexOf(x) < 0) { seen.add(x); } }
        return seen.size();
    }

    // js: prefillOf(F, e): [kg, reps] for the next set of e. 1.14.2 (the owner 18.12.: every exercise always starts with the weight and
    // reps last used for it): the last set of this session, else the last set of its last session (lastUsed), whatever workout row it is
    // in; only an exercise never done takes a workout row's numbers (kg 0 = none: the start value) or the start value
    function prefillOf(e as Dictionary) as Array {
        var id = strOf(e["id"]), t = exT(e), mine = setsOf(id), n = mine.size(), k = 0.0, r = 0, it = planItem();
        // 1.14.4: a timed exercise on its workout row aims at the row's seconds (the hold clock's target; the time logged runs on to the
        // second START, so the last one would push the next target up round by round)
        if (it != null && "time".equals(t)) { if (id.equals(it[0]) && numOf(it[2]) > 0) { return [0.0, numOf(it[2])]; } }
        if (n > 0) { return [fltOf(mine[n - 1]["kg"]), numOf(mine[n - 1]["reps"])]; }
        var lu = lastUsed(e);
        if (lu != null) { return lu; }
        k = "w".equals(t) ? 20.0 : 0.0; r = "time".equals(t) ? 60 : ("bw".equals(t) ? 10 : 8);
        var si = EXS_ID.indexOf(id);
        if (si >= 0) { k = EXS_KG[si]; r = EXS_R[si]; } // 1.14.3: js EX_START
        if (it != null) { if (id.equals(it[0])) { var pk = fltOf(it[3]); if (pk > 0.0 || !"w".equals(t)) { k = pk; } r = numOf(it[2]); } }
        return [k, r];
    }
    function prefill() as Void { var v = prefillOf(curEx()); kg = fltOf(v[0]); reps = numOf(v[1]); }
    // js: lastUsed(e) (1.14.2): [kg, reps] of the last set of e's last session: "ls" (keepLast, the server's setup), a setup without it
    // the last of "s" (its first 6 sets); null = never done
    function lastUsed(e as Dictionary) as Array or Null {
        var l = arrOf(e["ls"]);
        if (l.size() < 2) { var s = arrOf(e["s"]); if (s.size() > 0) { l = arrOf(s[s.size() - 1]); } }
        if (l.size() < 2) { return null; }
        return [fltOf(l[0]), numOf(l[1])];
    }
    // js: stepOf(F, c, d, big): column c (0 kg, 1 reps / seconds) one step on, inside the limits; kg and reps unchanged (the wheel's neighbours)
    function kgStep(d as Number, big as Boolean) as Float {
        var v = kg + d * (big ? KG_HOLD : KG_STEP);
        v = rnd(v * 100.0) / 100.0;
        return v < 0.0 ? 0.0 : (v > KG_MAX ? KG_MAX : v);
    }
    function repStep(d as Number, big as Boolean) as Number {
        if (isTime(curEx())) {
            var r = reps + d * (big ? SEC_HOLD : SEC_STEP);
            return r < 0 ? 0 : (r > SEC_MAX ? SEC_MAX : r);
        }
        var r2 = reps + d * (big ? REPS_HOLD : 1);
        return r2 < 0 ? 0 : (r2 > REPS_MAX ? REPS_MAX : r2);
    }
    // js: stepValue(F, d, big)
    function stepValue(d as Number, big as Boolean) as Void {
        if (focus == 0) { kg = kgStep(d, big); } else { reps = repStep(d, big); }
    }
    /* ---- 1.14.2 (the owner 18.12.: weight and reps "by scrolling, really nice", the buttons as before): a tap on the weight or the reps
     *      opens the firmware's own wheel for it (Wheel.mc, WatchUi.Picker: the firmware scrolls it by touch and by UP / DOWN); its accept
     *      comes back as E_SETVAL [column, value], its BACK changes nothing. Flow only gives the values and takes the one chosen. ---- */
    // js wheelOn(F): the column whose wheel a tap on the set screen opens (the focus the tap set), -1 none (another screen, a flash, a
    // timed exercise's hold clock running); a timed exercise has only its seconds
    function wheelOn() as Number {
        if (scr != S_SET || flash != null) { return -1; }
        if (isTime(curEx())) { return holdAt > 0 ? -1 : 1; }
        return focus;
    }
    // js wheelVals(F, c): the wheel's values, smallest first. 0: the weight, 0 .. KG_MAX in KG_STEP (the buttons' step); 1: the reps
    // 1 .. REPS_MAX, a timed exercise's seconds SEC_STEP .. SEC_MAX in SEC_STEP. A value now off that grid (a prefill of 21 kg, a hold of
    // 37 s) is put in its place, so the wheel opens on it
    function wheelVals(c as Number) as Array {
        var r = [] as Array;
        if (c == 0) {
            var k = rnd(kg * 100.0), st = rnd(KG_STEP * 100.0), n = rnd(KG_MAX * 100.0) / st;
            var xk = k > 0 && k < n * st && k % st != 0;
            for (var i = 0; i <= n; i++) {
                if (xk && k < i * st) { r.add(k / 100.0); xk = false; }
                r.add((i * st) / 100.0);
            }
            return r;
        }
        if (isTime(curEx())) {
            var m = SEC_MAX / SEC_STEP, xs = reps > 0 && reps < SEC_MAX && reps % SEC_STEP != 0;
            for (var j = 1; j <= m; j++) {
                if (xs && reps < j * SEC_STEP) { r.add(reps); xs = false; }
                r.add(j * SEC_STEP);
            }
            return r;
        }
        for (var q = 1; q <= REPS_MAX; q++) { r.add(q); }
        return r;
    }
    // js wheelAt(l, v): the index of the value in l nearest to v (the first of two as near), 0 for an empty list
    function wheelAt(l as Array, v) as Number {
        var b = 0, bd = -1.0, f = fltOf(v);
        for (var i = 0; i < l.size(); i++) {
            var d = fltOf(l[i]) - f;
            if (d < 0.0) { d = -d; }
            if (bd < 0.0 || d < bd) { b = i; bd = d; }
        }
        return b;
    }
    // js wheelTitle(F, c): the wheel's title: "<exercise> · kg" (bodyweight: "+kg") when it is short enough, else the unit; "Reps",
    // a timed exercise "Seconds"
    function wheelTitle(c as Number) as String {
        var e = curEx();
        if (c != 0) { return isTime(e) ? "Seconds" : "Reps"; }
        var u = "bw".equals(exT(e)) ? "+kg" : "kg", nm = strOf(e["n"]);
        return nm.length() > 0 && nm.length() + u.length() + 3 <= WHEEL_TITLE ? nm + " · " + u : u;
    }
    // js setVal(F, a): E_SETVAL [c, v]: the wheel's value, inside the buttons' limits (kgStep / repStep); the focus stays; a timed
    // exercise's running hold clock keeps its seconds
    function setVal(arg) as Void {
        if (!(arg instanceof Array)) { return; }
        var a = arg as Array;
        if (a.size() < 2 || a[1] == null) { return; }
        if (numOf(a[0]) == 0) {
            var v = rnd(fltOf(a[1]) * 100.0) / 100.0;
            kg = v < 0.0 ? 0.0 : (v > KG_MAX ? KG_MAX : v);
            return;
        }
        var tm = isTime(curEx());
        if (tm && holdAt > 0) { return; }
        var r = rnd(fltOf(a[1])), hi = tm ? SEC_MAX : REPS_MAX;
        reps = r < 0 ? 0 : (r > hi ? hi : r);
    }
    /* ---- 1.14.0 (the owner on the fenix 8 with 1.13.6: touch "abgehackt"): the lists are the firmware's own (Nav.mc, WatchUi.CustomMenu),
     *      so nothing here follows a finger, coasts, snaps, flashes a tapped row or turns a wheel any more; 1.13.6's step mode and its
     *      frame-time rule are gone with it (js/watchflow.js frameDone). frameDone only keeps the smoothed frame time (the timer's floor). ---- */
    function frameDone(ms as Number) as Void {
        if (ms < 0) { return; }
        frameMs = frameMs == 0 ? ms : (frameMs * 3 + ms + 2) / 4;
    }
    // js LISTS: the list screens (on the watch the firmware draws them when Nav.native says so; FlowView draws them otherwise)
    function isListScr(s as Number) as Boolean {
        return s == S_PICK || s == S_MENU || s == S_HOME || s == S_MORE || s == S_SMODE || s == S_RPICK || s == S_END || s == S_SAVEQ || s == S_PAUSE || s == S_TPICK || s == S_HIST || s == S_TODAY || s == S_AREAS || s == S_SUPP;
    }
    // js dragRow(s): FlowView's fallback list (a finger is the firmware's on a native one); kept for Draw's row pitch
    function dragRow() as Float {
        if (scr == S_HOME) { return HOME_DY; }
        if (scr == S_MENU || scr == S_END || scr == S_SAVEQ || scr == S_PAUSE || scr == S_SUPP) { return DRAG_MENU; }
        return DRAG_ROW;
    }
    function menuFor() as Array<String> {
        if (start != 0) {
            var m = [M_EX] as Array<String>;
            if (planItem() != null) { m.add(M_SKIP); }
            if (sets.size() > 0) { m.add(M_UNDO); }
            m.add(M_FIN);
            m.add(M_PAUSE);
            return m;
        }
        // 1.14.0 (the owner 08.12.): History & settings: History, Sync now, Connected (the account), Pair again (not paired: Pair with
        // phone), the crash guard's error last; the version under the list (Draw.footOf)
        var r = [M_HIST, M_CUES] as Array<String>; // 1.14.5: Round cues
        if (paired) { r.add(M_SYNC); r.add(M_CONN); r.add(M_REPAIR); }
        else { r.add(M_PAIR); }
        if (err.length() > 0) { r.add(ERR_ROW + err); }
        return r;
    }
    // js: setErr(F, e) (1.13.4): the crash guard's last error ("<entry>: <message>"), at most ERR_MAX characters
    function setErr(e) as Void {
        var t = e instanceof String ? e as String : "";
        err = t.length() > ERR_MAX ? t.substring(0, ERR_MAX) as String : t;
    }
    // js: setAcct(F, n) (1.14.0): the account's name (POST /api/watch/pair, GET /api/watch/me), at most ACCT_MAX characters
    function setAcct(n) as Void {
        lInval();
        var t = n instanceof String ? n as String : "";
        acct = t.length() > ACCT_MAX ? t.substring(0, ACCT_MAX) as String : t;
    }
    function openMenu() as Void { back = scr; bsel = scr == S_HOME ? homeItems().indexOf(SET_ROW) : sel; menu = menuFor(); sel = 0; scr = S_MENU; }
    // js menuBack(F) (1.13.6): BACK on the menu: the screen it came from, its row as it was
    function menuBack() as Void { scr = back; sel = bsel; }
    // to exercise i: weight first (bodyweight and timed: reps / seconds), prefilled
    function choose(i as Number) as Void {
        var n = exCount();
        cur = i < 0 ? 0 : (i > n - 1 ? imax(0, n - 1) : i);
        focus = "w".equals(exT(curEx())) ? 0 : 1;
        holdAt = 0;
        prefill();
        scr = S_SET;
    }
    // js: toPick(F, keep): the exercise list (BACK from a set or the rest, Change exercise); a workout stays on; keep = on the exercise now.
    // 1.14.3: keep: the step that has the exercise now, on it: the first step (a workout's item), else Recent (done in this session or
    // lately), else its group; one START picks it again
    function toPick(keep as Boolean) as Void {
        lInval(); restEnd = 0; holdAt = 0; pgrp = -1; sel = 0; scr = S_PICK;
        if (!keep) { return; }
        var p = plan, pi = -1, k = -1;
        if (p != null) { if (p[2] != 0) { pi = p[1]; } }
        var rows = pickRows();
        for (var i = 0; i < rows.size() && k < 0; i++) { if (rows[i][0] == cur && rows[i][1] == pi) { k = i; } }
        if (k < 0) {
            pgrp = recentIdx().indexOf(cur) >= 0 ? PG_RECENT : exGroup(curEx());
            rows = pickRows();
            for (var j = 0; j < rows.size() && k < 0; j++) { if (rows[j][0] == cur) { k = j; } }
        }
        if (k < 0) { pgrp = -1; }
        sel = k < 0 ? 0 : k;
    }
    // js: ensureEx(F, id, n): the setup index of exercise id (added with its name when the setup does not know it)
    function ensureEx(id as String, nm, t) as Number {
        var l = exList(), i = exIndex(l, id);
        if (i < 0) {
            var tt = "bw".equals(t) || "time".equals(t) ? t as String : "w";
            l.add({ "id" => id, "n" => nm instanceof String ? nm as String : id, "t" => tt });
            i = l.size() - 1;
            list.add(i);
        }
        return i;
    }
    // js: goPlan(F): to the planned item now
    function goPlan() as Void {
        var p = plan;
        if (p == null) { return; }
        var x = itAt(p[1]);
        if (x == null) { return; }
        p[2] = 1;
        choose(ensureEx(strOf(x[0]), x.size() > 5 ? x[5] : null, x.size() > 6 ? x[6] : null));
    }
    function startPlan(w as Number, now as Number) as Void {
        plan = [w, 0, 1] as Array<Number>; planSkip = [] as Array<Number>;
        if (start == 0) { start = now; }
        var a = planIts();
        for (var j = 0; j < a.size(); j++) { var x = arrOf(a[j]); if (x.size() > 0) { ensureEx(strOf(x[0]), x.size() > 5 ? x[5] : null, x.size() > 6 ? x[6] : null); } }
        goPlan();
    }

    // js: completeSet(F, now): stored, record check, rest; a workout goes on to the next item with sets left (none left = finished)
    function completeSet(now as Number) as Void {
        if (reps <= 0) { cues.add(C_ERROR); return; }
        var e = curEx(), id = strOf(e["id"]), w = "w".equals(exT(e));
        var v = w ? e1rm(kg, reps) : reps.toFloat();
        var before = 0.0, mine = setsOf(id);
        for (var i = 0; i < mine.size(); i++) {
            var x = w ? e1rm(fltOf(mine[i]["kg"]), numOf(mine[i]["reps"])) : numOf(mine[i]["reps"]).toFloat();
            if (x > before) { before = x; }
        }
        var t = now - start - pauseT, it = planItem(), p = plan;
        var set = { "ex" => id, "kg" => kg, "reps" => reps, "t" => t > 0 ? t : 0 } as Dictionary;
        if (it != null && p != null) { set["pi"] = p[1]; }
        var best = fltOf(e["b"]);
        if (best > 0.0 && v > best + 0.01 && v > before + 0.01) {
            set["pr"] = true;
            flash = { "k" => "pr", "until" => now + PR_SECS, "kg" => kg, "reps" => reps, "t" => exT(e) } as Dictionary;
            cues.add(C_PR);
        } else {
            cues.add(C_SET);
        }
        sets.add(set);
        var sr = numOf(setup["rest"]);
        restLen = sr > 0 ? sr : 90;
        if (it != null && p != null) {
            if (numOf(it[4]) > 0) { restLen = numOf(it[4]); }
            var an = altNext(); // 1.14.4: the other arm next
            if (an >= 0) { p[1] = an; }
            else if (doneOf(p[1]) >= numOf(it[1])) { var j = nextOpen(); if (j < 0) { finish(now); return; } p[1] = j; } // the last planned set ends the workout
        }
        restEnd = now + restLen;
        scr = S_REST; preL = -1;
    }
    // js endRest(F, cue, now): the next set; 1.14.5: the round's cue (work, or the item's last set), the set screen marks what changed for
    // CARD_S s (sfU; sfN: another exercise than the set before, e.g. the other arm)
    function endRest(vib as Boolean, now as Number) as Void {
        restEnd = 0;
        if (planItem() != null) { goPlan(); } else { choose(cur); }
        var it = planItem(), k = RK_WORK, n = sets.size();
        if (it != null) { var m = numOf(it[1]); if (m > 1 && setNo() == m) { k = RK_LAST; } }
        if (vib) { var c = roundCue(-1, 0, k, rcm); if (c >= 0) { cues.add(c); } }
        sfU = now + CARD_S; sfN = n > 0 && !strOf(curEx()["id"]).equals(sets[n - 1]["ex"]);
    }
    // 1.14.5 (js wkRk): step k of workout W as a round: RK_DONE after the last, a hard step RK_WORK (the last rep of a repeat of 2 or more:
    // RK_LAST), else RK_REST
    function wkRk(W as TWork, k as Number) as Number {
        if (k >= W.dur.size()) { return RK_DONE; }
        if (!W.hard[k]) { return RK_REST; }
        var p = W.posOf(k);
        return p[0] >= 0 && p[1] > 1 && p[0] == p[1] - 1 ? RK_LAST : RK_WORK;
    }
    function wkWatts(W as TWork, k as Number) as String {
        return W.w2[k] >= 0 ? W.plat(k, 0).toString() + "-" + W.plat(k, W.dur[k]).toString() + " W" : W.plat(k, 0).toString() + " W";
    }
    // 1.14.5 (js roundCard): the card at the start of step k: [title ("long|short"), its time, its watts, the line under them, kind]
    function roundCard(W as TWork, k as Number) as Array {
        var n = W.dur.size(), rk = wkRk(W, k), p = W.posOf(k), inRep = p[0] >= 0 || p[2] >= 0, lb = W.lab[k].toUpper();
        var t = "";
        if (rk == RK_LAST) { t = "LAST ROUND"; }
        else if (rk == RK_WORK) { t = p[0] >= 0 ? "ROUND " + (p[0] + 1).toString() + " OF " + p[1].toString() + "|ROUND " + (p[0] + 1).toString() + "/" + p[1].toString() : (lb.length() > 0 ? lb + "|WORK" : "WORK"); }
        else if (W.kd[k] == WK_WARM) { t = "WARM-UP"; }
        else if (W.kd[k] == WK_COOL) { t = "COOL-DOWN"; }
        else { t = inRep || lb.length() == 0 ? "RECOVER" : lb + "|EASY"; }
        var u = "last step";
        if (k + 1 < n) {
            var j = k + 1, q = W.posOf(j), kj = wkRk(W, j), d = Draw.clock(W.dur[j]), nx = d + ", " + wkWatts(W, j);
            if (W.hard[k]) { u = "then " + nx + "|" + nx + "|then " + d; }
            else if (kj == RK_LAST) { u = "next: last round|last round"; }
            else if (kj == RK_WORK && q[0] >= 0) { u = "next: round " + (q[0] + 1).toString() + " of " + q[1].toString() + "|next: " + (q[0] + 1).toString() + "/" + q[1].toString(); }
            else { u = "next: " + nx + "|" + nx + "|next: " + d; }
        }
        return [t, Draw.clock(W.dur[k]), wkWatts(W, k), u, rk] as Array;
    }
    // 1.14.5 (js wkRound): a round of the trainer's workout started (step i0 -> W.i): its cue (cue: by the clock) and its card
    function wkRound(i0 as Number, now as Number, cue as Boolean) as Void {
        var W = wk;
        if (W == null) { return; }
        if (cue) { var c = roundCue(i0, W.i, wkRk(W, W.i), rcm); if (c >= 0) { cues.add(c); } }
        rcU = now + CARD_S; rcI = W.i;
    }
    // 1.14.5 (js cardOn, markOn): the trainer's card on screen; the set screen's lines marked
    function cardOn(now as Number) as Boolean { var W = wk; return rcU > 0 && now < rcU && scr == S_TREC && W != null && rcI == W.i; }
    function markOn(now as Number) as Boolean { return sfU > 0 && now < sfU && scr == S_SET; }
    // 1.14.5: Round cues from Storage "rcue" (anything else: Tone + vibration)
    function setRcm(v) as Void { var m = numOf(v); rcm = v instanceof Number && (m == RC_VIB || m == RC_OFF) ? m : RC_TV; }
    // js: undo(F): back on that set with its values, to fix and tick again (a workout: back on its item)
    function undo() as Void {
        var n = sets.size();
        if (n == 0) { return; }
        var s = sets[n - 1];
        sets = sets.slice(0, n - 1) as Array<Dictionary>;
        var i = exIndex(exList(), s["ex"]);
        if (i >= 0) { cur = i; }
        var p = plan;
        if (p != null) { var pi = s["pi"]; if (pi != null) { p[1] = numOf(pi); p[2] = 1; unskip(p[1]); } else { p[2] = 0; } }
        focus = "w".equals(exT(curEx())) ? 0 : 1;
        kg = fltOf(s["kg"]); reps = numOf(s["reps"]); restEnd = 0; holdAt = 0; scr = S_SET;
    }
    // js: tplOf(F): the session as a workout, one item per block (a planned item, else an exercise) in the order first done:
    // [ex, sets, reps, kg, rest] with the last set's reps and kg, inside the phone editor's limits (js/watchfields.js LIM), at most 20
    function tplOf() as Array<Array> {
        var keys = [] as Array<String>, b = [] as Array<Array>, r0 = numOf(setup["rest"]);
        if (r0 <= 0) { r0 = 90; }
        for (var i = 0; i < sets.size(); i++) {
            var s = sets[i], pi = s["pi"], k = pi != null ? "p" + numOf(pi).toString() : "e" + strOf(s["ex"]), at = keys.indexOf(k);
            if (at < 0) {
                var rest = r0;
                if (pi != null) { var x = itAt(numOf(pi)); if (x != null) { if (numOf(x[4]) > 0) { rest = numOf(x[4]); } } }
                keys.add(k); b.add([strOf(s["ex"]), 0, 0, 0.0, rest]); at = b.size() - 1;
            }
            var o = b[at];
            o[1] = numOf(o[1]) + 1; o[2] = numOf(s["reps"]); o[3] = fltOf(s["kg"]);
        }
        var r = [] as Array<Array>;
        for (var i = 0; i < b.size() && i < 20; i++) {
            var ob = b[i], kq = rnd(fltOf(ob[3]) * 4.0).toFloat() / 4.0;
            r.add([ob[0], imin(10, imax(1, numOf(ob[1]))), imin(100, imax(1, numOf(ob[2]))), kq < 0.0 ? 0.0 : (kq > 500.0 ? 500.0 : kq), imin(600, imax(0, rnd(numOf(ob[4]) / 5.0) * 5))]);
        }
        return r;
    }
    // js: saveOffer(F): null (a saved workout done as planned), else { "it", "n" (name for a new one), "rows", "wid" / "wn" (the workout done) }
    function saveOffer() as Dictionary or Null {
        var p = plan, ws = workouts(), w = null;
        if (p != null) { if (p[0] >= 0 && p[0] < ws.size()) { w = ws[p[0]]; } }
        if (w != null && planSkip.size() == 0) {
            var same = true, n = planIts().size();
            for (var i = 0; i < sets.size() && same; i++) { if (sets[i]["pi"] == null) { same = false; } }
            for (var j = 0; j < n && same; j++) { var x = itAt(j); if (x == null || doneOf(j) != numOf(x[1])) { same = false; } }
            if (same) { return null; }
        }
        // 23.11.7: a changed standard workout is saved as a new one under its name; only saved workouts count against the 30
        var std = false;
        if (w != null) { if (w["std"] == true) { std = true; } }
        var it = tplOf(), l = exList(), nm = "", room = savedW().size() < 30;
        for (var i = 0; i < it.size() && i < 2; i++) {
            var k = exIndex(l, it[i][0]), en = k >= 0 ? strOf((l[k] as Dictionary)["n"]) : strOf(it[i][0]);
            nm = i == 0 ? en : nm + " + " + en;
        }
        if (it.size() > 2) { nm = nm + " +" + (it.size() - 2).toString(); }
        if (nm.length() > 40) { nm = nm.substring(0, 40) as String; }
        if (std) { nm = strOf(w["n"]); w = null; }
        var rows = [] as Array<String>;
        if (w != null) { rows.add("Update " + strOf(w["n"])); if (room) { rows.add("Save as new"); } rows.add("No"); }
        else if (room) { rows.add("Save as workout"); rows.add("No"); }
        else { return null; }
        var q = { "it" => it, "n" => nm, "rows" => rows } as Dictionary;
        if (w != null) { q["wid"] = strOf(w["id"]); q["wn"] = strOf(w["n"]); }
        return q;
    }
    // js: sumEx(F): the summary's exercises in the order first done: [{ "n", "t", "s" => [[kg, reps, pr 1 / 0]] }]
    function sumEx() as Array<Dictionary> {
        var r = [] as Array<Dictionary>, ids = [] as Array<String>, l = exList();
        for (var i = 0; i < sets.size(); i++) {
            var s = sets[i], id = strOf(s["ex"]), k = ids.indexOf(id);
            if (k < 0) {
                var j = exIndex(l, id), e = j >= 0 ? l[j] as Dictionary : { "n" => id, "t" => "w" } as Dictionary;
                ids.add(id); r.add({ "n" => strOf(e["n"]), "t" => exT(e), "s" => [] as Array } as Dictionary); k = r.size() - 1;
            }
            (r[k]["s"] as Array).add([fltOf(s["kg"]), numOf(s["reps"]), s["pr"] == true ? 1 : 0]);
        }
        return r;
    }
    function newId(now as Number) as String { return Math.rand().format("%08x") + now.format("%x"); }
    // js: finish(F, now): the session goes into the queue (sent and retried by the app), the summary shows, then the question to save it
    function finish(now as Number) as Void {
        if (free) { fEnd = now; areas = 0; sel = 0; scr = S_AREAS; return; } // 1.14.0: a free session asks once what it was
        if (sets.size() == 0) { reset(); return; }
        var id = newId(now);
        var dur = now - start - pauseT; if (dur < 1) { dur = 1; }
        var l = [] as Array<Dictionary>, prs = 0;
        for (var i = 0; i < sets.size(); i++) {
            var s = sets[i];
            l.add({ "ex" => s["ex"], "kg" => s["kg"], "reps" => s["reps"], "t" => s["t"] } as Dictionary);
            if (s["pr"] == true) { prs++; }
        }
        var sess = { "id" => id, "start" => start, "duration" => dur, "sets" => l } as Dictionary, h = null;
        var pn = plan, wl = workouts(); // 1.14.5 (js finish): a workout's name, so the server can title the session (at most SESS_NAME)
        if (pn != null) { if (pn[0] >= 0 && pn[0] < wl.size()) { var wn = strOf(wl[pn[0]]["n"]); if (wn.length() > 0) { sess["name"] = wn.length() > SESS_NAME ? wn.substring(0, SESS_NAME) as String : wn; } } }
        if (hrN > 0) { h = { "avg" => rnd(hrSum.toFloat() / hrN), "max" => hrMax } as Dictionary; sess["hr"] = h; }
        queue.add(sess);
        keepLast(setup, sess); list = order(setup); // 24.11.: the next session shows these sets as last time's, phone or not
        sum = { "id" => id, "dur" => dur, "sets" => sets.size(), "vol" => volume(), "exs" => distinctEx(), "prs" => prs, "st" => paired ? ST_SENDING : ST_QUEUED,
                "hr" => h, "ex" => sumEx(), "at" => start } as Dictionary;
        saveq = saveOffer();
        sets = [] as Array<Dictionary>; start = 0; pauseT = 0; restEnd = 0; plan = null; planSkip = [] as Array<Number>; holdAt = 0; hrN = 0; hrSum = 0; hrMax = 0;
        sel = 0; scr = S_SUM; cues.add(C_DONE); out.add({ "k" => O_KEEP } as Dictionary); out.add({ "k" => O_SEND } as Dictionary);
        out.add({ "k" => O_HIST, "w" => HW_SUM } as Dictionary); // 1.13.5: then the history
    }
    // 1.14.0 (js freeEnd): Done (a = the areas ticked) / Skip / BACK (a = 0): queued (POST /api/watch/strength free: true), the summary
    function freeEnd(a as Number, now as Number) as Void {
        var id = newId(now), dur = fEnd - start - pauseT, ks = [] as Array<String>, ls = [] as Array<String>;
        if (dur < 1) { dur = 1; }
        for (var i = 0; i < AREAS.size(); i++) { if ((a & (1 << i)) != 0) { ks.add(AREA_KEYS[i]); ls.add(AREAS[i]); } }
        var sess = { "id" => id, "start" => start, "duration" => dur, "sets" => [] as Array, "free" => true, "areas" => ks } as Dictionary, h = null;
        if (hrN > 0) { h = { "avg" => rnd(hrSum.toFloat() / hrN), "max" => hrMax } as Dictionary; sess["hr"] = h; }
        queue.add(sess);
        sum = { "id" => id, "dur" => dur, "sets" => 0, "vol" => 0, "exs" => 0, "prs" => 0, "st" => paired ? ST_SENDING : ST_QUEUED, "hr" => h, "ex" => [] as Array,
                "at" => start, "free" => true, "areas" => ls } as Dictionary;
        saveq = null; free = false; areas = 0; fEnd = 0;
        sets = [] as Array<Dictionary>; start = 0; pauseT = 0; restEnd = 0; plan = null; planSkip = [] as Array<Number>; holdAt = 0; hrN = 0; hrSum = 0; hrMax = 0;
        sel = 0; scr = S_SUM; cues.add(C_DONE); out.add({ "k" => O_SEND } as Dictionary); out.add({ "k" => O_HIST, "w" => HW_SUM } as Dictionary);
    }
    // 1.14.0 (js freeGo): Free session: the timed recording starts at once (its clock from now)
    function freeGo(now as Number) as Void {
        free = true; start = now; pauseT = 0; sets = [] as Array<Dictionary>; plan = null; planSkip = [] as Array<Number>; hrN = 0; hrSum = 0; hrMax = 0; sel = 0; scr = S_KREC;
        cues.add(C_START); out.add({ "k" => O_KREC } as Dictionary);
    }
    function reset() as Void {
        free = false; areas = 0; fEnd = 0;
        sets = [] as Array<Dictionary>; start = 0; pauseT = 0; pzConf = false; pzOn = false; restEnd = 0; plan = null; planSkip = [] as Array<Number>;
        flash = null; sum = null; saveq = null; endConf = false; holdAt = 0; pgrp = -1; sel = 0; scr = S_HOME; // 24.11.: the start menu, Strength on top
    }
    // js: strength(F, now) (24.11., no strength ready screen): Strength on the start menu opens the choice (Exercises + saved workouts) or,
    // without saved workouts, the exercise list; the session clock starts here. No setup yet: asked for, the list says it is loading.
    function strength(now as Number) as Void {
        start = now; sets = [] as Array<Dictionary>; sum = null; plan = null; last = "kraft"; sel = 0;
        if (exCount() == 0) { out.add({ "k" => O_SETUP } as Dictionary); }
        if (workouts().size() > 0) { sel = SMODE_SEL; scr = S_SMODE; } else { toPick(false); } // 1.14.0: on Exercises; Free session one up
    }
    // js: saveTpl(F, asNew): on the watch at once (the strength list), for the account through the queue (POST /api/watch/workout)
    function saveTpl(asNew as Boolean, now as Number) as Void {
        var q = saveq;
        if (q == null) { return; }
        var upd = !asNew && q["wid"] != null;
        var w = { "id" => upd ? strOf(q["wid"]) : "w" + newId(now), "n" => upd ? strOf(q["wn"]) : strOf(q["n"]), "it" => q["it"] } as Dictionary;
        var ls = [setup["workouts"], cfg["w"]] as Array;
        for (var i = 0; i < ls.size(); i++) {
            var a = ls[i];
            if (!(a instanceof Array)) { continue; }
            var la = a as Array, k = -1;
            for (var j = 0; j < la.size(); j++) { var x = la[j]; if (x instanceof Dictionary) { if (strOf((x as Dictionary)["id"]).equals(w["id"])) { k = j; } } }
            if (k >= 0) { la[k] = w; } else { la.add(w); }
        }
        queue.add({ "id" => "t" + newId(now), "tpl" => w } as Dictionary);
        out.add({ "k" => O_TPL } as Dictionary); out.add({ "k" => O_SEND } as Dictionary); cues.add(C_DONE);
    }
    // js: pickBack(F): BACK on the exercise list: with sets the end question, else back to the choice (nothing to lose)
    function pickBack() as Void {
        if (sets.size() > 0) { endConf = false; sel = 0; scr = S_END; return; }
        var w = workouts().size();
        reset();
        if (w > 0) { sel = 1; scr = S_SMODE; } // 1.14.0: on Exercises
    }
    // js: sent(F, id, res)
    function sent(id as String, res as Number) as Void {
        if (res != R_RETRY) {
            var q = [] as Array<Dictionary>;
            for (var i = 0; i < queue.size(); i++) { if (!id.equals(queue[i]["id"])) { q.add(queue[i]); } }
            queue = q;
        }
        var s = sum;
        if (s != null) { if (id.equals(s["id"])) { s["st"] = res == R_OK ? ST_SAVED : (res == R_DROP ? ST_FAILED : ST_QUEUED); } }
        if (res == R_OK) { histUp(id); } // 1.13.5: the history's entry is uploaded
    }
    // js: paired(F, ok, setup)
    function pairedResult(ok as Boolean, setupIn) as Void {
        lInval();
        if (!ok) { pairSt = P_FAIL; return; }
        paired = true; pairD = [0, 0, 0, 0, 0, 0] as Array<Number>; pairI = 0; pairSt = P_ENTER;
        if (setupIn != null) { setSetup(setupIn); }
        sel = 0; scr = S_HOME; cues.add(C_DONE); out.add({ "k" => O_SETUP } as Dictionary); out.add({ "k" => O_SEND } as Dictionary);
    }
    // js: setSetup(F, setup): keeps the current exercise when it is still in the list
    function setSetup(s) as Void {
        lInval();
        if (!(s instanceof Dictionary) || !((s as Dictionary)["ex"] instanceof Array)) { return; }
        var id = strOf(curEx()["id"]);
        // sessions still in the queue (not on the server yet) go over it, so last time stays the newest (js setSetup)
        for (var k = 0; k < queue.size(); k++) { if (queue[k]["tpl"] == null) { keepLast(s as Dictionary, queue[k]); } }
        setup = s as Dictionary;
        list = order(setup);
        var i = exIndex(exList(), id);
        cur = i < 0 ? 0 : i;
    }
    // js: setConfig(F, cfg). The pages are worked out again when no recording runs (a running one keeps its pages).
    function setConfig(c) as Void {
        lInval();
        if (!cfgOk(c)) { return; }
        cfg = c as Dictionary;
        if (rec == null) { pages = dataPages(); }
    }
    // js: nickOf(F, n) (1.15.1): the account's name for the trainer with the Bluetooth name n (config "tn"), else n itself
    function nickOf(n as String) as String {
        var t = cfg["tn"];
        if (t instanceof Dictionary) { var k = (t as Dictionary)[n]; if (k instanceof String && (k as String).length() > 0) { return k as String; } }
        return n;
    }

    /* ---- run, ride and the other sports: data pages, route page, laps, pause, segment popup ---- */
    // js: sportCfg(F)[k] as a flag; "other" has no route, segments, laps or auto pause, and vibrates
    function flag(k as String) as Boolean {
        var c = cfg[sp];
        if (c instanceof Dictionary && (c as Dictionary).hasKey(k)) { var v = (c as Dictionary)[k]; return v == true || numOf(v) != 0; }
        return "other".equals(sp) && "vib".equals(k);
    }
    // js: recPages(F) without the route page: the data pages of the sport, only known field ids (none left: no page); 1.13.0 a map
    // screen (a page whose first id is "map") as ["map"] (drawn as the route page with a route, else the track)
    function dataPages() as Array<Array<String>> {
        var c = cfg[sp], r = [] as Array<Array<String>>;
        var p = c instanceof Dictionary ? arrOf((c as Dictionary)["p"]) : [] as Array;
        for (var i = 0; i < p.size(); i++) {
            var pg = arrOf(p[i]), f = [] as Array<String>;
            if (pg.size() > 0 && "map".equals(pg[0])) { r.add(["map"] as Array<String>); continue; }
            for (var j = 0; j < pg.size(); j++) { var id = pg[j]; if (id instanceof String && !"map".equals(id) && Fields.known(sp, id as String)) { f.add(id as String); } }
            if (f.size() > 0) { r.add(f); }
        }
        if (r.size() == 0) { r.add(["time"] as Array<String>); } // never no page (js would divide by 0)
        return r;
    }
    // 1.13.0: the config has a map screen (js recPages(F).includes('map'))
    function hasMapPage() as Boolean {
        for (var i = 0; i < pages.size(); i++) { if (pages[i].size() == 1 && "map".equals(pages[i][0])) { return true; } }
        return false;
    }
    // js recPages: the route page last only for an older config (no map screen) with "map" on and a route loaded
    function hasRoutePage() as Boolean { return route != null && flag("map") && !hasMapPage(); }
    function pageCount() as Number { return pages.size() + (hasRoutePage() ? 1 : 0); }
    // js: elevPt(R) (1.12.): the elevation profile's point every elDm metres, the gradient over the last GRADE_M metres
    function elevPt(R as Rec) as Void {
        var al = R.alt;
        if (al == null) { return; }
        var a = al as Float;
        if (R.d >= R.elD) {
            R.el.add(rnd(a)); R.elD = R.d + R.elDm;
            if (R.el.size() > EL_MAX) { var h = [] as Array<Number>; for (var i = 0; i < R.el.size(); i += 2) { h.add(R.el[i]); } R.el = h; R.elDm = R.elDm * 2.0; }
        }
        var q = R.gq;
        if (q.size() == 0 || R.d - q[q.size() - 1][0] >= GRADE_DM) { q.add([R.d, a] as Array<Float>); }
        while (q.size() > 2 && R.d - q[1][0] >= GRADE_M) { q = q.slice(1, q.size()) as Array<Array<Float>>; }
        R.gq = q;
        var dd = R.d - q[0][0];
        R.gr = dd >= GRADE_MIN ? (a - q[0][1]) / dd * 100.0 : null;
    }
    // js: trackPt(R, x, y) (1.13.0): the map screen's track, a point every trDm metres; more than TRK_MAX: every other one goes (the
    // last one stays) and the step doubles
    function trackPt(R as Rec, x, y) as Void {
        if (x == null || y == null) { return; }
        if (R.d < R.trD && R.trX.size() > 0) { return; }
        R.trX.add(rnd(fltOf(x))); R.trY.add(rnd(fltOf(y))); R.trD = R.d + R.trDm;
        var n = R.trX.size();
        if (n > TRK_MAX) {
            var hx = [] as Array<Number>, hy = [] as Array<Number>;
            for (var i = 0; i < n; i += 2) { hx.add(R.trX[i]); hy.add(R.trY[i]); }
            if ((n - 1) % 2 != 0) { hx.add(R.trX[n - 1]); hy.add(R.trY[n - 1]); }
            R.trX = hx; R.trY = hy; R.trDm = R.trDm * 2.0;
        }
    }
    // js: fuelChk(F, now) (1.12.): the ride time is on: a drink / eat reminder due = the banner (fuel, FUEL_S s, a tap or BACK closes it), C_FUEL
    function fuelChk(now as Number) as Void {
        var R = rec;
        if (R == null) { return; }
        var k = "";
        if (R.drI > 0 && R.t >= R.drk) { k = "drink"; while (R.drk <= R.t) { R.drk = R.drk + R.drI; } }
        if (R.eaI > 0 && R.t >= R.eak) { k = k.length() > 0 ? "both" : "eat"; while (R.eak <= R.t) { R.eak = R.eak + R.eaI; } }
        if (k.length() > 0) { fuel = { "k" => k, "until" => now + FUEL_S } as Dictionary; cue(C_FUEL); }
    }
    // js: lapPage(F): the index of the lap page (the page with "lapNo"), -1 none
    function lapPage() as Number {
        for (var i = 0; i < pages.size(); i++) { if (pages[i].indexOf("lapNo") >= 0) { return i; } }
        return -1;
    }
    // js: lapView(R, now) (1.12.): R as the lap page shows it: for LAP_SECS after a lap the lap just finished (its number, time, power,
    // heart rate), else R (a copy with what the lap page reads)
    function lapView(R as Rec, now as Number) as Rec {
        var v = R.lv;
        if (v == null) { return R; }
        if (now >= numOf(v["until"])) { return R; }
        var V = new Rec(R.start);
        V.t = R.lapT0; V.d = R.lapD0; V.pwSum = R.lapP0; V.hrS = R.lapH0; V.hrN = R.lapN0;
        V.lapT0 = numOf(v["t0"]); V.lapD0 = fltOf(v["d0"]); V.lapP0 = fltOf(v["p0"]); V.lapH0 = numOf(v["h0"]); V.lapN0 = numOf(v["n0"]); V.lhMax = numOf(v["hrMax"]);
        V.lapN = R.lapN - 1; V.done = true;
        V.st = R.st; V.v = R.v; V.hr = R.hr; V.hrMax = R.hrMax; V.cad = R.cad; V.pw = R.pw; V.kcal = R.kcal; V.gain = R.gain; V.auto = R.auto; V.mv = R.mv; V.pg = R.pg;
        V.alt = R.alt; V.gr = R.gr; V.el = R.el; V.batt = R.batt; V.pmBatt = R.pmBatt; V.drI = R.drI; V.drk = R.drk; V.eaI = R.eaI; V.eak = R.eak;
        V.trX = R.trX; V.trY = R.trY; V.lens = R.lens; V.strk = R.strk; V.restS = R.restS; // 1.13.0 (js { ...R })
        return V;
    }
    function cue(k as Number) as Void { if (rec == null || flag("vib")) { cues.add(k); } }
    function ready(s as String, t as String, nm as String) as Void {
        sp = s; type = t; tname = nm; pages = dataPages(); scr = S_READY;
        if (!"other".equals(sp) && (routes == null || rtOld)) { out.add({ "k" => O_ROUTES } as Dictionary); }
    }
    /* ---- 1.12.: the outdoor ride's power meter step (S_PSCAN, js spwOn ... onPScan), like the trainer's: the meter used last connects by
     *      itself (Connected, its watts, NEXT); else the meters found as rows and a last row Skip; nothing found yet: Searching and a SKIP
     *      pill (START). Then the heart rate step (hrTo "ready"), then S_READY. The meter stays connected for the ride (its power and battery
     *      go into the samples) and is let go when the ride is saved or discarded. 1.12.1 (the owner: prefer the meter paired in the
     *      watch's own Sensors menu): E_SPW once a second; while the watch has a power the step shows it (Connected, its watts, NEXT), the
     *      watch records it natively (VERIFY) and the own link stays off (let go when the watch's power comes); only without it the own
     *      scan list (power from the own link goes into the FIT file through the app's own fields, Recorder.mc). ---- */
    function spwOn(now as Number) as Boolean { return spw >= 0 && now - spwAt <= SPW_S; }
    function sysPw(now as Number, w) as Void {
        if (wkNum(w)) { var x = fltOf(w); if (x >= 0.0) { spw = rnd(x); spwAt = now; if (scr == S_PSCAN && pm.st != TL_OFF) { pm.stop(); } return; } }
        spw = -1; pScanIf(now);
    }
    // on S_PSCAN without the watch's power and without the own link: the own scan
    function pScanIf(now as Number) as Void { if (scr == S_PSCAN && !spwOn(now) && pm.st == TL_OFF) { pm.scan(now); } }
    function pOpen(now as Number) as Void { sel = 0; pcs = 0; pcal = PC_OFF; sp = "ride"; type = ""; tname = ""; scr = S_PSCAN; pScanIf(now); }
    function pSkip(now as Number) as Void { pm.stop(); tHr(now, "ready"); }
    function onPScan(ev as Number, now as Number, arg) as Void {
        if (spwOn(now)) { pcal = PC_OFF; if (ev == E_START || ev == E_TAP) { tHr(now, "ready"); } else if (ev == E_BACK) { sel = 0; scr = S_HOME; } return; } // 1.12.1: the watch's meter, NEXT
        var v = pm.shown(), n = pm.list.size();
        if (v == TL_SCAN || v == TL_OFF) {
            pcal = PC_OFF; pcs = 0;
            if (ev == E_BACK) { pm.stop(); sel = 0; scr = S_HOME; return; }
            if (n == 0) { if (ev == E_START || ev == E_TAP) { pSkip(now); } return; } // nothing found yet: the SKIP pill
            if (ev == E_SCROLL) { var x = sel + numOf(arg); sel = x < 0 ? 0 : (x > n ? n : x); return; }
            if (ev == E_UP) { sel = (sel + n) % (n + 1); }
            else if (ev == E_DOWN) { sel = (sel + 1) % (n + 1); }
            else if (ev == E_START || ev == E_TAP || ev == E_ITEM) {
                var i = ev == E_ITEM ? numOf(arg) : sel; i = i < 0 ? 0 : (i > n ? n : i);
                if (i >= n) { pSkip(now); } else { pm.choose(strOf(pm.list[i]["name"]), now); }
            }
            return;
        }
        if (pcal != PC_OFF && !pcalShown(now)) { pcal = PC_OFF; } // the link went meanwhile: its own screen
        if (pcal != PC_OFF) { onPCal(ev, now); return; } // 1.13.5: the calibration's steps
        var cal = v == TL_READY && pm.calOn();
        if ((ev == E_UP || ev == E_DOWN) && cal) { pcs = 1 - pcs; } // 1.13.5: UP / DOWN: the pill NEXT <-> CALIBRATE
        else if (ev == E_START || ev == E_TAP) {
            if (v == TL_READY && cal && pcs == 1) { pcal = PC_ASK; }
            else if (v == TL_READY) { tHr(now, "ready"); } else if (v == TL_CONN || v == TL_LOST) { pSkip(now); } // NEXT; connecting: SKIP
        }
        else if (ev == E_BACK) { pm.stop(); pm.byHand = true; pm.scan(now); sel = 0; pcs = 0; } // cancel: the list, no automatic connect this time
    }
    // js: pcalShown(F, now) (1.13.5): a calibration step is on screen (the prompt only while connected)
    function pcalShown(now as Number) as Boolean {
        if (pcal == PC_OFF || spwOn(now)) { return false; }
        var v = pm.shown();
        return pcal == PC_ASK ? v == TL_READY : (v != TL_SCAN && v != TL_OFF);
    }
    // js: onPCal(F, ev, now): BACK the connected screen; START (a tap): the prompt sends it, OK / not supported ride on (NEXT), failed: RETRY
    function onPCal(ev as Number, now as Number) as Void {
        if (ev == E_BACK) { pcal = PC_OFF; pcs = 1; return; }
        if (ev != E_START && ev != E_TAP) { return; }
        if (pcal == PC_ASK) { pcal = pm.calStart(now) ? PC_CAL : PC_OFF; return; }
        var c = pm.cal;
        if (c == CAL_OK || c == CAL_NO) { pcal = PC_OFF; pcs = 0; tHr(now, "ready"); }
        else if (c == CAL_FAIL || c == CAL_LOST) { pcal = PC_ASK; }
    }
    // js: setRoutes(F, list, old): at most 20, each with an id and a name; 1.15.0: "h" = it has heights, "eb" = with an e-bike; old = the
    // list of the last time (Storage "routes"): shown, and asked for again
    function setRoutes(l, old as Boolean) as Void {
        var on = "", o = routes; // 1.15.0: the trainer's route list stays on its route
        if (scr == S_TPICK && tlev == T_RT && o != null) { if (sel < o.size()) { on = strOf(o[sel]["id"]); } }
        lInval(); rtOld = old;
        var was = o != null ? o.size() : -1;
        var a = arrOf(l), r = [] as Array<Dictionary>;
        for (var i = 0; i < a.size() && r.size() < 20; i++) {
            var x = a[i];
            if (x instanceof Dictionary && strOf((x as Dictionary)["id"]).length() > 0 && strOf((x as Dictionary)["name"]).length() > 0) { r.add(x as Dictionary); }
        }
        routes = r;
        var same = was == r.size();
        for (var i2 = 0; same && o != null && i2 < was; i2++) { same = strOf(o[i2]["id"]).equals(strOf(r[i2]["id"])); }
        if (!same) { rtGen++; }
        if (on.length() > 0) { var j = rtIdx(on); sel = j < 0 ? 0 : j; if (r.size() == 0) { tlev = 0; sel = tRow(1); } }
    }
    // the place of route id in the list, -1 none
    function rtIdx(id as String) as Number {
        var l = routes;
        if (l == null) { return -1; }
        for (var i = 0; i < l.size(); i++) { if (id.equals(strOf(l[i]["id"]))) { return i; } }
        return -1;
    }
    function routeIndex() as Number {
        var l = routes, id = routeId;
        if (l == null) { return -1; }
        if (id == null) { return -1; }
        for (var i = 0; i < l.size(); i++) { if (id.equals(strOf(l[i]["id"]))) { return i; } }
        return -1;
    }
    function openRoutes() as Void { sel = routeIndex() + 1; scr = S_RPICK; if (routes == null || rtOld) { out.add({ "k" => O_ROUTES } as Dictionary); } }
    // js: chooseRoute(F, i): row 0 = no route, else that route (loaded with O_ROUTE, the app answers with setRoute)
    function chooseRoute(i as Number) as Void {
        var l = routes, picked = false;
        if (i > 0 && l != null) {
            if (i - 1 < l.size()) {
                var id = strOf(l[i - 1]["id"]), cur = routeId, same = false;
                picked = true;
                if (cur != null) { same = cur.equals(id); }
                if (!same || route == null) { routeId = id; route = null; out.add({ "k" => O_ROUTE, "id" => id } as Dictionary); }
            }
        }
        if (!picked) { routeId = null; route = null; }
        sel = 0; scr = S_READY;
    }
    // js: lap(F, now)
    function lap(now as Number) as Void {
        var R = rec;
        if (R == null) { return; }
        var lt = R.t - R.lapT0, ld = R.d - R.lapD0;
        R.lapN = R.lapN + 1;
        R.lv = { "t0" => R.lapT0, "d0" => R.lapD0, "p0" => R.lapP0, "h0" => R.lapH0, "n0" => R.lapN0, "hrMax" => R.lhMax, "until" => now + LAP_SECS } as Dictionary; // 1.12.: the lap just finished, for the lap page
        R.lapT0 = R.t; R.lapD0 = R.d; R.lapP0 = R.pwSum; R.lapH0 = R.hrS; R.lapN0 = R.hrN; R.lhMax = 0;
        var lp = lapPage(); // 1.12.: a lap page: it opens for LAP_SECS (then the page before), instead of the orange lap flash
        if (lp >= 0) { R.lpg = { "back" => R.pg, "until" => now + LAP_SECS } as Dictionary; R.pg = lp; fuel = null; }
        else { flash = { "k" => "lap", "n" => R.lapN, "t" => lt, "d" => ld, "until" => now + LAP_SECS } as Dictionary; }
        cue(C_LAP);
    }
    // js: sample(F, now, a): one second of movement { "dt", "v" (m/s), "hr", "pw" (W), "cad", "up" (m climbed) }.
    // The watch adds "dd" (metres of the native session this second) and "kcal" (its calories); without them the JS estimates count.
    // 1.12.: "batt" (the watch's battery, %), "alt" (m); a ride with the own power meter ready takes its power and cadence; 1.13.0: "x" / "y"
    // (m east / north of the recording's first fix, Recorder.mc; none without a fix) for the map screen's track
    function sample(now as Number, a as Dictionary) as Void {
        var R = rec;
        if (R == null) { return; }
        if (R.st != RS_RUN) { return; }
        var dt = numOf(a["dt"]); if (dt <= 0) { dt = 1; }
        var v = fltOf(a["v"]); if (v < 0.0) { v = 0.0; }
        var pmOn = "ride".equals(sp) && pm.shown() == TL_READY; // 1.12.: the power meter's power and cadence over the sample's
        R.v = v; R.hr = numOf(a["hr"]); R.cad = pmOn && pm.hasCad(now) ? pm.liveCad(now) : numOf(a["cad"]);
        var pw = pmOn ? pm.livePw(now) : numOf(a["pw"]); R.pw = pw > 0 ? pw : 0;
        R.p3[R.p3I] = R.pw; R.p3I = (R.p3I + 1) % 3; if (R.p3N < 3) { R.p3N = R.p3N + 1; }
        if (R.hr > 0) { hr = R.hr; }
        var bt = a["batt"]; if (bt != null) { if (fltOf(bt) >= 0.0) { R.batt = rnd(fltOf(bt)); } } // 1.12.: the batteries, the altitude
        R.pmBatt = pmOn ? pm.batt : -1;
        var al = a["alt"]; if (al != null) { R.alt = fltOf(al); }
        autoPause(R, flag("pause") && !"other".equals(sp), v);
        if (R.auto) { return; } // auto pause: the clock stops while standing
        R.t = R.t + dt;
        var dd = a["dd"];
        R.d = R.d + (dd != null ? fltOf(dd) : v * dt);
        R.pwSum = R.pwSum + R.pw * dt;
        var up = fltOf(a["up"]); if (up > 0.0) { R.gain = R.gain + up; }
        if (R.hr > 0) { R.hrS = R.hrS + R.hr * dt; R.hrN = R.hrN + dt; if (R.hr > R.lhMax) { R.lhMax = R.hr; } if (R.hr > R.hx) { R.hx = R.hr; } }
        elevPt(R); trackPt(R, a["x"], a["y"]); fuelChk(now);
        var kc = numOf(a["kcal"]);
        if (kc > 0) { R.kcal = kc.toFloat(); }
        else if ("ride".equals(sp)) { R.kcal = R.kcal + R.pw * dt / 1000.0; }                // kJ ~ kcal
        else if ("run".equals(sp)) { R.kcal = R.kcal + v * dt / 1000.0 * 70.0; }            // ~70 kcal / km
        else { var h = R.hr > 0 ? (R.hr - 60) / 10.0 : 5.0; if (h < 3.0) { h = 3.0; } R.kcal = R.kcal + dt / 60.0 * h; }
        if ("ride".equals(sp)) {
            R.p30Sum = R.p30Sum + R.pw - R.p30[R.p30I]; R.p30[R.p30I] = R.pw; R.p30I = (R.p30I + 1) % 30;
            if (R.p30N < 30) { R.p30N = R.p30N + 1; }
            if (R.p30N == 30) { var m = R.p30Sum / 30.0; R.np4 = R.np4 + m * m * m * m; R.npN = R.npN + 1; }
        }
    }
    // js: autoPause(R, on, v) (1.13.4): below PAUSE_MS it pauses at once; paused, it resumes after RESUME_N samples in a row at RESUME_MS or more
    function autoPause(R as Rec, on as Boolean, v as Float) as Void {
        if (!on) { R.auto = false; R.mv = 0; return; }
        if (!R.auto) { if (v < PAUSE_MS) { R.auto = true; R.mv = 0; } return; }
        if (v >= RESUME_MS) { R.mv = R.mv + 1; if (R.mv >= RESUME_N) { R.auto = false; R.mv = 0; } } else { R.mv = 0; }
    }
    // js: segment(F, now, a): { "k" => "warn" | "live" | "end" | "none", "name", "len", "eta", "done", "delta", "need" (0 = out of reach),
    // "time", "pr" (warn: PR seconds; end: a new PR), "ref" ("PR" | "KOM" | "" = nothing to beat) } (Feed.mc SegFeed.step)
    function segment(now as Number, a) as Void {
        if (!(a instanceof Dictionary)) { return; }
        var d = a as Dictionary, k = strOf(d["k"]);
        if (k.equals("none")) { var g = seg; if (g != null) { if (!"end".equals(g["k"])) { seg = null; } } return; } // a result stays its 5 s
        if (rec == null || !flag("seg")) { return; }
        if (!k.equals("warn") && !k.equals("live") && !k.equals("end")) { return; }
        var was = seg, same = false, hide = false;
        if (was != null) { same = k.equals(was["k"]); hide = same && was["hide"] == true; }
        d["hide"] = hide;
        d["until"] = k.equals("end") ? now + SEG_SECS : 0;
        seg = d;
        if (!same) { cue(k.equals("end") && d["pr"] == true ? C_PR : C_SEG); }
    }
    // js: routeInfo(F): { "pos" (0..1), "left" (m), "turn" => { "dir", "in", "txt" } or null, "off" (m, 0 = on the route) } or null.
    // Where on the route: the watch's own tracking (routeNav) once it has a fix, else the distance recorded.
    function routeInfo() as Dictionary or Null {
        var r = route;
        if (r == null) { return null; }
        var len = fltOf(r["len"]);
        if (len <= 0.0) { return null; }
        var R = rec, d = 0.0;
        if (navOn) { d = navAlong; } else if (R != null) { d = R.d; }
        var pos = d / len, ta = arrOf(r["ta"]), td = arrOf(r["td"]), tt = arrOf(r["tt"]), turn = null, off = navOn ? navOff : 0;
        if (pos > 1.0) { pos = 1.0; }
        for (var i = 0; i < ta.size() && off == 0; i++) {
            var at = fltOf(ta[i]);
            if (at > d) {
                var dir = i < td.size() ? strOf(td[i]) : "L", txt = i < tt.size() ? strOf(tt[i]) : "";
                if (txt.length() == 0) { txt = dir.equals("U") ? "U-turn" : (dir.equals("R") ? "Turn right" : "Turn left"); }
                turn = { "dir" => dir.equals("R") ? "R" : "L", "in" => at - d, "txt" => txt } as Dictionary;
                break;
            }
        }
        var left = len - d;
        return { "pos" => pos, "left" => left > 0.0 ? left : 0.0, "turn" => turn, "off" => off } as Dictionary;
    }
    // js: routeNav(F, along, off): metres along, metres off (0 = on the route); the watch adds its position in the box (u, v)
    function routeNav(along as Float, off as Number, u as Float, v as Float) as Void {
        navOn = true; navAlong = along > 0.0 ? along : 0.0; navOff = off > 0 ? off : 0; navU = u; navV = v;
    }
    // js: setRoute(F, r): { "len" (m), "u", "v" => the points 0..1 in the box (flat), "ta", "td" => the turns (flat), "tt"? names }
    function setRoute(r) as Void {
        route = r instanceof Dictionary && fltOf((r as Dictionary)["len"]) > 0.0 && arrOf((r as Dictionary)["u"]).size() > 1
                && arrOf((r as Dictionary)["u"]).size() == arrOf((r as Dictionary)["v"]).size() ? r as Dictionary : null;
    }
    function begin(now as Number) as Void {
        var R = new Rec(now);
        rec = R; seg = null; navOn = false; flash = null; fuel = null; scr = S_REC; last = "other".equals(sp) ? "more" : sp;
        if ("ride".equals(sp)) { var dr = cfgMin("dr", FUEL_DR), ea = cfgMin("ea", FUEL_EA); R.drI = dr * 60; R.drk = dr * 60; R.eaI = ea * 60; R.eak = ea * 60; } // 1.12.: the fuel reminder (an older config: the defaults)
        cue(C_START);
    }
    // the sport's minutes k of the config ("dr", "ea"), d without it (js c.dr ?? FUEL_DEF.drink)
    function cfgMin(k as String, d as Number) as Number {
        var c = cfg[sp];
        if (c instanceof Dictionary) { if ((c as Dictionary).hasKey(k)) { return numOf((c as Dictionary)[k]); } }
        return d;
    }
    function saveRec(now as Number) as Void {
        var R = rec;
        if (R == null) { return; }
        rsum = { "sp" => sp, "type" => type, "name" => tname, "t" => R.t, "d" => R.d, "laps" => R.lapN + (R.d - R.lapD0 > 10.0 ? 1 : 0),
                 "kcal" => R.kcal, "avgPw" => R.t > 0 ? R.pwSum / R.t : 0.0, "gain" => R.gain, "start" => R.start,
                 "hr" => R.hrN > 0 ? rnd(R.hrS.toFloat() / R.hrN) : 0, "hx" => R.hx, "np" => R.npN > 0 ? rnd(Math.pow(R.np4 / R.npN, 0.25).toFloat()) : 0 } as Dictionary; // 1.13.5: for the history
        out.add({ "k" => O_SAVEACT } as Dictionary); out.add({ "k" => O_HIST, "w" => HW_REC } as Dictionary); // the native save first, then the history
        rec = null; seg = null; flash = null; fuel = null; pm.stop(); scr = S_RSUM; cues.add(C_DONE);
    }
    function discardRec() as Void { rec = null; seg = null; flash = null; fuel = null; pm.stop(); sel = 0; scr = S_HOME; }

    /* ---- 1.13.2 (js: pause ... pausedTime): one pause list in every mode. START (S_REC, S_TREC, strength's rest) or strength's menu Pause
     *      opens it: Resume (selected) / Save / Discard; Discard asks once on the same screen (Keep / Discard). BACK = Resume / Keep ---- */
    // js: pause(F, now). Strength: the clock and a running rest stop; the trainer goes down to TW_PAUSE
    function pause(now as Number) as Void {
        pzFrom = scr == S_MENU ? back : scr; pzSel0 = sel; pzAt = now; pzConf = false; pzOn = true; pzMs = msNow;
        var R = rec;
        if (R != null) { R.st = RS_PAUSE; cue(C_STOP); } else if (tr != null) { tPause(now); } else { cue(C_STOP); }
        flash = null; sel = 0; scr = S_PAUSE;
    }
    function resume(now as Number) as Void {
        pzOn = false; pzConf = false;
        var R = rec;
        if (R != null) { R.st = RS_RUN; scr = S_REC; cue(C_START); }
        else if (tr != null) { tResume(now); scr = S_TREC; }
        else {
            var d = now - pzAt; if (d < 0) { d = 0; }
            pauseT += d;
            if (restEnd != 0) { restEnd += d; }
            if (holdAt > 0) { holdAt += d; }
            scr = pzFrom; sel = pzSel0; cue(C_START);
        }
    }
    // js: savePaused(F, now): run / ride / more: the activity; the trainer: the ride; strength: the session, its time without the pauses
    function savePaused(now as Number) as Void {
        pzOn = false; pzConf = false;
        if (rec != null) { saveRec(now); }
        else if (tr != null) { tFinish(now); }
        else { var d = now - pzAt; if (d > 0) { pauseT += d; } finish(now); }
    }
    function discardPaused() as Void {
        pzOn = false; pzConf = false;
        if (rec != null) { discardRec(); } else if (tr != null) { tDiscard(); } else { reset(); }
    }
    // js: pzItem(F, i, now): the row i (START, a tap)
    function pzItem(i as Number, now as Number) as Void {
        if (pzConf) { if (i == 1) { discardPaused(); } else { pzConf = false; sel = 0; pzMs = msNow; } }
        else if (i == 0) { resume(now); }
        else if (i == 1) { savePaused(now); }
        else if (i == 3) { var Q = rr; if (Q != null) { sel = Q.ix(); scr = S_SUPP; } } // 1.15.0
        else { pzConf = true; sel = 0; pzMs = msNow; }
    }
    // js: pauseRows(F) (1.15.0): an e-bike's route ride has its support as the last row ("Support: Tour"; it opens the modes, S_SUPP)
    function pauseRows() as Array<String> {
        var Q = rr, r = [] as Array<String>;
        r.addAll(PAUSE_ROWS as Array<String>);
        if (Q != null) { if (Q.P.eb != null) { r.add(SUPPORT + Q.P.modeName(Q.md)); } }
        return r;
    }
    // js: suppRows(F): S_SUPP: the modes, Off first, Auto last; suppPick(F, i): row i chosen (BACK: i < 0) = the pause list again, on its row
    function suppRows() as Array<String> {
        var Q = rr, r = [] as Array<String>;
        if (Q == null) { return r; }
        var B = Q.P.eb;
        if (B != null) { for (var k = 0; k < B.md.size() + 2; k++) { r.add(Q.P.modeName(Q.P.modeAt(k))); } }
        return r;
    }
    function suppPick(i as Number) as Void { var Q = rr; if (i >= 0 && Q != null) { Q.mode(Q.P.modeAt(i)); } sel = 3; scr = S_PAUSE; pzMs = msNow; }
    // js: pzBack(F, now): BACK = Resume; on the confirm step = Keep
    function pzBack(now as Number) as Void {
        if (pzConf) { pzConf = false; sel = 0; pzMs = msNow; } else { resume(now); }
    }
    // js: pzGuard(F, ms): a tap on the pause screen within CONF_MS of it opening / changing step (ms = the tap's System.getTimer())
    function pzGuard(t as Number) as Boolean {
        return scr == S_PAUSE && pzOn && t >= pzMs && t - pzMs < CONF_MS;
    }
    // js: pausedTime(F): the moving time, the trainer's ride time, strength: the session time without pauses
    function pausedTime() as Number {
        var R = rec;
        if (R != null) { return R.t; }
        var T = tr;
        if (T != null) { return T.t; }
        if (!pzOn) { return 0; }
        var t = pzAt - start - pauseT;
        return t > 0 ? t : 0;
    }

    /* ---- 27.11.: the trainer's workouts (js/watchflow.js setRides, rides, tBegin, wkApply, wkEnd, wkSec, wkStep, tPick, tChoose) ---- */
    // js: setRides(F, l, ftp): GET /api/watch/rides { ftp, rides } (or Storage "rides"); an answer without a list keeps the ones there are
    function setRides(l, f) as Void {
        lInval();
        if (l instanceof Array) {
            var a = l as Array, r = [] as Array<Dictionary>;
            for (var k = 0; k < a.size() && r.size() < 30; k++) {
                var x = a[k];
                if (x instanceof Dictionary) { var d = x as Dictionary; if (d["id"] instanceof String && d["n"] instanceof String && d["s"] instanceof Array) { r.add(d); } }
            }
            rides = r;
        }
        var fv = numOf(f); if (fv > 0) { ftp = fv; }
    }
    // js: rides(F): the built-in 30 / 15 first when the server has not sent it (yet), then the server's
    function rideList() as Array<Dictionary> {
        var r = [] as Array<Dictionary>, seen = false;
        for (var k = 0; k < rides.size(); k++) { if (WK_FB_ID.equals(strOf(rides[k]["id"]))) { seen = true; } }
        if (!seen) { r.add(wkFallback(ftp)); }
        r.addAll(rides);
        return r;
    }
    function clampW(x as Number) as Number { return x < TW_MIN ? TW_MIN : (x > TW_MAX ? TW_MAX : x); }
    function wkApply(now as Number) as Void {
        var W = wk, R = tr;
        if (W == null || R == null) { return; }
        var x = clampW(W.target(R.t));
        if (x != R.tgt) { R.tgt = x; if (R.st == RS_RUN) { link.setTarget(x, now); } }
    }
    function wkEnd(now as Number) as Void {
        var W = wk, R = tr;
        if (W == null || R == null) { return; }
        var x = W.easy(); wk = null; wkDone = now + WK_DONE_S; R.tgt = x; R.pg = 0; R.newBlock(); R.lapN++; // the target page says "Workout done"
        if (R.st == RS_RUN) { link.setTarget(x, now); }
        rcU = 0; cues.add(roundCue(-1, W.dur.size(), RK_DONE, rcm)); // 1.14.5: C_FIN
    }
    // one second of the workout (after the ride counted it): the step; 1.14.5: a new step = its round's cue and card (wkRound; the lap
    // stays, Strava's intervals), the 3-2-1 before every timed step ends (preCue)
    function wkSec(now as Number) as Void {
        var W = wk, R = tr;
        if (W == null || R == null) { return; }
        var i0 = W.i; W.at(R.t);
        var n = W.dur.size();
        if (W.i >= n) { wkEnd(now); return; }
        if (W.i != i0) { R.newBlock(); R.lapN++; wkRound(i0, now, true); }
        var pc = preCue(W.dur[W.i], W.left(R.t), rcm);
        if (pc >= 0) { cues.add(pc); }
        wkApply(now);
    }
    // + / - in a workout: d W on the offset of the step now, sent at once (paused: on the resume)
    function wkStep(d as Number, now as Number) as Void { var W = wk; if (W == null) { return; } W.tune(d); wkApply(now); }
    // js: wkSkipNow(F, now) (1.13.1): the SKIP page's pill: the step now ends, the next one starts at once (its target to the trainer, a tap
    // felt); the page stays for the next skip; the last step: nothing (Trainer.mc TWork.skip: ended early, not done)
    function wkSkip(now as Number) as Void {
        var W = wk, R = tr;
        if (W == null || R == null) { return; }
        if (!W.skip(R.t, hr)) { return; }
        R.newBlock(); R.lapN++; cues.add(C_TAP); wkRound(-1, now, false); wkApply(now);
    }
    // 27.11.2 (js hrOn, tHr, onTHr): the heart rate step. A watch app cannot pair a strap (the watch's Sensors menu does), so the step only
    // waits for a heart rate; one is shown HR_SHOW_S seconds, then (1.14.1) the ride with the choice; START (a tap) at once; BACK = the trainer's state
    function hrOn(now as Number) as Boolean { return hr > 0 && now - hrAt <= HR_LIVE_S; }
    // to = what follows the step: "trec" (1.14.1: the trainer: the ride with the choice) or "ready" (1.12.: the outdoor ride after the power meter)
    function tHr(now as Number, to as String) as Void { sel = 0; hrTo = to; thr = hrOn(now) ? now : 0; scr = S_THR; }
    function hrNext(now as Number) as Void { if ("ready".equals(hrTo)) { ready("ride", "", ""); } else { tBegin(now); } }
    function onTHr(ev as Number, now as Number) as Void {
        if (ev == E_START || ev == E_TAP) { hrNext(now); }   // 1.14.1: the ride follows
        else if (ev == E_BACK) { // the step before: the power meter's / the trainer's state (skipped: its list again); 1.14.1: no going on by itself
            var pmS = "ready".equals(hrTo);
            sel = 0; tnone = false; tgo = false; scr = pmS ? S_PSCAN : S_TSCAN;
            if (pmS) { pScanIf(now); } else if (link.st == TL_OFF) { link.scan(now); }
        }
    }
    // 27.11.6 (js catOf, tCats, catName, tRows): a workout's category letter (Other without a known one), the categories with workouts
    // in CAT_K order, a letter's name, the workouts of tcat (indices into rideList)
    function catOf(w as Dictionary) as String {
        var c = strOf(w["c"]);
        for (var k = 0; k < CAT_K.size() - 1; k++) { if (CAT_K[k].equals(c)) { return c; } }
        return "o";
    }
    function tCats() as Array<String> {
        var l = rideList(), r = [] as Array<String>;
        for (var k = 0; k < CAT_K.size(); k++) {
            var found = false; // not "has": a reserved word (tools/watchtouch-test.mjs checks the locals)
            for (var j = 0; j < l.size(); j++) { if (catOf(l[j]).equals(CAT_K[k])) { found = true; } }
            if (found) { r.add(CAT_K[k]); }
        }
        return r;
    }
    function catName(c as String) as String {
        for (var k = 0; k < CAT_K.size(); k++) { if (CAT_K[k].equals(c)) { return CAT_N[k]; } }
        return CAT_N[CAT_N.size() - 1];
    }
    function tRows() as Array<Number> {
        var l = rideList(), r = [] as Array<Number>;
        for (var j = 0; j < l.size(); j++) { if (catOf(l[j]).equals(tcat)) { r.add(j); } }
        return r;
    }
    function idxOf(a as Array, v) as Number {
        for (var k = 0; k < a.size(); k++) { if (a[k].equals(v)) { return k; } }
        return -1;
    }
    // js tPick: S_TPICK with the choice made before focused (tw: a workout in its category's list, today's workout or Free ride on the
    // first step)
    function tPick(now as Number) as Void {
        var l = rideList(), e = todayOf("trainer"), isW = tw > 0 && tw <= l.size(), isDay = false;
        if (isW && e != null) { isDay = strOf(l[tw - 1]["id"]).equals(strOf((e as Dictionary)["id"])); }
        if (isW && !isDay) { tcat = catOf(l[tw - 1]); tlev = 2; var k = idxOf(tRows(), tw - 1); sel = k < 0 ? 0 : k; }
        else { tlev = 0; sel = !isW && tw == 0 && e != null ? 1 : 0; }
        var p = prof;
        if (tw == T_ROUTE && p != null) { var q = rtIdx(p.id); if (q >= 0) { tlev = T_RT; sel = q; } } // 1.15.0
        scr = S_TPICK;
    }
    // S_TPICK row i on its step: Free ride (chosen at once) or Training, a category, a workout (chosen)
    function tSel(i as Number, now as Number) as Void {
        if (tlev == 0) { // 1.14.0: today's workout first (js tSel)
            var e = todayOf("trainer"), j = e != null ? i - 1 : i;
            if (j < 0) { todayGo(e as Dictionary, now); } else if (j == 0) { tChoose(0, now); } else if (j == 1) { rOpen(); } else { tlev = 1; sel = 0; }
        }
        else if (tlev == T_RT) { rChoose(i); } // 1.15.0
        else if (tlev == 1) { var c = tCats(); tcat = i < c.size() ? c[i] : "o"; tlev = 2; sel = 0; }
        else { var r = tRows(); if (i < r.size()) { tChoose(r[i] + 1, now); } }
    }
    // BACK on S_TPICK: one step up (the category / Training selected), from the first step the start list (1.14.1)
    function tUp() as Void {
        if (tlev == 2) { tlev = 1; var k = idxOf(tCats(), tcat); sel = k < 0 ? 0 : k; }
        else if (tlev == T_RT) { rtLd = ""; rtBad = ""; tlev = 0; sel = tRow(1); } // 1.15.0: also while it loads
        else if (tlev == 1) { tlev = 0; sel = tRow(2); }
        else { link.stop(); tw = -1; tgo = false; homeTo("trainer"); }
    }
    // the choice: 0 = free ride, else that workout (1.14.1: kept in tw), then the trainer step
    function tChoose(i as Number, now as Number) as Void { tw = i; tFind(now); }

    /* ---- 23.11.: the indoor trainer (js/watchflow.js tOpen, tBegin, tTarget, tPause, tResume, tFinish, tDiscard, tSecs, onTScan, onTRec).
     *      1.14.1 (the owner 09.12.: "it makes no sense to find the trainer first and only then see the workouts"): choose first, connect
     *      second. S_HOME -> S_TPICK (no radio yet) -> S_TSCAN (the scan starts here) -> S_THR -> S_TREC with the choice (tw). tgo: S_TSCAN
     *      goes on by itself (to S_THR) the first time the trainer is ready (already connected, the one used last reconnecting by itself, or
     *      a row chosen from the list); BACK from S_THR comes back to the connected state without going on again (START does). BACK on
     *      S_TSCAN's list: S_TPICK with the choice focused; BACK on S_TPICK's first step: the start list. ---- */
    function tOpen(now as Number) as Void {
        tw = -1; tnone = false; tgo = false; rtLd = ""; rtBad = "";
        if (paired) { out.add({ "k" => O_ROUTES } as Dictionary); } // 1.15.0: the routes for its row Route
        tPick(now);
    }
    // js tFind: the choice made (tw): the trainer step; a trainer that is ready already goes on to the heart rate at once
    function tFind(now as Number) as Void { sel = 0; tnone = false; tgo = true; scr = S_TSCAN; if (link.st == TL_OFF) { link.scan(now); } tAuto(now); }
    // js tAuto: S_TSCAN with tgo: the trainer ready = the heart rate step (after a radio event, a tick, or at once)
    // VERIFY on the watch: from a BLE event (TrainerBle) this changes the screen under the shown S_TSCAN menu; Nav.sync must switch to S_THR
    function tAuto(now as Number) as Void { if (scr == S_TSCAN && tgo && link.shown() == TL_READY) { tgo = false; tHr(now, "trec"); } }
    // js: tSkipOn(F) (1.15.0): a route cannot be ridden without a trainer (nothing would move): no SKIP then
    function tSkipOn() as Boolean { return tw != T_ROUTE; }
    // 1.12.: Skip on the trainer's list: a ride without a trainer (no ERG, no power; time and heart rate), the heart rate step next
    function tSkip(now as Number) as Void { link.stop(); tnone = true; tgo = false; tHr(now, "trec"); }
    // the ride starts: free ERG at the last target, or the workout chosen on S_TPICK at its first target
    function tBegin(now as Number) as Void {
        if (tw == T_ROUTE && prof != null) { rBegin(now); return; } // 1.15.0
        var k = tw, l = rideList(), W = k > 0 && k <= l.size() ? newWk(l[k - 1]) : null;
        tw = -1; wk = W; wkSum = W; wkDone = 0;
        var w0 = tTgt;
        if (W != null) { w0 = clampW(W.target(0)); }
        var R = new TRide(now, w0); R.zb = hrZ; tr = R; tsum = null; tbody = null;
        link.setTarget(R.tgt, now); last = "trainer"; scr = S_TREC; cues.add(C_START);
        if (W != null) { rcU = now + CARD_S; rcI = 0; } // 1.14.5: the first step's card too
    }
    /* ---- 1.15.0: the route ride (js/watchflow.js tRow ... rStep). S_TPICK -> Route (tlev T_RT: the routes from the phone; those without
     *      heights cannot be ridden) -> its profile is loaded (O_PROFILE, the app answers with setProfile; the row says so) -> S_TSCAN -> S_THR
     *      -> S_TREC like any other choice (tw T_ROUTE). The watch rides the route from the trainer's power (rr). ---- */
    // js: tRow(F, k): the first step's row of k: 0 free ride, 1 Route, 2 Training (today's workout is above them)
    function tRow(k as Number) as Number { return (todayOf("trainer") != null ? 1 : 0) + k; }
    // js: rOpen(F): the first step's Route: the list (none yet: asked for again)
    function rOpen() as Void {
        var l = routes, n = l != null ? l.size() : 0;
        if (n > 0) { tlev = T_RT; sel = 0; return; }
        if (paired) { out.add({ "k" => O_ROUTES } as Dictionary); }
        cues.add(C_ERROR);
    }
    // js: rChoose(F, i): a route chosen: its profile, then the trainer (setProfile)
    function rChoose(i as Number) as Void {
        var l = routes;
        if (l == null) { return; }
        if (i < 0 || i >= l.size() || !flagOn(l[i]["h"])) { cues.add(C_ERROR); return; }
        var id = strOf(l[i]["id"]);
        if (rtLd.equals(id)) { return; }
        rtLd = id; rtBad = ""; out.add({ "k" => O_PROFILE, "id" => id } as Dictionary);
    }
    // a flag of the server's lists: 1 or true
    function flagOn(v) as Boolean { return v == true || numOf(v) != 0; }
    // js: setProfile(F, id, j, now): the app's answer (GET /api/watch/profile, or the copy in Storage); j null: it did not come. BACK
    // meanwhile: nothing happens
    function setProfile(id as String, j, now as Number) as Void {
        if (!rtLd.equals(id)) { return; }
        rtLd = ""; lInval();
        var p = new RouteProf(j);
        if (!p.ok || !p.id.equals(id)) { rtBad = id; cues.add(C_ERROR); return; }
        prof = p;
        if (scr == S_TPICK && tlev == T_RT) { tChoose(T_ROUTE, now); }
    }
    // js: rBegin(F, now): the route ride starts: no watts (R.tgt 0), the gradient at the start to the trainer
    function rBegin(now as Number) as Void {
        var p = prof;
        if (p == null) { return; }
        tw = -1; wk = null; wkSum = null; wkDone = 0;
        var Q = new RouteRide(p), R = new TRide(now, TW_START);
        R.tgt = 0; R.zb = hrZ; rr = Q; tr = R; tsum = null; tbody = null;
        link.setBike(p.kg, p.crr, p.cda); link.setGrade(Q.fg / 10.0, now); last = "trainer"; scr = S_TREC; cues.add(C_START);
    }
    // js: rSec(F, now, pw, cad): one second on the route (after the ride counted it): the gradient to the trainer; a stage's end is a lap
    function rSec(now as Number, pw as Number, cad as Number) as Void {
        var Q = rr, R = tr;
        if (Q == null || R == null) { return; }
        var b = Q.sec(pw, cad);
        link.setGrade(Q.fg / 10.0, now);
        if ((b & RE_EMPTY) != 0) { flash = { "k" => "batt", "until" => now + LAP_SECS } as Dictionary; cues.add(C_ERROR); }
        if ((b & (RE_STAGE | RE_FINISH)) != 0) {
            R.newBlock(); R.lapN++;
            if ((b & RE_FINISH) != 0) { flash = { "k" => "fin", "d" => Q.P.len, "up" => Q.up, "t" => R.t, "until" => now + LAP_SECS } as Dictionary; cues.add(C_DONE); }
            else { flash = { "k" => "stage", "n" => Q.s, "d" => Q.sd, "up" => Q.su, "until" => now + LAP_SECS } as Dictionary; cues.add(C_LAP); }
        }
    }
    // js: rStep(F, d): the support a mode up / down (the support page's - / +, UP / DOWN held): felt when it changed
    function rStep(d as Number) as Void {
        var Q = rr;
        if (Q == null) { return; }
        if (Q.P.eb == null) { return; }
        var m = Q.next(d);
        if (m != Q.md) { Q.mode(m); cues.add(C_TICK); }
    }
    // a new target: shown at once, sent when the line is free (latest wins); while paused it waits for the resume
    // js: tPlus(F, d, now) (27.11.5): + / - d W (the target page's + / -, the menu's + / - 5 W): a workout the offset of the step now, a
    // free ride the target on the grid of |d|
    function tPlus(d as Number, now as Number) as Void {
        var R = tr;
        if (R == null) { return; }
        if (wk != null) { wkStep(d, now); } else { tTarget(nextBy(R.tgt, d > 0 ? 1 : -1, d > 0 ? d : -d), now); }
    }
    // js: tAdd(F, d, now) (1.14.0): a watt page button: d W exactly (a free ride: the target + d inside TW_MIN..TW_MAX, no grid; a
    // workout: the offset, TWork.tune)
    function tAdd(d as Number, now as Number) as Void {
        var R = tr;
        if (R == null) { return; }
        if (wk != null) { wkStep(d, now); } else { tTarget(clampW(R.tgt + d), now); }
    }
    function tTarget(w as Number, now as Number) as Void {
        var R = tr;
        if (R == null || w == R.tgt) { return; }
        R.tgt = w; tTgt = w; R.newBlock();
        if (R.st == RS_RUN) { link.setTarget(w, now); }
    }
    // pause: the clock stops, the trainer goes down to TW_PAUSE; resume: the target again
    function tPause(now as Number) as Void { var R = tr; if (R == null) { return; } R.st = RS_PAUSE; R.spd = 0.0; if (rr != null) { link.setGrade(0.0, now); } else { link.setTarget(TW_PAUSE, now); } cues.add(C_STOP); }
    function tResume(now as Number) as Void { var R = tr; if (R == null) { return; } R.st = RS_RUN; var Q = rr; if (Q != null) { link.setGrade(Q.fg / 10.0, now); } else { link.setTarget(R.tgt, now); } cues.add(C_START); }
    function tFinish(now as Number) as Void {
        var R = tr;
        if (R == null) { return; }
        if (R.t == 0) { tDiscard(); return; }
        var W = wkSum; // 27.11.4: the workout's numbers stay for the summary (also once it is over: wkEnd)
        if (W != null) { W.close(); }
        wk = null; wkSum = null; wkDone = 0;
        var su = R.sum();
        tbody = R.body(su, newId(now), now);
        if (W != null && tbody != null) { W.toBody(tbody as Dictionary); } // 1.14.0: wk, wid, st (Strava's title and intervals)
        // 1.15.1: the trainer's Bluetooth name for the account's list, only to a server that knows the key (its config has "tn"): an older one
        // refuses unknown keys and the ride would be lost
        if (tbody != null && link.ever && cfg["tn"] instanceof Dictionary) { (tbody as Dictionary)["tr"] = link.name; }
        su["name"] = nickOf(link.name); tReport(su, R, W); tsum = su;
        var Q = rr;
        if (Q != null) { var q = Q.sum(R.t); if (tbody != null) { rrBody(tbody as Dictionary, q); } su["rr"] = q; rr = null; } // 1.15.0: the route's numbers
        out.add({ "k" => O_SAVEACT } as Dictionary); out.add({ "k" => O_TRAINER } as Dictionary); out.add({ "k" => O_HIST, "w" => HW_TR } as Dictionary);
        link.stop(); tr = null; sel = 0; scr = S_TSUM; cues.add(C_DONE);
    }
    function tDiscard() as Void { link.stop(); tr = null; rr = null; wk = null; wkSum = null; wkDone = 0; pzOn = false; pzConf = false; tnone = false; tgo = false; sel = 0; scr = S_HOME; }
    // the ride's seconds up to now (at most 5 at once, a longer gap is not made up)
    function tSecs(now as Number) as Void {
        var R = tr;
        if (R == null) { return; }
        if (now - R.ts > 5) { R.ts = now - 5; }
        while (R.ts + 1 <= now) {
            R.ts++;
            if (R.st == RS_RUN) {
                var p = link.livePw(now), W = wkSum;
                R.sec(p, link.liveCad(now), hr);
                if (rr != null) { rSec(now, p, link.liveCad(now)); } else { R.roll(p); } // 1.15.0; 1.15.2: no route: on the flat
                if (W != null) { W.rec(R.t, p, hr, R.tgt); W.stSec(p, link.hasCad(now) ? link.liveCad(now) : -1, hr, R.tgt); } // 1.14.0: the step's row
                wkSec(now);
            }
        }
    }
    // S_TSCAN: the list while searching (UP / DOWN, drag, START or a tap connects), else the state with START to go on
    function onTScan(ev as Number, now as Number, arg) as Void {
        var v = link.shown(), n = link.list.size(), m = tSkipOn() ? n : n - 1; // m: the last row
        if (v == TL_SCAN || v == TL_OFF) { // 1.12.: the last row Skip (a ride without a trainer); nothing found yet: the SKIP pill (START)
            if (ev == E_SCROLL) { var x = sel + numOf(arg); sel = x > m ? m : x; if (sel < 0) { sel = 0; } return; }
            if (ev == E_BACK) { link.stop(); tgo = false; tPick(now); return; } // 1.14.1: the choice again, the one made focused (VERIFY: the new CustomMenu opens on sel)
            if (n == 0) { if (m == 0 && (ev == E_START || ev == E_TAP)) { tSkip(now); } return; }
            if (ev == E_UP) { sel = (sel + m) % (m + 1); }
            else if (ev == E_DOWN) { sel = (sel + 1) % (m + 1); }
            else if (ev == E_START || ev == E_TAP || ev == E_ITEM) {
                var i = ev == E_ITEM ? numOf(arg) : sel; i = i < 0 ? 0 : (i > m ? m : i);
                if (i >= n) { tSkip(now); } else { tgo = true; link.choose(strOf(link.list[i]["name"]), now); }
            }
            return;
        }
        // 1.14.1 (js onTScan): connected (or refused: ride anyway, the power is recorded), START (a tap, UP / DOWN) = the heart rate step,
        // then the ride with the choice (tw); a ready trainer goes on by itself once (tAuto)
        var go = v == TL_READY || v == TL_REFUSED;
        if (ev == E_START || ev == E_TAP || ev == E_UP || ev == E_DOWN) {
            if (go) { tgo = false; tHr(now, "trec"); }
        }
        else if (ev == E_BACK) { link.stop(); link.byHand = true; tgo = false; link.scan(now); sel = 0; }   // cancel: the list, no automatic connect this time (the choice stays)
    }
    // js: tPages(F) (28.11.): the ride's pages: "target" (the overview) first, 1.14.0: "watts" (the watt page, the only place the watts
    // change by touch) always second, the config cannot remove it; then the config's ("tp": "wk", "body", "stats", "dist" in the order the phone
    // set; none there: all of them), "wk" only while a workout runs; 1.15.2: "dist" not without a trainer (no watts to work it out from)
    function tPages() as Array<String> {
        if (rr != null) { return rPages(); } // 1.15.0
        var r = ["target", "watts"] as Array<String>, all = ["wk", "body", "stats", "dist"] as Array<String>, c = cfg["tp"];
        var l = c instanceof Array ? c as Array : all;
        for (var k = 0; k < l.size(); k++) {
            var x = l[k];
            if (x instanceof String && all.indexOf(x) >= 0 && r.indexOf(x) < 0 && (!"wk".equals(x) || wk != null) && (!"dist".equals(x) || !tnone)) { r.add(x as String); }
        }
        if (wk != null) { // 1.13.1: the SKIP page while a workout runs, after the workout page (none: after the watt page)
            var j = r.indexOf("wk") + 1, o = [] as Array<String>;
            if (j < 1) { j = 2; }
            for (var k2 = 0; k2 < r.size(); k2++) { if (k2 == j) { o.add("skip"); } o.add(r[k2]); }
            if (j >= r.size()) { o.add("skip"); }
            r = o;
        }
        return r;
    }
    // js: rPages(F) (1.15.0): a route ride's pages: the route (gradient, speed, power, what is left), the profile, with an e-bike the support;
    // then body and stats like every ride (the phone's editor). No watts to set: the road says how hard it is
    function rPages() as Array<String> {
        var r = ["route", "prof"] as Array<String>, all = ["body", "stats"] as Array<String>, c = cfg["tp"], Q = rr;
        if (Q != null) { if (Q.P.eb != null) { r.add("supp"); } }
        var l = c instanceof Array ? c as Array : all;
        for (var k = 0; k < l.size(); k++) { var x = l[k]; if (x instanceof String && all.indexOf(x) >= 0 && r.indexOf(x) < 0) { r.add(x as String); } }
        return r;
    }
    // js: tsPages(F) (27.11.4): the summary's pages after a trainer ride (sel counts in them): "ov" what did I do, "iv" the intervals (a
    // workout with one ridden), "hr" heart rate, "pw" power (the last: DONE)
    function tsPages() as Array<String> {
        var r = [] as Array<String>, s = tsum;
        if (s != null && s["rr"] != null) { r.add("rt"); } // 1.15.0: a route ride first the route
        r.add("ov");
        if (s != null && s["iw"] instanceof Array && (s["iw"] as Array).size() > 0) { r.add("iv"); }
        r.add("hr"); r.add("pw");
        return r;
    }
    // js: setHrZones(F, z) (27.11.4): the profile's cycling heart rate zones (Health.mc bikeZones), checked by hrZones
    function setHrZones(z) as Void { hrZ = hrZones(z); }
    // js: onTSum(F, ev) (27.11.4): UP / DOWN (swipe down / up) = the previous / next page, wrapping, a tap = the next page; START, BACK (swipe
    // right) or the last page's DONE (FlowDelegate: E_DONE) = done, the start menu
    function onTSum(ev as Number) as Void {
        var n = tsPages().size();
        if (ev == E_UP || ev == E_SWIPE_DOWN) { sel = (sel % n + n - 1) % n; }
        else if (ev == E_DOWN || ev == E_SWIPE_UP || ev == E_TAP) { sel = (sel % n + 1) % n; }
        else if (ev == E_START || ev == E_BACK || ev == E_DONE) { sel = 0; scr = S_HOME; }
    }
    // js: tPage(F): the page on screen (R.pg counts in tPages)
    function tPage() as String {
        var p = tPages(), R = tr;
        return R == null ? "target" : p[R.pg % p.size()];
    }
    // S_TREC (28.11., js onTRec): UP / DOWN (swipe down / up) = the previous / next page, wrapping; UP / DOWN held = + / - one step
    // (R.step, 5 W; repeating while held, C_TICK each); 1.14.0 (the owner): the watts change by touch on the watt page only ("watts",
    // page 2): its four quarters (E_ITEM WQ_ITEM .. WQ_ITEM + 3 = -5 / +5 / -1 / +1; R.wq / R.wqT: orange for that second); the target
    // page has no buttons any more; the SKIP page's pill = E_ITEM 3; START = the pause list
    function onTRec(ev as Number, now as Number, arg) as Void {
        var R = tr;
        if (R == null) { scr = S_HOME; return; }
        var a = ev == E_ITEM ? numOf(arg) : -1, n = tPages().size();
        if (rr != null && (ev == E_UP_HOLD || ev == E_DOWN_HOLD)) { rStep(ev == E_UP_HOLD ? 1 : -1); } // 1.15.0: a route has no watts to set: the support
        else if (ev == E_ITEM && a >= SUP_ITEM) { if (tPage().equals("supp")) { rStep(a == SUP_ITEM ? -1 : 1); } }
        else if (ev == E_UP_HOLD || ev == E_DOWN_HOLD) {
            var t0 = R.tgt;
            tPlus(ev == E_UP_HOLD ? R.step : -R.step, now);
            if (R.tgt != t0) { cues.add(C_TICK); }    // held on any page: felt, not only seen
        }
        else if (ev == E_ITEM && a == 3) { if (tPage().equals("skip")) { wkSkip(now); } } // 1.13.1: the SKIP pill (touch only, no button skips)
        else if (ev == E_ITEM && a >= WQ_ITEM && a < WQ_ITEM + 4) {
            if (tPage().equals("watts")) { var q = a - WQ_ITEM; R.wq = q; R.wqT = now; tAdd(q == 0 ? -5 : (q == 1 ? 5 : (q == 2 ? -1 : 1)), now); cues.add(C_TICK); }
        }
        else if (ev == E_UP || ev == E_SWIPE_DOWN) { R.pg = (R.pg % n + n - 1) % n; }
        else if (ev == E_DOWN || ev == E_SWIPE_UP) { R.pg = (R.pg % n + 1) % n; }
        else if (ev == E_START) { pause(now); } // 1.13.2: the pause list (Resume / Save / Discard)
        // 1.13.6: a tap on another page does nothing (a sleeve or rain while riding; FlowDelegate.tapAt sends none there)
        // 1.13.2: BACK does nothing on the ride (no laps on the trainer; the ride menu is gone)
    }

    // js: handle(F, ev, now, arg). 27.11.7 (the Mac build: "Stack Overflow Error" through handle -> flushPress -> handle): flat. This
    // input is one call of step() from here; nothing calls handle() from inside handle() (Connect IQ's stack is small; step() has many
    // locals, this one few). 1.14.0: a tap acts at once (no flash, no waiting row). On the pause screen a row taken right after it opened /
    // changed step is dropped (pzGuard, CONF_MS): a tapped row comes as E_ITEM [i, ms] (Nav.select, FlowDelegate.tapAt)
    function handle(ev as Number, now as Number, arg) as Void {
        if (ev == E_ITEM && arg instanceof Array) { var a = arg as Array; if (a.size() < 2 || pzGuard(numOf(a[1]))) { return; } arg = numOf(a[0]); }
        var o0 = out.size();
        step(ev, now, arg);
        if (ev == E_SWIPE_RIGHT && out.size() > o0) { noExit(o0); } // 1.13.6: a swipe never leaves the app (only the BACK key)
        if (!motion(ev) && !((ev == E_BLE || ev == E_PBLE) && arg instanceof Dictionary && "ind".equals((arg as Dictionary)["k"]))) { lInval(); }
        // 1.13.1: anything but a movement or the radio's data (several a second on S_TPICK with the trainer connected) may change the
        // list's rows (the screen / step change is in its key)
    }
    // 1.13.6: the O_EXIT outputs a swipe added (from index o0) are dropped
    function noExit(o0 as Number) as Void {
        var r = [] as Array<Dictionary>;
        for (var i = 0; i < out.size(); i++) { if (i < o0 || numOf(out[i]["k"]) != O_EXIT) { r.add(out[i]); } }
        out = r;
    }
    // js PAGE_EVS (1.13.6): the inputs that change a recording's page (UP / DOWN, every swipe)
    function pageEv(ev as Number) as Boolean { return ev == E_UP || ev == E_DOWN || ev == E_SWIPE_UP || ev == E_SWIPE_DOWN || ev == E_SWIPE_LEFT || ev == E_SWIPE_RIGHT; }
    // js MOVES (1.13.1): the inputs that only move the selection (or count the clock), never change a list's rows
    function motion(ev as Number) as Boolean {
        return ev == E_SCROLL || ev == E_UP || ev == E_DOWN || ev == E_UP_HOLD || ev == E_DOWN_HOLD || ev == E_TICK || ev == E_HR || ev == E_SAMPLE;
    }
    // one input (handle() calls it, nothing else does)
    function step(ev as Number, now as Number, arg) as Void {
        if (ev == E_HR) {
            hr = numOf(arg);
            if (hr > 0) { hrAt = now; }
            if (start != 0 && hr > 0) { hrN++; hrSum += hr; if (hr > hrMax) { hrMax = hr; } }
            return;
        }
        if (ev == E_SAMPLE) { if (arg instanceof Dictionary) { sample(now, arg as Dictionary); } return; }
        if (ev == E_SEG) { segment(now, arg); return; }
        if (ev == E_BLE) { // the trainer's radio; a newly remembered trainer is kept (O_TRAINER)
            if (arg instanceof Dictionary) { var w = link.want; link.bleEv(now, arg as Dictionary); if (link.want.length() > 0 && !link.want.equals(w)) { out.add({ "k" => O_TRAINER } as Dictionary); } }
            tAuto(now); // 1.14.1: ready on S_TSCAN goes on
            return;
        }
        if (ev == E_SPW) { sysPw(now, arg); return; } // 1.12.1: the watch's own power (Activity.Info.currentPower), null = none
        if (ev == E_PBLE) { // 1.12.: the power meter's radio; O_PM keeps its name
            if (arg instanceof Dictionary) { var w2 = pm.want; pm.bleEv(now, arg as Dictionary); if (pm.want.length() > 0 && !pm.want.equals(w2)) { out.add({ "k" => O_PM } as Dictionary); } }
            return;
        }
        if (ev == E_TICK) { // arg = System.getTimer() (RideframeApp.onTick)
            link.tick(now); pm.tick(now); tSecs(now); pScanIf(now); tAuto(now); // 1.12.1: the watch's power gone: the own scan; 1.14.1: the trainer ready goes on
            if (scr == S_THR) { if (!hrOn(now)) { thr = 0; } else if (thr == 0) { thr = now; } if (thr != 0 && now - thr >= HR_SHOW_S) { hrNext(now); return; } }
            var Rc = rec; // 1.12.: the lap page goes back to the page before, the fuel banner goes
            if (Rc != null) {
                var lg = Rc.lpg;
                if (lg != null) { if (now >= numOf(lg["until"])) { if (Rc.pg == lapPage()) { Rc.pg = numOf(lg["back"]); } Rc.lpg = null; } }
                var lw = Rc.lv;
                if (lw != null) { if (now >= numOf(lw["until"])) { Rc.lv = null; } }
            }
            var fu = fuel;
            if (fu != null) { if (now >= numOf(fu["until"])) { fuel = null; } }
            var f = flash;
            if (f != null) { if (now >= numOf(f["until"])) { flash = null; } }
            var g = seg;
            if (g != null) { if ("end".equals(g["k"]) && now >= numOf(g["until"])) { seg = null; } }
            if (rcU != 0 && now >= rcU) { rcU = 0; } // 1.14.5: the card / the marked lines are over
            if (sfU != 0 && now >= sfU) { sfU = 0; }
            if (scr == S_REST) { var rl = restEnd - now; if (rl < 0) { rl = 0; } if (rl != preL) { preL = rl; var pc = rl > 0 ? preCue(restLen, rl, rcm) : -1; if (pc >= 0) { cues.add(pc); } } } // 1.14.5: 3-2-1 before the rest is over
            if (scr == S_REST && now >= restEnd) { endRest(true, now); }
            // VERIFY (1.14.4, the owner's 10 s one-arm holds): C_HOLD's triple vibration is felt mid-hold on the fenix 8; now and holdAt are
            // whole seconds and the tick runs every TICK_MS, so it comes 9 to 10 s after the START (the seconds logged: until the second START)
            if (scr == S_SET && holdAt > 0 && !holdCued && now - holdAt >= reps) { holdCued = true; cues.add(C_HOLD); }
            return;
        }
        rcU = 0; sfU = 0; // 1.14.5: any key, tap or swipe puts the card / the marks away, and still does what it does (never blocks the ride's controls)
        if (flash != null) { flash = null; if (ev != E_MENU && !(ev == E_START && (scr == S_REC || scr == S_TREC || scr == S_REST)) && !(pageEv(ev) && (scr == S_REC || scr == S_TREC))) { return; } } // 1.13.6: a recording's page change goes through the lap / PR flash // the first touch after a record only clears the flash (1.13.2: START still pauses; 1.13.4: on the rest too, a PR's flash swallowed it)
        // 1.13.6 (js): sideways on a recording's pages (REC, TREC) left = the next page, right = the page before (never a lap, a stop);
        // on the paged summaries (SUM, TSUM) left = the next page; elsewhere left = the menu, right = BACK (start screen: nothing, handle())
        if ((ev == E_SWIPE_LEFT || ev == E_SWIPE_RIGHT) && (scr == S_REC || scr == S_TREC)) { ev = ev == E_SWIPE_LEFT ? E_DOWN : E_UP; }
        else if (ev == E_SWIPE_LEFT && (scr == S_SUM || scr == S_TSUM)) { ev = E_DOWN; }
        if (ev == E_SWIPE_LEFT) { ev = E_MENU; }
        if (ev == E_SWIPE_RIGHT) { ev = E_BACK; }
        var s = scr;
        var isList = isListScr(s);
        var paged = isList || s == S_REC || s == S_SUM || s == S_TSCAN;
        if (s == S_THR) { onTHr(ev, now); return; }
        if (s == S_TREC) { onTRec(ev, now, arg); return; } // before the swipe mapping: swipe up / down pages there like UP / DOWN
        if (s == S_KREC) { if (ev == E_START) { pause(now); } return; } // 1.14.0: the free session: START = the pause list, nothing else
        if (s == S_TSUM) { onTSum(ev); return; }
        // 23.11.7: a swipe on a list (only when no drag events came: FlowDelegate swallows the swipe that ends a drag) moves it SWIPE_ROWS
        // rows with the finger, no wrapping; the data pages and the summary a page; a number counts up
        if ((ev == E_SWIPE_UP || ev == E_SWIPE_DOWN) && (isList || s == S_TSCAN || s == S_PSCAN)) { arg = ev == E_SWIPE_UP ? SWIPE_ROWS : -SWIPE_ROWS; ev = E_SCROLL; }
        if (ev == E_SWIPE_UP) { ev = paged ? E_DOWN : E_UP; }
        else if (ev == E_SWIPE_DOWN) { ev = paged ? E_UP : E_DOWN; }
        if (s == S_TSCAN) { onTScan(ev, now, arg); return; }
        if (s == S_PSCAN) { onPScan(ev, now, arg); return; }
        if (s == S_HDET) { onHdet(ev); return; } // 1.13.5
        if (ev == E_SCROLL) { // the finger dragged: the list follows it row by row (no wrapping)
            var d = numOf(arg), m = -1;
            if (isList) { m = listItems().size() - 1; }
            else if (s == S_SUM) { var u = sum; if (u != null) { m = arrOf(u["ex"]).size(); } }
            if (m >= 0) { var v = sel + d; sel = v < 0 ? 0 : (v > m ? m : v); }
            return;
        }
        if (ev == E_MENU) { if (s == S_HOME || s == S_PICK || s == S_SET || s == S_REST) { openMenu(); } return; }
        if (s == S_PAUSE && !pzOn) { scr = rec != null ? S_REC : (tr != null ? S_TREC : S_HOME); return; }
        if (s == S_GLANCE) { if (ev == E_START || ev == E_TAP) { sel = 0; scr = S_HOME; } return; } // 1.14.0: the start list, paired or not (js)
        if (s == S_READY) {
            if (ev == E_START || ev == E_TAP) { begin(now); }
            else if ((ev == E_UP || ev == E_DOWN) && !"other".equals(sp)) { openRoutes(); }
            else if (ev == E_BACK) { sel = 0; if ("ride".equals(sp)) { scr = S_PSCAN; pScanIf(now); } else { scr = "other".equals(sp) ? S_MORE : S_HOME; } } // 1.12.: a ride: its power meter step
            return;
        }
        if (s == S_REC) {
            var R = rec;
            if (R == null) { scr = S_HOME; return; }
            var n = pageCount();
            if (ev == E_UP || ev == E_DOWN) { R.pg = (R.pg + (ev == E_DOWN ? 1 : n - 1)) % n; R.lpg = null; }
            else if (ev == E_START) { pause(now); }
            else if ((ev == E_BACK || ev == E_TAP) && fuel != null) { fuel = null; } // 1.12.: BACK or a tap closes the fuel banner (no lap)
            else if (ev == E_BACK || ev == E_TAP) { // BACK = lap (like Garmin); first it closes the segment popup
                var g = seg, open = false;
                if (g != null) { if (g["hide"] != true) { g["hide"] = true; open = true; } }
                if (!open && ev == E_BACK) { lap(now); }
            }
            return;
        }
        if (isList && (ev == E_UP_HOLD || ev == E_DOWN_HOLD)) { ev = ev == E_UP_HOLD ? E_UP : E_DOWN; } // 1.13.1: held on a list: a row per repeat (a release the watch takes late is a hold)
        if (isList) {
            var items = listItems(), n = items.size();
            if (n == 0) {
                if (ev == E_BACK) {
                    if (s == S_HIST) { histBack(); }
                    else if (s == S_TODAY) { homeTo(dsp); }
                    else if (s == S_MENU) { menuBack(); }
                    else if (s == S_MORE) { scr = S_HOME; }
                    else if (s == S_RPICK) { scr = S_READY; }
                    else if (s == S_HOME) { out.add({ "k" => O_EXIT } as Dictionary); }
                    else if (s == S_PICK) { if (pgrp >= 0) { pickUp(); } else { pickBack(); } }
                    else { reset(); }
                }
                return;
            }
            if (ev == E_UP) { sel = (sel + n - 1) % n; }
            else if (ev == E_DOWN) { sel = (sel + 1) % n; }
            else if (ev == E_START || ev == E_ITEM || (ev == E_TAP && s != S_PICK && s != S_MENU && s != S_PAUSE)) {
                var i = ev == E_ITEM ? numOf(arg) : sel;
                pickItem(i < 0 ? 0 : (i > n - 1 ? n - 1 : i), now);
            } else if (ev == E_BACK) {
                if (s == S_MENU) { menuBack(); }
                else if (s == S_HOME) { out.add({ "k" => O_EXIT } as Dictionary); }
                else if (s == S_MORE) { sel = 0; scr = S_HOME; }
                else if (s == S_RPICK) { sel = 0; scr = S_READY; }
                else if (s == S_PICK) { if (pgrp >= 0) { pickUp(); } else { pickBack(); } } // 1.14.3: a group: back to the groups
                else if (s == S_END) { if (endConf) { endConf = false; sel = 2; } else { toPick(true); } } // BACK = keep training
                else if (s == S_PAUSE) { pzBack(now); }                                                 // 1.13.2: BACK = Resume (the confirm step: Keep)
                else if (s == S_SUPP) { suppPick(-1); }                                                 // 1.15.0: the pause list, nothing changed
                else if (s == S_TPICK) { tUp(); }                                                       // 27.11.6: one step up
                else if (s == S_HIST) { histBack(); }                                                   // 1.14.0: History & settings
                else if (s == S_TODAY) { homeTo(dsp); }                                                 // 1.14.0: the start list on this sport
                else if (s == S_AREAS) { freeEnd(0, now); }                                              // 1.14.0: BACK = Skip (saved, no areas)
                else { reset(); } // SMODE: the strength screen; SAVEQ: = No
            }
            return;
        }
        if (s == S_RSUM) { if (ev == E_START || ev == E_BACK || ev == E_TAP) { rsum = null; sel = 0; scr = S_HOME; } return; }
        if (s == S_SET) {
            var timed = isTime(curEx());
            if (ev == E_UP || ev == E_DOWN) { stepValue(ev == E_UP ? 1 : -1, false); }
            else if (ev == E_UP_HOLD || ev == E_DOWN_HOLD) { stepValue(ev == E_UP_HOLD ? 1 : -1, true); }
            else if (ev == E_FOCUS) { focus = timed || numOf(arg) != 0 ? 1 : 0; }                    // touch: a tap on the weight or the reps (1.14.2: timed: the seconds; then its wheel, Wheel.mc)
            else if (ev == E_SETVAL) { setVal(arg); }                                                // 1.14.2: the wheel's value (Wheel.mc)
            else if (ev == E_START_HOLD) { if (!timed) { focus = 1 - focus; } }                      // buttons: START held moves between weight and reps
            else if (ev == E_BACK) { if (timed && holdAt > 0) { holdAt = 0; } else { toPick(true); } } // 23.11.: BACK goes back to the exercise list; a running hold timer is cancelled first
            else if (ev == E_START && !timed && focus == 0) { focus = 1; }                           // START: weight, then reps, then the set is logged
            else if (ev == E_START || ev == E_DONE) {                                                // the DONE pill logs at once
                if (timed && holdAt == 0) { holdAt = now; holdCued = false; cues.add(C_START); }    // watch only: the first START / DONE starts the hold clock
                else { if (timed) { var el = now - holdAt; holdAt = 0; if (el > 0) { reps = el; } } completeSet(now); }
            }
            return;
        }
        if (s == S_REST) {
            if (ev == E_START) { pause(now); }                // 1.13.2: START pauses (the pause list), a tap skips the rest
            else if (ev == E_TAP) { endRest(false, now); }
            else if (ev == E_BACK) { toPick(true); }
            else if (ev == E_UP) { restEnd += REST_STEP; restLen += REST_STEP; }
            else if (ev == E_DOWN) { var e2 = restEnd - REST_STEP; restEnd = e2 > now + 1 ? e2 : now + 1; }
            return;
        }
        if (s == S_SUM) { // 23.11.: page 0 the totals, then one page per exercise; done: the question to save it as a workout (when there is one)
            var su = sum, pn = 1;
            if (su != null) { pn = arrOf(su["ex"]).size() + 1; }
            if (ev == E_UP || ev == E_DOWN) { sel = (sel + (ev == E_DOWN ? 1 : pn - 1)) % pn; }
            else if (ev == E_START || ev == E_BACK || ev == E_TAP) { if (saveq != null) { sel = 0; scr = S_SAVEQ; } else { reset(); } }
            return;
        }
        if (s == S_PAIR) {
            if (pairSt == P_SENDING) { return; }
            if (pairSt == P_FAIL && ev != E_BACK) { pairSt = P_ENTER; }
            if (ev == E_UP) { pairD[pairI] = (pairD[pairI] + 1) % 10; }
            else if (ev == E_DOWN) { pairD[pairI] = (pairD[pairI] + 9) % 10; }
            else if (ev == E_FOCUS) { var a = numOf(arg); pairI = a < 0 ? 0 : (a > 5 ? 5 : a); }
            else if (ev == E_START || ev == E_TAP) {
                if (pairI < 5) { pairI++; }
                else {
                    pairSt = P_SENDING;
                    var code = "";
                    for (var i = 0; i < 6; i++) { code += pairD[i].toString(); }
                    out.add({ "k" => O_PAIR, "code" => code } as Dictionary);
                }
            } else if (ev == E_BACK) {
                if (pairI > 0) { pairI--; } else { scr = S_HOME; sel = 0; openMenu(); } // 1.14.0: back to History & settings (paired or not)
            }
        }
    }
    // js homeTo(F, k) (1.14.0): the start list on sport k's row
    function homeTo(k as String) as Void { scr = S_HOME; var j = homeItems().indexOf(k); sel = j < 0 ? 0 : j; }
    // js sportGo(F, k, now) (1.14.0): with an entry of today run, ride and strength first show their choice (S_TODAY: Today's workout /
    // Start); the trainer shows it on S_TPICK; else the sport starts as it always did (sportStart)
    function sportGo(k as String, now as Number) as Void {
        sel = 0;
        if (!k.equals("trainer") && !k.equals("more") && todayOf(k) != null) { dsp = k; scr = S_TODAY; return; }
        sportStart(k, now);
    }
    function sportStart(k as String, now as Number) as Void {
        sel = 0;
        if (k.equals("kraft")) { strength(now); } else if (k.equals("more")) { scr = S_MORE; } else if (k.equals("trainer")) { tOpen(now); }
        else if (k.equals("ride")) { pOpen(now); } else { ready(k, "", ""); }
    }
    // js: todayGo(F, e, now): entry e the way its sport starts: trainer = the ride with this workout (S_TPICK's first row; its steps join
    // the list when the list lacks it); ride = the power meter step; run = S_READY (outdoors it records, no guidance); strength = its saved / standard workout by id (else the strength choice)
    function todayGo(e as Dictionary, now as Number) as Void {
        sel = 0;
        var k = strOf(e["sp"]), id = strOf(e["id"]);
        if (k.equals("trainer")) {
            var j = rideIdx(id), st = todaySteps(e);
            if (j < 0 && st != null) { // its steps came with it
                var w = { "id" => id, "n" => strOf(e["n"]), "s" => st } as Dictionary;
                if (e["c"] instanceof String) { w["c"] = e["c"]; }
                rides.add(w); lInval(); j = rideIdx(id);
            }
            tChoose(j + 1, now); // no steps anywhere: 0 = a free ride
        }
        else if (k.equals("ride")) { pOpen(now); }
        else if (k.equals("run")) { ready("run", "", ""); }
        else {
            var ws = workouts(), wi = -1;
            for (var i = 0; i < ws.size() && wi < 0; i++) { if (id.equals(strOf(ws[i]["id"]))) { wi = i; } }
            strength(now);
            if (wi >= 0) { startPlan(wi, now); }
        }
    }
    // js: listItems(F) (1.13.1: kept while the screen, its step and the data stay; lInval): the rows of the list on screen. The trainer's /
    // power meter's scan lists (BLE) are never kept
    function listItems() as Array<String> {
        var l = lItems, s = scr;
        if (l != null && lkScr == s && lkLev == tlev && lkCat.equals(tcat) && lkGrp == pgrp && s != S_TSCAN && s != S_PSCAN) { return l; }
        var r = listBuild();
        lItems = r; lSubs = null; lkScr = s; lkLev = tlev; lkCat = tcat; lkGrp = pgrp;
        return r;
    }
    // js: lInval(F): the kept list model is made again on its next use
    function lInval() as Void { lItems = null; lSubs = null; pkG = null; pRows = null; } // 1.14.3: the exercise list's groups and rows too
    // js: tSub(F, i) (1.13.1): TPICK's sub line of row i, kept with the list model: Free ride: what it is; Training / a category: its
    // workouts; a workout: its length (wkDur); null none
    function tSub(i as Number) as String or Null {
        listItems();
        var r = lSubs;
        if (r == null) { r = tSubs(); lSubs = r; }
        if (i >= 0 && i < r.size()) { return r[i] as String; }
        return tlev == 0 ? T_FREE_SUB : (tlev == 1 ? "0 workouts" : null);
    }
    function tSubs() as Array {
        var l = rideList(), r = [] as Array;
        if (tlev == 0) { var td = todayOf("trainer"); if (td != null) { r.add(daySub(td)); } r.add(T_FREE_SUB); r.add(rNum()); r.add(l.size().toString() + (l.size() == 1 ? " workout" : " workouts")); }
        else if (tlev == T_RT) { var lr = routes; if (lr != null) { for (var a = 0; a < lr.size(); a++) { r.add(rSub(lr[a])); } } } // 1.15.0
        else if (tlev == 1) {
            var cs = tCats();
            for (var i = 0; i < cs.size(); i++) {
                var n = 0;
                for (var j = 0; j < l.size(); j++) { if (catOf(l[j]).equals(cs[i])) { n++; } }
                r.add(n.toString() + (n == 1 ? " workout" : " workouts"));
            }
        }
        else { var rw = tRows(); for (var k = 0; k < rw.size(); k++) { r.add(((wkDur(l[rw[k]]["s"]) + 30) / 60).toString() + " min"); } }
        return r;
    }
    // js: rNum(F) (1.15.0): the first step's Route row: how many there are, or where they come from
    function rNum() as String {
        var l = routes, n = l != null ? l.size() : 0;
        return n > 0 ? n.toString() + (n == 1 ? " route" : " routes") : (paired ? "Send one from the phone|Send from phone" : M_PAIR);
    }
    // js: rSub(F, r): a route's row: "13.6 km · 1116 m · E-bike", without heights, loading, or not loaded
    function rSub(r as Dictionary) as String {
        var id = strOf(r["id"]);
        if (rtLd.equals(id)) { return "Loading ..."; }
        if (rtBad.equals(id)) { return "Not loaded, try again|Not loaded"; }
        var a = rKm(fltOf(r["dist"]));
        if (!flagOn(r["h"])) { return a + " · No heights|No heights"; }
        var b = a + " · " + rnd(fltOf(r["climb"])).toString() + " m";
        return flagOn(r["eb"]) ? b + " · E-bike|" + a + " · E-bike|E-bike" : b + "|" + a;
    }
    function rKm(m as Float) as String { return (m / 1000.0).format("%.1f") + " km"; }
    function listBuild() as Array<String> {
        var s = scr, r = [] as Array<String>;
        if (s == S_MENU) { return menu; }
        if (s == S_PICK) { var rows = pickRows(); for (var i = 0; i < rows.size(); i++) { r.add(pickLab(rows[i])); } }
        else if (s == S_HOME) { var h = homeItems(); for (var i = 0; i < h.size(); i++) { r.add(homeLabel(h[i])); } }
        else if (s == S_TODAY) { var e = todayOf(dsp); if (e != null) { r.add(dayLab(e)); } r.add("Start"); } // 1.14.0: the sport's choice
        else if (s == S_MORE) { var m = moreList(); for (var i = 0; i < m.size(); i++) { var x = arrOf(m[i]); r.add(x.size() > 1 ? strOf(x[1]) : ""); } }
        else if (s == S_SMODE) { r.add(FREE_SESS); r.add(FREE_ROW); var w = workouts(); for (var i = 0; i < w.size(); i++) { r.add(strOf(w[i]["n"])); } }
        else if (s == S_AREAS) { for (var i = 0; i < AREAS.size(); i++) { r.add(AREAS[i]); } r.add(AREA_DONE); r.add(AREA_SKIP); } // 1.14.0
        else if (s == S_RPICK) { r.add("None"); var l = routes; if (l != null) { for (var i = 0; i < l.size(); i++) { r.add(strOf(l[i]["name"])); } } }
        else if (s == S_END) {
            if (endConf) { var k = sets.size(); r = ["Keep", "Discard " + k.toString() + (k == 1 ? " set" : " sets")] as Array<String>; }
            else { r = ["Keep training", "Finish & save", "Discard"] as Array<String>; }
        }
        else if (s == S_SAVEQ) { var q = saveq; if (q != null) { return q["rows"] as Array<String>; } }
        else if (s == S_PAUSE) { return pzOn && pzConf ? PAUSE_CONF as Array<String> : pauseRows(); }
        else if (s == S_SUPP) { return suppRows(); } // 1.15.0
        else if (s == S_TSCAN) { for (var i = 0; i < link.list.size(); i++) { r.add(nickOf(strOf(link.list[i]["name"]))); } if (r.size() > 0 && tSkipOn()) { r.add(SKIP_ROW); } } // 1.12.: Skip last
        else if (s == S_PSCAN) { for (var i = 0; i < pm.list.size(); i++) { r.add(strOf(pm.list[i]["name"])); } if (r.size() > 0) { r.add(SKIP_ROW); } }
        else if (s == S_HIST) { for (var i = 0; i < hist.size(); i++) { r.add(histLab(hist[i] as Array)); } }
        else if (s == S_TPICK) {
            if (tlev == 0) { var td = todayOf("trainer"); if (td != null) { r.add(dayLab(td)); } r.add(FREE_RIDE); r.add(ROUTE_ROW); r.add(TRAINING); } // 1.14.0: today's first
            else if (tlev == T_RT) { var lr = routes; if (lr != null) { for (var a = 0; a < lr.size(); a++) { r.add(strOf(lr[a]["name"])); } } } // 1.15.0
            else if (tlev == 1) { var c = tCats(); for (var i = 0; i < c.size(); i++) { r.add(catName(c[i])); } }
            else { var l = rideList(), rw = tRows(); for (var j = 0; j < rw.size(); j++) { r.add(strOf(l[rw[j]]["n"])); } }
        }
        return r;
    }
    function pickItem(i as Number, now as Number) as Void {
        var s = scr;
        if (s == S_PICK) {
            var rows = pickRows(), p = plan;
            if (i >= rows.size()) { return; }
            var x = rows[i][0], j = rows[i][1];
            if (x < 0) { pgrp = -1 - x; sel = 0; }                    // 1.14.3: a group (Recent): its exercises
            else if (j >= 0 && p != null) { p[1] = j; unskip(j); goPlan(); }
            else { if (p != null) { p[2] = 0; } choose(x); }
        }
        else if (s == S_MENU) { act(menu[i], now); }
        else if (s == S_HOME) {
            var k = homeItems()[i];
            if (k.equals(SET_ROW)) { sel = i; openMenu(); } else { sportGo(k, now); } // 1.14.0
        }
        else if (s == S_TODAY) { var e = todayOf(dsp); if (e != null && i == 0) { todayGo(e, now); } else { sportStart(dsp, now); } }
        else if (s == S_MORE) { var x = arrOf(moreList()[i]); ready("other", x.size() > 0 ? strOf(x[0]) : "", x.size() > 1 ? strOf(x[1]) : ""); }
        else if (s == S_SMODE) { if (start == 0) { start = now; } if (i == 0) { freeGo(now); } else if (i == 1) { toPick(false); } else { startPlan(i - 2, now); } }
        else if (s == S_AREAS) { if (i < AREAS.size()) { areas = areas ^ (1 << i); } else { freeEnd(i == AREAS.size() ? areas : 0, now); } } // 1.14.0: a tick, Done, Skip
        else if (s == S_RPICK) { chooseRoute(i); }
        else if (s == S_END) {
            if (endConf) { if (i == 1) { reset(); } else { endConf = false; sel = 2; } } // the second step: Discard for real, or keep
            else if (i == 0) { toPick(true); } else if (i == 1) { finish(now); } else { endConf = true; sel = 0; }
        }
        else if (s == S_PAUSE) { pzItem(i, now); }
        else if (s == S_SUPP) { suppPick(i); } // 1.15.0
        else if (s == S_TPICK) { tSel(i, now); }
        else if (s == S_HIST) { hi = i; scr = S_HDET; } // 1.13.5: the entry's numbers
        else if (s == S_SAVEQ) { // the last row is No
            var q = saveq;
            if (q != null) { var lastRow = (q["rows"] as Array).size() - 1; if (i < lastRow) { saveTpl(q["wid"] == null || i == 1, now); } }
            reset();
        }
    }
    /* ---- 1.13.5 (js setHist ... onHdet): the history ---- */
    // js: histOk(e): a kept entry is used only in its exact shape
    function histOk(e) as Boolean {
        if (!(e instanceof Array)) { return false; }
        var a = e as Array;
        if (a.size() != HN || !(a[H_K] instanceof String) || !(a[H_N] instanceof String) || !(a[H_ID] instanceof String)) { return false; }
        for (var i = H_AT; i <= H_UP; i++) { if (!(a[i] instanceof Number)) { return false; } }
        return true;
    }
    // js: setHist(F, l): Storage "hist" at the start
    function setHist(l) as Void {
        var r = [] as Array;
        if (l instanceof Array) { var a = l as Array; for (var i = 0; i < a.size() && r.size() < HIST_MAX; i++) { if (histOk(a[i])) { r.add(a[i]); } } }
        hist = r; hi = 0; lInval();
    }
    // js: histEntry(F, w, id, lt): the entry of the summary just saved, null none; id = the upload's id ("" none), lt = the local MMDDhhmm
    function histEntry(w as Number, id as String, lt as Number) as Array or Null {
        if (w == HW_REC) {
            var s = rsum;
            if (s == null) { return null; }
            var k = strOf(s["sp"]), ride = k.equals("ride");
            return [k, k.equals("other") ? strOf(s["name"]) : "", numOf(s["start"]), lt, numOf(s["t"]), rnd(fltOf(s["d"])), numOf(s["hr"]), numOf(s["hx"]),
                    ride ? rnd(fltOf(s["avgPw"])) : 0, ride ? numOf(s["np"]) : 0, rnd(fltOf(s["kcal"])), numOf(s["laps"]), 0, 0, id] as Array;
        }
        if (w == HW_TR) {
            var u = tsum;
            if (u == null) { return null; }
            var hn = strOf(u["wn"]), hd = numOf(u["d"]), q = u["rr"]; // 1.15.0: a route ride: the route's name, its distance
            if (q instanceof Dictionary) { if (hn.length() == 0) { hn = strOf((q as Dictionary)["rn"]); } hd = numOf((q as Dictionary)["d"]); }
            return ["trainer", hn, numOf(u["start"]), lt, numOf(u["t"]), hd, numOf(u["hr"]), numOf(u["maxHr"]), numOf(u["avgPw"]), numOf(u["np"]), numOf(u["kj"]), 0, 0, 0, id] as Array;
        }
        var m = sum;
        if (w != HW_SUM || m == null) { return null; }
        var h = m["hr"], ha = 0, hm = 0;
        if (h instanceof Dictionary) { ha = numOf((h as Dictionary)["avg"]); hm = numOf((h as Dictionary)["max"]); }
        return ["kraft", "", numOf(m["at"]), lt, numOf(m["dur"]), 0, ha, hm, 0, 0, 0, numOf(m["exs"]), numOf(m["sets"]), 0, strOf(m["id"])] as Array;
    }
    // js: histAdd(F, w, id, lt): adds it on top (at most HIST_MAX kept); false: nothing to add
    function histAdd(w as Number, id as String, lt as Number) as Boolean {
        var e = histEntry(w, id, lt);
        if (e == null) { return false; }
        var r = [e] as Array;
        for (var i = 0; i < hist.size() && r.size() < HIST_MAX; i++) { r.add(hist[i]); }
        hist = r; lInval();
        return true;
    }
    // js: histUp(F, id): the upload with this id went through (SENT); true when one changed (the app keeps "hist" again)
    function histUp(id as String) as Boolean {
        var r = false;
        if (id.length() == 0) { return r; }
        for (var i = 0; i < hist.size(); i++) {
            var e = hist[i] as Array;
            if (id.equals(e[H_ID]) && numOf(e[H_UP]) != 1) { e[H_UP] = 1; r = true; }
        }
        return r;
    }
    // js: histLab(e): the list's row: the sport (more: its label)
    function histLab(e as Array) as String {
        var k = strOf(e[H_K]);
        if (k.equals("run")) { return "Run"; }
        if (k.equals("ride")) { return "Ride"; }
        if (k.equals("trainer")) { return "Trainer"; }
        if (k.equals("kraft")) { return "Strength"; }
        var n = strOf(e[H_N]);
        return n.length() > 0 ? n : "Other";
    }
    // js: histDay(lt), histWhen(lt): "2 Dec", "2 Dec 14:05" of the local MMDDhhmm
    function histDay(lt as Number) as String {
        var m = lt / 1000000, d = (lt / 10000) % 100;
        return d.toString() + " " + MON[m >= 1 && m <= 12 ? m - 1 : 0];
    }
    function histWhen(lt as Number) as String { return histDay(lt) + " " + ((lt / 100) % 100).toString() + ":" + (lt % 100).format("%02d"); }
    // js: histSub(e): the row's sub line ("long|shorter|short"): the day, the time, the distance or its key number
    function histSub(e as Array) as String {
        var day = histDay(numOf(e[H_LT])), t = Fields.hms(numOf(e[H_T])), k = strOf(e[H_K]), d = numOf(e[H_D]), key = "";
        if (d >= 100) { key = (d / 1000.0).format("%.1f") + " km"; }
        else if (k.equals("trainer") && numOf(e[H_PW]) > 0) { key = numOf(e[H_PW]).toString() + " W"; }
        else if (k.equals("kraft") && numOf(e[H_SETS]) > 0) { key = numOf(e[H_SETS]).toString() + " sets"; } // 1.14.0: a free session has none
        return key.length() > 0 ? day + ", " + t + ", " + key + "|" + day + ", " + key + "|" + day : day + ", " + t + "|" + day;
    }
    // js: histBack(F): BACK on the list: History & settings, History selected (1.14.0; BACK there: the start list on its row)
    function histBack() as Void { scr = S_HOME; sel = 0; openMenu(); }
    // js: onHdet(F, ev): UP / DOWN the entry before / after (no wrapping), BACK, START or a tap the list on this entry
    function onHdet(ev as Number) as Void {
        var n = hist.size();
        if (ev == E_UP || ev == E_DOWN) { if (n > 0) { var j = hi + (ev == E_DOWN ? 1 : -1); hi = j < 0 ? 0 : (j > n - 1 ? n - 1 : j); } }
        else if (ev == E_BACK || ev == E_START || ev == E_TAP) { sel = hi < 0 ? 0 : (hi > n - 1 ? (n > 0 ? n - 1 : 0) : hi); scr = S_HIST; }
    }
    function act(item as String, now as Number) as Void {
        if (M_EX.equals(item)) { toPick(true); }
        else if (M_SKIP.equals(item)) {
            var p = plan;
            restEnd = 0;
            if (p != null) { planSkip.add(p[1]); var j = nextOpen(); if (j < 0) { finish(now); } else { p[1] = j; goPlan(); } }
        }
        else if (M_UNDO.equals(item)) { undo(); }
        else if (M_FIN.equals(item)) { finish(now); }
        else if (M_PAUSE.equals(item)) { pause(now); }
        else if (M_HIST.equals(item)) { hi = 0; sel = 0; scr = S_HIST; } // 1.14.0: History is in History & settings
        else if (M_CUES.equals(item)) { rcm = (rcm + 1) % 3; out.add({ "k" => O_RCUE } as Dictionary); var rc = roundCue(-1, 0, RK_WORK, rcm); if (rc >= 0) { cues.add(rc); } } // 1.14.5: the next setting, kept, felt / heard at once; the menu stays
        else if (M_SYNC.equals(item)) { out.add({ "k" => O_SETUP } as Dictionary); out.add({ "k" => O_SEND } as Dictionary); menuBack(); } // 1.14.0: back on its row
        else if (M_PAIR.equals(item) || M_REPAIR.equals(item)) { pairD = [0, 0, 0, 0, 0, 0] as Array<Number>; pairI = 0; pairSt = P_ENTER; scr = S_PAIR; }
        else if (item.find(ERR_ROW) == 0) { err = ""; out.add({ "k" => O_ERRCLR } as Dictionary); menuBack(); } // 1.13.4: read: gone
        // M_CONN: only says so (nothing happens)
    }
}
