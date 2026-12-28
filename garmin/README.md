# RIDEFRAME for Garmin (Connect IQ watch app)

**Status:** step 1 (strength) compiled on a Mac (SDK 9.3.0, ~35 warnings). Step 2 (start menu, run / ride / more
recording, guided workouts, config) was written without an SDK in the container that wrote it and has **not been
compiled yet**. Every place where the API was not certain is marked `// VERIFY:` (full list below).

The design, the screens and the whole flow are in the browser preview `watch.html` (open `/watch.html` on the
RIDEFRAME host). `source/Flow.mc` is a line-by-line port of `js/watchflow.js`, which is unit-tested in Node
(`node --test tools/watchflow-test.mjs`). When you change the flow, change both.

Target watches: Forerunner 265 / 265S (416 / 360 px round AMOLED, touch + 5 buttons) and fenix 7X Pro / 7 Pro
(280 / 260 px round MIP, 64 colours, touch + 5 buttons), all on Connect IQ API 5.x.

## Files

| File | What it is |
| --- | --- |
| `manifest.xml` | watch-app, products fr265, fr265s, fenix7xpro, fenix7pro, fenix8solar47mm, minApiLevel 5.0.0, permissions Communications, Sensor, Fit, Positioning, FitContributor, BluetoothLowEnergy, UserProfile, SensorHistory (25.11.) |
| `monkey.jungle` | project file (default `source/` and `resources/`) |
| `resources/settings/properties.xml` | `baseUrl` (default `https://mac-mini-von-gary.tailcde074.ts.net`), `recordActivity` (off) |
| `resources/settings/settings.xml` | both editable in the Garmin Connect app (app settings) |
| `source/Flow.mc` | the state machine (= `js/watchflow.js`), the recording state `Rec`, typed JSON readers (`numOf`, `strOf`, …) |
| `source/Fields.mc` | field ids, labels, units per sport, the built-in config (= `compact(defaults(), null, NEXT_VER)`), `fieldText` (= `js/watchfields.js`) |
| `source/Sports.mc` | Strava type of a "more" sport → Garmin `Activity.SPORT_*` / `SUB_SPORT_*`, GPS or not, group name |
| `source/Draw.mc` | every screen drawn with `dc` calls, sizes as fractions of the screen (= `DRAW` in `js/watchsim.js`, `js/watchdraw.js`) |
| `source/FlowView.mc`, `source/FlowDelegate.mc` | the self-drawn screens' view and BehaviorDelegate: buttons, holds, taps (at once), swipes (one page each) to flow events; 1.14.0: no drag handling |
| `source/Nav.mc` | 1.14.0: every list screen as the firmware's own `WatchUi.CustomMenu` (one `RowItem` per row, drawn by `Draw.mc`'s row builders), `MenuDel` (`Menu2InputDelegate`: a row = `E_ITEM`, BACK = `E_BACK`), and `Nav.sync()`, which switches between the menu and `FlowView` after every input (the view stack stays one deep) |
| `source/Wheel.mc` | 1.14.2: the set screen's wheel: the firmware's own `WatchUi.Picker` (one `WheelFactory` column over `Flow.wheelVals`, title `Flow.wheelTitle`), `WheelDel` (`PickerDelegate`: accept = `E_SETVAL`, cancel = nothing); pushed by `Nav.openWheel`, popped by `Nav.wheelDone` |
| `source/Api.mc` | `Communications.makeWebRequest` client, bearer token from `Application.Storage` |
| `source/Recorder.mc` | run / ride / more: `ActivityRecording` session, GPS (`Position`), one sample a second, the activity body, segment and route following once a second, the demo feed flag |
| `source/Feed.mc` | 19.11.: segment timing (`SegFeed`) and route following (`RouteTrack`) on the watch, flat arrays of local metres (= `js/watchfeed.js`, tests: `tools/watchfeed-test.mjs`) |
| `source/RideframeApp.mc` | app: flow, queues (strength, activities), caches, routes and segments calls, heart rate, vibration, optional strength `ActivityRecording` |
| `source/Glance.mc` | glance: week points and the change against last week |
| `source/Health.mc` | 25.11.: `healthSnapshot()`: Garmin's own recovery values (body battery, recovery time, stress, resting HR, VO2max, respiration, SpO2, steps) from `UserProfile`, `ActivityMonitor` and `SensorHistory` (no sleep score: `Toybox.Complications` is not allowed for a watch-app), every read guarded; sent as `POST /api/watch/health` at the start and before each upload (= `js/watchflow.js healthBody`, tests: `tools/watchflow-test.mjs`, `tools/health-test.mjs`) |
| `source/Trainer.mc` | 23.11.: the indoor trainer as pure state machines: `TLink` (scan, connect, FTMS / Wahoo setup, latest-wins target, lost / refused) and `TRide` (target steps, seconds, NP, the upload's series) (= `js/watchtrainer.js`, tests: `tools/watchtrainer-test.mjs`) |
| `source/RouteRide.mc` | 1.15.0: the route ride on the trainer: the profile (`RouteProf`), the simulated e-bike (`RouteEb`, the watch functions of `js/ebike.js`) and the ride second by second (`RouteRide`) (= `js/watchroute.js`, tests: `tools/watchroute-test.mjs`) |
| `source/TrainerBle.mc` | 23.11.: the radio: `TLink.act` to `Toybox.BluetoothLowEnergy`, the `BleDelegate` callbacks back as `E_BLE` events (the preview's twin is the pretend KICKR `js/watchkickr.js`) |

The flow decides the screen (exactly like the preview). 1.14.0: the list screens are native menus (`Nav.mc`), the rest is
`FlowView`; `Nav.sync()` replaces whatever is shown (`switchToView`), so the view stack is always one deep. BACK on the start
list leaves the app.

## Set up on a Mac

1. Install **Visual Studio Code** (code.visualstudio.com).
2. Download the **Connect IQ SDK Manager** from developer.garmin.com/connect-iq/sdk/, open it, sign in with a Garmin
   account, download the newest SDK and the devices **Forerunner 265**, **Forerunner 265S**, **fenix 7X Pro**,
   **fenix 7 Pro** (Devices tab). If macOS blocks it, allow it under System Settings → Privacy & Security.
3. In VS Code, install the extension **Monkey C** (publisher Garmin). Then Command Palette (⇧⌘P) →
   **Monkey C: Verify Installation**.
4. Developer key, once, and keep it (the same key is needed for every update):
   Command Palette → **Monkey C: Generate a Developer Key**, save it as `~/garmin/developer_key.der`.
   Or in Terminal:
   ```sh
   mkdir -p ~/garmin && cd ~/garmin
   openssl genrsa -out developer_key.pem 4096
   openssl pkcs8 -topk8 -inform PEM -outform DER -in developer_key.pem -out developer_key.der -nocrypt
   ```
   Then VS Code Settings → Extensions → Monkey C → Developer Key Path → `~/garmin/developer_key.der`.

## Build

In VS Code open the folder `garmin/` (File → Open Folder), then Command Palette → **Monkey C: Build for Device**
→ `fr265` (and again for `fenix7xpro`). Or in Terminal (the SDK's `bin` folder on the PATH, the SDK Manager shows it):

```sh
cd garmin
monkeyc -d fr265      -f monkey.jungle -o bin/rideframe-fr265.prg      -y ~/garmin/developer_key.der
monkeyc -d fenix7xpro -f monkey.jungle -o bin/rideframe-fenix7xpro.prg -y ~/garmin/developer_key.der
```

The first build will most likely stop at type errors (the code was never compiled). Fix them one by one; if the type
checker is too strict at first, VS Code Settings → Monkey C → Type Check Level → Gradual.

**On-device tests (23.11.8).** `tests/` holds only `(:test)` code (left out of the app build): `smokeWalk` drives the flow with
random buttons, taps, swipes, drags and wheel turns plus scripted trips through the indoor trainer (a pretend FTMS trainer over
`E_BLE`) and a saved run, and draws every screen with `Draw.screen` on the watch's own fonts (it fails when TREC, PAUSE, TSUM, RSUM
or another main screen was never reached); `measureFonts` logs the fonts' height / ascent / descent and worst-case widths (to compare
with `js/watchfontdata.js`); `layoutCheck` checks the layout helpers on worst-case texts. `ZzPauseTest.mc` (1.13.2): the pause list in four modes (run, trainer free ride, trainer workout, strength: Resume, Save with its upload, Discard → Keep, Discard → Discard), BACK = lap, the tap guard, and `KeyPad` (once per press; a late hold timer keeps the short press). `ZzWheelTest.mc` (1.14.2): the set screen's wheel (`wheelSet`) and the last used numbers (`wheelStartsLast`). `ZzCueTest.mc` (1.14.5): the round cues (`cueDecide`, `cuePre`, `cueTable`, `cueCard`: the 30 / 15 ridden second by second, `cueStrength`: the rest, the marks, the setting). `ZzOneArmTest.mc` (1.14.4): the standard One-arm pull-up and One-arm push-up walked set by set (`oneArmPull`, `oneArmPush`: the hold clock and its cues, the arms alternating, the rests, the end, the summary) and their exercise list (`oneArmList`). `ZzRouteRideTest.mc` (1.15.0): the e-bike model and a 60 s ride on the numbers of `tools/watchroute-test.mjs` (`routeModel`), the gradient's bytes (`routeLink`), a whole route ride from the row Route to the summary (`routeWalk`). Run them per watch, also with the fenix 8's
font size setting at its largest:

```sh
monkeyc -d fenix8solar47mm -f monkey.jungle -o bin/test.prg -y ~/garmin/developer_key.der -t
monkeydo bin/test.prg fenix8solar47mm -t
```

**Layout.** `source/Draw.mc` and `js/watchscreens.js` are the same code; `node --test tools/watch-layout-test.mjs` checks every
screen of `js/watchscreens.js` on all five watches (fenix 8 also at font size 0.8 and 1.45) and that both files have the same
numbers function by function. A layout change goes into both. `node tools/watch-layout.mjs [scene]` prints the findings,
`node tools/watch-sheets.cjs <dir> <device> <scale>` draws contact sheets (with `GARMIN_FONTS` set: in the device fonts, which are
not in the repo).

## Run in the simulator

Command Palette → **Monkey C: Run** (pick `fr265`), or `connectiq` (opens the simulator) and then
`monkeydo bin/rideframe-fr265.prg fr265`.

- The simulator makes the web requests itself from the Mac (no phone needed), so it talks to the live host directly.
  For a local server use an HTTPS address the Mac trusts, or change `baseUrl` in Simulator → File → Edit Application Settings (VERIFY menu name).
- Pairing: on the phone (or in the browser at the host) sign in, Settings → Devices → Garmin watch → **Pair a watch**,
  then type the 6 digits on the simulated watch with UP / DOWN / START.
- Heart rate: Simulator → Simulation → Activity Data (or FIT data playback) feeds the sensor.
- No phone: Simulator → Settings → Connection Type / "BLE" off (VERIFY menu name) shows the offline queue
  ("Will send when the phone is near").
- Storage: File → Edit Persistent Storage shows `token`, `setup`, `queue`, `summary`, `cfg`, `last`, `aqueue`.

## Put it on the watch (sideload)

1. Connect the watch with its USB cable. Newer Garmins (Forerunner 265, fenix 7 Pro) use **MTP**, which macOS does not
   mount: install **OpenMTP** (or Android File Transfer) to see the watch's files. VERIFY with your watch.
2. Copy `bin/rideframe-fr265.prg` (or the fenix one) into `GARMIN/APPS/` on the watch.
3. Unplug. The app shows up in the apps / activities list as **RIDEFRAME** (a sideloaded app may only appear after the
   watch has rebuilt its app list, give it a minute).
4. For the HTTP calls the watch needs **Garmin Connect Mobile** on the paired phone (it carries the requests over
   Bluetooth). Keep the phone near and the Garmin Connect app allowed to run in the background.

## API (tools/watch-api.mjs)

- `POST /api/watch/pair` `{ code: "123456", label }` → `{ token, name, label }` (code from the phone, 10 min, one use)
- `GET /api/watch/strength/setup` → `{ v, unit: "kg", rest, last: { at, sets, n } | null, ex: [{ id, n (≤ 18), t: "w" | "bw", s: [[kg, reps], …], b }] }`
- `POST /api/watch/strength` `{ id, start (Unix s), duration (s), sets: [{ ex, kg, reps, t (s since start) }], hr: { avg, max }? }`
  → `{ ok, id, prs, dup? }`; the same `id` twice is stored once. 400 / 413 = never send it again, anything else = retry.
- `GET /api/watch/summary` → `{ pts, prev, delta, sessions, strength, streak, week }`
- All with `Authorization: Bearer <token>`; 401 = the watch was removed on the phone (pair again).
- 19.11.: `POST /api/watch/activity`, `GET /api/watch/segments`, `GET /api/watch/routes`, `GET /api/watch/route`: see
  "Activities, segments, routes" below.
- 23.11.: `POST /api/watch/workout` `{ id, n, it: [[ex, sets, reps, kg, rest], …] }` (body ≤ 8 KB, 1 to 20 items): a workout saved
  on the watch ("Save as workout?"). The same `id` replaces its items (the phone's name stays), a new `id` is added (400 at 30:
  "Up to 30 workouts. Delete one on the phone."). Stored in the account's watch config, so it shows on the phone under
  Settings → Devices → Watch screens & workouts and as **Watch workouts** on the strength page (`js/kraft.js`), and comes
  back to the watch with the next config / setup. Queued like a session (a queue entry with `tpl`); answer `{ ok, id, new }`.
- 23.11.: `POST /api/watch/activity` takes up to 8 KB now and, for the indoor trainer (`type: "VirtualRide"`), also `maxPower`, `np`,
  `kj`, `cad` and the series `s: { dt (1..600 s), pw, cad, hr, tgt }` (at most 400 values each). Stored as an indoor ride with
  power (Activities shows Avg / Max power, Cadence, the power chart from the series); a Strava twin is merged, not doubled.

## Step 2: start menu, run / ride / more, workouts (18.11., ported to Monkey C, see "Port status" below)

Set up on the phone (Settings → Devices → **Watch screens & workouts**, `js/watchcfg.js`), kept per account in
`users/<id>/watch.json`, tried out in `watch.html` (it loads the signed-in account's config, else the defaults).
The tables (fields, defaults, top 20, "more" sports, limits) are in `js/watchfields.js`; the flow additions in
`js/watchflow.js` (tests: `tools/watchflow-test.mjs`). Port both like `Flow.mc`, one function per function.

API:

- `GET /api/watch/config` (watch token) → the compact form to keep in `Application.Storage` (`cfg`):
  `{ v: 1, run: { p: [["pace", "dist", "time", "hr"], …], map, seg, lap, pause, vib }, ride: { … }, other: { p: [[…]] },
  more: [["Basketball", "Basketball"], …], w: [{ id, n, it: [[ex, sets, reps, kg, rest], …] }], at }` (flags 0 / 1, at = Unix s).
  Up to 4 pages per sport, 1 to 4 field ids per page (field ids per sport in `FIELDS`), up to 40 more sports, 30 workouts × 20 items.
  1.13.0: the watch asks `GET /api/watch/config?v=1.13.1` (`RF_VERSION`); from `LAY_VER` on the server sends the screens as they are
  (`compact(cfg, null, ver)`): up to 8 pages of 1 to 6 fields (6 = rows 1 + 2 + 2 + 1, `Draw.gridPage`), a graphic alone
  (`widgetPage`), the map screen as `["map"]` (with a route the route page, else the track so far: `trackPage`, the track from the
  samples' x / y, at most `TRK_MAX` points), `other` with `map` / `vib`, `swim` (kept; no swim recording on the watch yet). A cached
  1.12.1 config (no `["map"]` page, `map: 1`) still works: its route page comes last while a route is loaded.
- `GET /api/watch/strength/setup` also brings `workouts` (the same `w`), `top` (the standard exercise ids, 21 with plank) and `recent`
  (ids done in the last 90 days, newest first, up to 8); every id in them is described in `ex`. 1.14.3: an exercise outside the
  watch's group table carries `g` (Legs, Shoulders, Back, Chest, Arms or Core) when it has one. Plank comes as `t: "time"`:
  its `reps` are seconds (stored as seconds in the strength record).
- Phone only (login token): `GET /api/watch/config` → `{ config, at, stored }`, `PUT /api/watch/config` (strict check, 400 with
  the reason, 413 over 64 KB).

Flow additions (`SCR`): `HOME` (start menu: Run, Ride, Strength, More, the last used on top, week points) → `READY` (GPS ready,
START) → `REC` (data pages from `cfg`, then the fixed route page when `map` is on and a route is loaded; UP / DOWN = page,
START = pause, BACK = lap, or first closes the segment popup) ⇄ `PAUSE` → `RSUM`. `PAUSE` (1.13.2) is one list in every
mode (run, ride, more, the trainer, strength: START on the rest or the menu's Pause; its clock and a running rest stop):
**Resume** (selected) / **Save** / **Discard**, the title the sport and the time. Save saves at once (the summary); Discard asks
once on the same screen (**Keep** selected / Discard). No hold to finish. See the key table below. `MORE` lists
`cfg.more`, its sports record one fixed page. Strength (23.11.): `HOME` → `START` → `SMODE` (one list: 1.14.0 **Free session**, **Exercises** (selected), then the saved workouts; skipped when there are none) →
`PICK` (a workout's exercises first with "1/4 sets", then the rest: recent, top 21, the others) ⇄ `SET` → `REST` → `SET` ….
`SET`: START on kg goes to reps, START on reps logs; the DONE pill (touch) logs at once; START held 0.7 s (`startHold`)
switches kg / reps; a tap on a value focuses it. BACK in `SET` / `REST` → `PICK` (the exercise just done selected); BACK in
`PICK` → `END` (Keep training / Finish & save / Discard, Discard asks again) when sets are logged, else back to `SMODE`.
Finish → `SUM` (paged: totals with avg / max heart rate, then one page per exercise) → `SAVEQ` "Save as workout?" (Update
<name> / Save as new / No; not asked when a saved workout was done exactly as planned) → `HOME`. 1.14.0: the lists are the
firmware's own menus on the watch (they scroll like Garmin's); the preview moves them row by row (`scroll`).
**Keys and gestures while recording (1.13.2).** A key with no hold meaning on the screen acts when it goes down (START
everywhere but `SET`; BACK on `REC`, `TREC`, `PAUSE`); the others on the release; a hold only counts when its timer came on time
(`KeyPad` in `FlowDelegate.mc`, `keyDown` / `keyTimer` / `keyUp` in `js/watchflow.js`), so a short press is never lost.

| Screen | START | BACK | BACK held | UP / DOWN | UP / DOWN held | tap | swipe up / down |
|---|---|---|---|---|---|---|---|
| `REC` (run, ride, more) | pause list | lap (first closes the fuel banner / segment popup) | nothing | page | page | closes the banner / popup (else nothing) | page (1.13.6: also left = next, right = before) |
| `TREC` (trainer) | pause list | nothing (no laps by key; 1.14.0: a workout laps by itself at every step boundary) | nothing | page | + / − 5 W (a workout: its offset) | 1.14.0: the watt page (page 2): −5 / +5 / −1 / +1 by quadrant; SKIP page: the SKIP pill; other pages (the first too): nothing | page (also left = next, right = before) |
| `REST` (strength) | pause list | exercise list | menu (Pause in it) | rest + / − 15 s | – | skips the rest | – |
| `SET` (strength) | kg → reps → logged | exercise list | menu | value | value fast | DONE / a value | – |
| `PAUSE` list | the row | Resume | nothing | row | row | the row (dropped within 600 ms of the screen opening / changing) | rows |
| `PAUSE` confirm | the row | Keep | nothing | row | row | the row (the same 600 ms guard) | rows |

**One way to operate (1.13.3, `tools/watch-design.cjs` → `8_concept.png`).** START confirms or stops, BACK goes back (a lap while
recording), UP / DOWN move or page, touch is optional. Where the screens still differ: `TREC` changes the watts only with UP / DOWN
held (5 W) or (1.14.0) the watt dial's four quarters, BACK does nothing there and the SKIP pill is touch only; `SET` switches kg ↔ reps with START held; the
strength menu (Undo last set, Skip exercise, Change exercise) opens with BACK held or a swipe; on `REST` only a tap skips the rest
(buttons: BACK, exercise list); the summaries take a tap differently (`TSUM`: next page, `SUM` / `RSUM`: done).
**Frame caches (1.13.3, `Draw.mc` `gFm`, `gPf`, `gMx`, `gPs`, `cacheFor`; `js/watchscreens.js` `FM`, `PF`, `MX`, `LC.ps`).** The font
metrics, the fitted texts and the value / column choices (keyed by the value's shape: digits as 0) are kept between frames and emptied
on another screen width or font size; once warm the recording pages call no font metric and 2 to 13 text widths a frame
(`tools/watch-perf.mjs`, `garmin/tests/ZzPerfTest.mc`: a PERF line for every screen type).

Events: `sample` `{ dt, v, hr, pw, cad, up }` once a second from Position / Sensor (auto pause, NP; `v` is `Activity.Info.currentSpeed`, `Recorder.tick`),
`seg` `{ k: "warn" | "live" | "end" | "none", name, len, eta, done, delta, need, time, pr, ref }` for the segment popup (result 5 s).
Outputs: cues `start`, `stop`, `lap`, `seg` (suppressed while recording with `vib: 0`), `out` `saveAct` (save the activity),
`routes` / `route` (19.11., the Route choice; answered with `setRoutes` / `setRoute`).

**Crash guard (1.13.4, `RideframeApp.guard`).** Every entry point the system calls runs in one shallow `try`: the timer (`onTick`,
and inside it the flow's tick and the sample apart), `input`, `onSensor`, `bleEv` and the `TrainerBle` callbacks, `Recorder.onPosition`,
every web answer (`Api.onResponse` around the handler; the next request goes either way), the delegate's keys / taps / swipes /
drags and `FlowView.onUpdate` (a frame that throws draws the ride's time and "ERR" instead). An exception is printed, counted and kept
as the last error: `flow.err` (the first row of the start screen's menu: its Menu row (1.13.6), BACK held or a swipe left, `Error: <entry>: <message> @<ride time> #<n>`; START on it clears it, out
`errClr` / `O_ERRCLR` deletes it) and Storage `err` `{ e, v, t, n, at }` (at most every 10 s). The app never exits and never stops
the recording for it. The next health snapshot (`POST /api/watch/health`, before an upload) carries it as `err`; the server drops
keys it does not know, so it needs a change to keep it (see below). Only `Lang.Exception` can be caught: the VM's own errors (null
reference, unexpected type, array index, out of memory, stack overflow, watchdog) end the app whatever the `try`. For those, Storage
`crumb` `{ t, at, v, scr, mem, free, stop? }` is written every `CRUMB_S` (30) s while a ride records and deleted when it ends;
`onStop` adds `stop`. Found at the next start, it becomes the last error: `closed @29:58 mem …` (the system closed the app, `onStop`
ran) or `crash? @29:58 mem …` (it did not).

## Port status (step 2)

Ported from `js/watchflow.js` / `js/watchfields.js` / `js/watchsim.js` / `js/watchdraw.js`, same screens, events and numbers:

- **Start menu** (`S_HOME`): Run, Ride, Strength, More, the last used on top (`last` in Storage), week points and the
  change against last week from `/api/watch/summary`. BACK leaves the app. **More** (`S_MORE`) lists `cfg.more` with
  the group name under the selected row.
- **Config**: `GET /api/watch/config` after pairing and at every app start while `DeviceSettings.phoneConnected`, cached
  as `cfg` in Storage; until then (or when the cache is unusable) `Fields.defaultCfg()`, identical to
  `compact(defaults(), null, NEXT_VER)` in `js/watchfields.js` (tools/watchoutdoor-test.mjs compares them). A new config changes the pages only while nothing records.
- **Run, Ride, More sports**: READY (GPS state for outdoor sports, heart rate for indoor ones, START) → REC → PAUSE
  (Resume / Save / Discard, Discard asks once) → RSUM. Data pages from the config with the 1 to 4 field layouts of `js/watchdraw.js`, UP /
  DOWN (and swipe up / down) switch pages, START pauses, BACK = manual lap, BACK held = nothing while recording.
  A lap shows the 5 s banner (or the lap page) and vibrates. 1.13.4: no auto lap in any sport (the "lap" flag is gone from the
  defaults, config v2 and the configurator; an older config's `"lap"` / `"autoLap"` still loads and is ignored). Auto pause (run / ride,
  when switched on) pauses below `PAUSE_MS` (0.7 m/s) at once and resumes only after `RESUME_N` (3) samples in a row at `RESUME_MS`
  (1.5 m/s) or more (`Flow.autoPause`, js `autoPause`): an arm swing at a light no longer resumes it. `Recorder.mc` keeps an
  `ActivityRecording` session in step: started on START, stopped while paused or auto paused, `addLap()` per flow lap (1.13.4: a lap
  taken while the session is stopped is added when it records again; start / stop / lap in a try), `save()` on Save (a normal Garmin activity,
  synced by Garmin Connect), `discard()` on Discard. Sport / sub sport per type in `Sports.mc` (generic fallback).
  Once a second (on the 200 ms timer) one `sample` from `Activity.getActivityInfo()`: speed, heart rate, cadence,
  power, ascent (delta of `totalAscent`), distance (delta of `elapsedDistance`, `dd`) and calories (`calories`); the
  last two replace the JS estimates when the watch has them. Nothing per second is kept in a growing list: 3 s power
  and the NP window are rings, laps are a count.
- **Strength** (23.11. rework, = `js/watchflow.js`): START → `S_SMODE` (Exercises + the workouts, only when there are
  workouts) → `S_PICK` → `S_SET` / `S_REST` with heart rate and clock on both; BACK → `S_PICK` → `S_END`; Finish → paged
  `S_SUM` → `S_SAVEQ` (`saveTpl` queues `{ id: "t…", tpl }`, `RideframeApp.push` sends it to `Api.workout`, `O_TPL` keeps
  setup and cfg). The rest screen shows the last 3 sets of the exercise and NEXT (the next set, or the next exercise of
  the workout). A workout set may also be left for a free exercise and picked up again from the list. Events `E_SCROLL`,
  `E_DONE`, `E_START_HOLD`. Front squat (`frontsquat`) is in the top list and the phone catalogue.
- **Timed exercises** (`t: "time"`, reps are seconds): watch only (the preview has no clock for it): the first START
  starts the hold clock (counts up, "of 1:00" below) with a short vibration (`C_START`), a triple vibration at the planned time
  (`C_HOLD`; the clock runs on), the second START logs the seconds held; BACK while it runs cancels it. 1.14.4: on its workout row a
  timed exercise always aims at the row's seconds (`prefillOf`), so a hold logged a little late does not raise the next target.
- **Route page and segment popup**: drawing and state (`Flow.setRoute`, `E_SEG` events, `Draw.routePage`,
  `Draw.segScreen`) like the preview, fed since 19.11. by the watch itself (see below). `DEMO_FEED` in `Recorder.mc`
  (`false`): set it `true` in the simulator without a phone to get the demo routes (Riverside 8k chosen) and a demo
  segment 30 s into a run or ride; it turns the real segment and route following off.
- **Colours**: AMOLED (fr265) black with the RIDEFRAME sport colours; MIP (fenix) only 64-colour palette colours,
  white field labels, light grey (not dark grey) far list rows (`Palette` in `Draw.mc`).
- **Touch** (every device with `DeviceSettings.isTouchScreen`, fenix 8 Solar included; 23.11.): taps on list rows (4 rows, each
  tap zone at least 0.17 S = 44 px high on 260 px), the DONE pill, kg / reps; lists follow the finger (`onDrag`); swipes as in the preview.

Not ported on purpose: the preview's panel, demo data, keyboard. `js/watchflow.js` is unchanged (its comment in
`setConfig` says a running recording keeps its pages; the JS does not do that, the watch does).

## Activities, segments, routes (19.11.)

Server: `tools/watch-feed.mjs` (tests: `tools/watch-feed-test.mjs`), wired in `tools/watch-api.mjs`. Watch: `Api.mc`,
`RideframeApp.mc`, `Recorder.mc`, `Feed.mc`. Preview: `js/watchsim.js` (Route choice), `js/watchfeed.js` (the tested twin
of `Feed.mc`). All watch calls with the bearer token; 401 = pair again; each limited per watch (429 = later).

**Activity upload.** At Save `Recorder.activityBody()` builds the body, `RideframeApp.queueAct()` puts it into Storage
`aqueue` (at most 10, oldest first) and sends it like the strength queue: at app start, after Save, and every 30 s while
something waits. 200 (also `dup` / `merged`) and 400 / 413 drop it, anything else keeps it.

```
POST /api/watch/activity            Authorization: Bearer <watch token>, body at most 4 KB, only these keys
{ "id": "3fa2c91b6744e0a1",          6-40 chars [A-Za-z0-9_-], the same id twice = stored once
  "type": "Run" | "Ride" | "<Strava type of a more sport, e.g. Hike>",
  "start": 1763450000,               Unix seconds, within the last 60 days
  "duration": 3720,                  s, start to Save
  "moving": 3540,                    s, the timer (pauses and auto pauses excluded), at most duration + 60
  "dist": 10230, "climb": 84,        m
  "hr": 151, "maxHr": 178,           bpm, 0 = no sensor
  "kcal": 712,
  "power": 221,                      W, optional (rides)
  "laps": 11,                        optional, a count (stored as nLaps)
  "wk": "30/15, 3 x 13",             1.14.0, trainer workouts only: the title (60)
  "wid": "c_30_15_3x13",             1.14.0: the workout's id ([A-Za-z0-9_-], 1 to 64; left out otherwise)
  "st": [[0, 480, 480, 144, 2, 151, 128, 88, "Warm-up"], …] }
                                     1.14.0: one row per planned step, in order: [at, t, d, w, k, aw, ahr, acad, label?]
                                     at = ride second it started (the series' clock, pauses not counted; -1 never ridden),
                                     t = seconds ridden (a skipped step: as ridden, may be 0), d = planned s, w = target W held
                                     (time-weighted, with the offsets), k = 0 rest / 1 work / 2 warm-up / 3 cool-down, aw / ahr /
                                     acad = averages measured in it (0 unknown), label (24, optional). Under 6000 characters
                                     (ST_JSON): the labels go first, then st (wk / wid stay). Checked by tools/watch-feed.mjs
                                     validateAct on the branch strava-workout (not on this branch yet).
→ { "ok": true, "id": "watch-…", "dup"?: true, "merged"?: true }
```

Stored as a ride record `users/<id>/rides/watch-<id>.json` (`source: 'watch'`), synced to the phone like any ride.
Dedupe with the Strava import, both orders (same family, start ± 2 min, duration ± 5 %): Strava first → the watch numbers
go into the Strava ride (`merged: true`, `watch: <id>`); watch first → the import links the Strava activity to the watch
ride (`js/actimport.js` `mergeAct`), and the feed / profile / summary show one entry (`collapse`). Strength the same way:
a Strava `WeightTraining` within 2 min links to the `kraft/watch-<id>` session (`linkStrength`).

**Segments near the watch.** At the start of a run / ride (with `seg` on, a GPS fix, the phone connected) and again every
3 km recorded, never while a segment is timed; a failed call is tried again after 60 s.

```
GET /api/watch/segments?lat=47.37000&lon=8.54000&type=run|ride
→ { "segs": [{ "id", "n" (name, ≤ 24), "len" (m), "pr" (s, 0 = none), "kom" (s, 0 = none),
               "p": [[lat, lon], …] (≤ 40 points, 5 decimals) }], "strava": true }      at most 8, nearest first, < 8 KB
→ { "segs": [], "strava": false }    the account has no Strava link (tools/strava-owner.mjs)
```

Cached per watch by rounded position (2 decimals) and type for 5 min. Timed on the watch by `Feed.mc` `SegFeed` (rules
in its header): warning within 300 m (or under 45 s away) when closing in and heading at the start or along the first
leg, start within 25 m, progress on the nearest point in a forward window, finish within 25 m of the end, lost after more
than 60 m off for more than 10 s. Live delta = elapsed - reference × progress, needed speed = `js/navroute.js needSpeed`
(0 = out of reach: "PR out of reach"); the reference is the PR, else the KOM ("ref"), else none (the time runs).

**Routes.** Sent from the phone: Outdoor → Routes sheet → **Send to watch** per route (signed in only), stored per account
(`users/<id>/watch-routes.json`, at most 20, a simplified copy of at most 500 points). The ready screen of a run / ride
has a **Route** line: UP / DOWN or a tap opens the list (None, then the routes with length and climb).

```
phone (X-RF-Token): GET /api/watch/routes, PUT /api/watch/routes/<id> { name, pts: [[lat, lon, ele?]] } (409 = 20 already),
                    DELETE /api/watch/routes/<id>, GET /api/watch/route?id= (the preview without a watch)
watch:  GET /api/watch/routes → { "routes": [{ "id", "name" (≤ 24), "dist" (m), "climb" (m) }] }
        GET /api/watch/route?id=<id> → { "id", "name", "dist", "climb", "p": [[lat, lon], …] (≤ 200, 5 decimals),
                                         "turns": [[at (m), "L" | "R" | "U"], …] (≤ 80) }      < 12 KB
```

`Feed.mc` `RouteTrack` follows it: on the route within 40 m (ahead first, so out and back works), off after 8 s further
away ("OFF ROUTE, 120 m away" instead of the next turn), metres along for the distance left and the next turn, the real
position as the dot. The route page draws the flat `u` / `v` points of `RouteTrack.face` (one scale, north up).

## Indoor trainer (23.11.)

ERG rides on the watch against a smart trainer (the owner's Wahoo KICKR Core 2), like the Wahoo app's ERG page. The flow is
in `js/watchtrainer.js` + `js/watchflow.js` (tested, `tools/watchtrainer-test.mjs`) and ported to `Trainer.mc` + `Flow.mc`; the
preview (`watch.html`) runs it against a pretend KICKR (`js/watchkickr.js`, panel: "in range", "Another app controls the trainer").

**Use.** Home → **Indoor trainer** (5th entry, after Ride). 1.14.1: the choice comes first (Free ride or a workout, see "1.14.1" below),
then the trainer step. The watch searches (FTMS trainers first, then power-only devices
with Cycling Power and a name); a tap or START connects; the trainer used last connects by itself. States: Searching,
Connecting, Connected (ERG ready, or "Power only, no ERG"), **Refuses control** (another app has it: close it, or ride without
ERG), **Lost · reconnecting** (keeps trying the whole ride, the target is sent again when it is back). START rides:
page 1 a free ride: the target big (start = the last target, default 100 W, 30 to 1000 W), power, cadence, heart rate and
the time; page 1 in a workout (1.14.0, `trNow`): the step counting down on the bezel, the reps as segments, SET / REP, the time
left big, watts ridden / target, heart rate, cadence, what comes next. Page 2 (1.14.0, fixed, the config cannot remove it): the
watt page, a dial: the screen is four quarters (−5 top left, +5 top right, −1 bottom left, +1 bottom right; the only touch control
of the watts; orange for the second one was pressed) around an ink disc with the watts ridden and TARGET. UP / DOWN held = ± 5 W on any page. START =
pause (the clock stops, the trainer goes to 30 W) and the pause list (Resume / Save / Discard). UP / DOWN and swipe up / down =
the pages. BACK does nothing (1.13.2: the ride menu is gone; the watts change only on the target page). Save: the summary (time, avg / max power, kJ, cadence,
avg / max heart rate), the trainer is let go (the laptop can take it).

**Recording.** `Recorder.openTrainer`: a native `ActivityRecording` session, `SPORT_CYCLING` / `SUB_SPORT_INDOOR_CYCLING`,
heart rate from the watch as always, power (`UINT16`, `:nativeNum => 7`), cadence (`UINT8`, `:nativeNum => 4`) and the ERG
target (`target_power`, a plain developer field) through `FitContributor`, once a second. Limits: Connect IQ cannot pair the
trainer as a watch sensor, so the watch's own power / cadence fields stay empty; whether Garmin Connect treats the native-number
fields as its own power and cadence is not confirmed (VERIFY; otherwise they show as the app's charts). No speed or distance
is recorded. RIDEFRAME gets the ride from the watch itself (`POST /api/watch/activity`, `VirtualRide`, avg / max / NP power,
kJ, cadence, the series every 10 s, at most 240 values, halved when full), not from the FIT file.

**BLE design** (`TrainerBle.mc`, one GATT operation at a time):
- Profiles, registered one after the other (a second `registerProfile` before the first answered fails on some watches):
  FTMS `0x1826` with Indoor Bike Data `0x2AD2` and Control Point `0x2AD9`; Cycling Power `0x1818` with `0x2A63` and the
  Wahoo control `a026e005-0a7d-4ab3-97fa-f1500f9feb8b`. Each carries the CCCD. 2 of the 3 allowed profiles.
- Scan (`setScanState`, `onScanResults`): a trainer needs a name and `0x1826` or `0x1818` among its service UUIDs. Connect:
  `pairDevice(ScanResult)` (the `ScanResult` of this scan, it cannot be stored), then `onConnectedStateChanged`.
- FTMS setup: notify on `0x2AD2` (`01 00`), indicate on `0x2AD9` (`02 00`), write `0x00` (request control), `0x07` (start),
  then `0x05` + watts (LE). The answer `0x80 op result`: `0x01` ok, anything else (`0x05` not permitted) = **Refuses control**,
  asked again every 5 s. No indication within 3 s after the setup = taken as control (VERIFY on the KICKR Core 2).
  Wahoo fallback: unlock `0x20 0xEE 0xFC`, ERG `0x42` + watts. A power meter without control is only read.
- Latest wins: a target is never queued; when the line is free and the trainer does not have the newest target, exactly
  one write goes out. Every write is with response; its `onCharacteristicWrite` / `onDescriptorWrite` frees the line (or 3 s).
- Lost: the watch may reconnect by itself; if not within 15 s, unpair and pair again from a new scan, the whole ride.
- Never two controllers: the watch does not fight for the trainer, it shows that another app has it (laptop, Zwift, Wahoo app).

**Monkey C API used** (level from the API docs): `Toybox.BluetoothLowEnergy` 3.1.0 (`registerProfile`, `setScanState`,
`pairDevice`, `unpairDevice`, `setDelegate`, `cccdUuid`, `stringToUuid`, `BleDelegate.onScanResults` / `onConnectedStateChanged`
/ `onCharacteristicChanged` / `onCharacteristicWrite` / `onDescriptorWrite` / `onProfileRegister`, `Characteristic.requestWrite`
with `:writeType`, `Descriptor.requestWrite`, `ScanResult.getDeviceName` / `getServiceUuids` / `getRssi`, `Device.getService`,
`Service.getCharacteristic`, `Characteristic.getDescriptor`); `ActivityRecording.Session.createField` with `:nativeNum`
(`FitContributor`, 1.3.0; `:nativeNum` per the Session page); `Activity.SUB_SPORT_INDOOR_CYCLING`. All are below the
manifest's `minApiLevel` 5.0.0.

Sources:
- API: [BluetoothLowEnergy](https://developer.garmin.com/connect-iq/api-docs/Toybox/BluetoothLowEnergy.html) (profiles: "the
  current limit is 3"; `pairDevice` "does not persist across application instances"),
  [BleDelegate](https://developer.garmin.com/connect-iq/api-docs/Toybox/BluetoothLowEnergy/BleDelegate.html),
  [Characteristic](https://developer.garmin.com/connect-iq/api-docs/Toybox/BluetoothLowEnergy/Characteristic.html) (more than
  20 bytes: `InvalidRequestException`), [ScanResult](https://developer.garmin.com/connect-iq/api-docs/Toybox/BluetoothLowEnergy/ScanResult.html),
  [Device](https://developer.garmin.com/connect-iq/api-docs/Toybox/BluetoothLowEnergy/Device.html),
  [ActivityRecording.Session](https://developer.garmin.com/connect-iq/api-docs/Toybox/ActivityRecording/Session.html) (`createField`, `:nativeNum`).
- One operation at a time ("Operation already in progress"):
  [258434](https://forums.garmin.com/developer/connect-iq/f/discussion/258434/how-to-do-multiple-successive-btle-characteristic-requestwrite),
  [406309](https://forums.garmin.com/developer/connect-iq/f/discussion/406309/can-t-write-ble-second-message-on-a-edge-530).
- FTMS notifications that did not arrive: [282112](https://forums.garmin.com/developer/connect-iq/f/discussion/282112/ble-notification-not-appearing-for-ftms-ble).
- `onProfileRegister` status 2 on back-to-back registrations:
  [bug report](https://forums.garmin.com/developer/connect-iq/i/bug-reports/vivoactive-4-bledelegate-onprofileregister-returns-status-value-2-on-every-2nd-and-3rd-registerprofile).
- `onConnectedStateChanged` not called when the device is paired to the phone:
  [332580](https://forums.garmin.com/developer/connect-iq/f/discussion/332580/onconnectedstatechanged-is-never-called-after-a-ble-pairing-request).
- A `ScanResult` cannot be kept in Storage: [281789](https://forums.garmin.com/developer/connect-iq/f/discussion/281789/ble-register-and-limit-connections/1353034).
- FTMS client ideas: [206704](https://forums.garmin.com/developer/connect-iq/f/app-ideas/206704/developing-a-ciq-ble-client-for-treadmill-and-fitness-equipment/971778);
  an app doing FTMS ERG with native FIT fields on the fenix 8 (author: simulator-tested):
  [445299](https://forums.garmin.com/developer/connect-iq/f/showcase/445299/free-garmin-indoor-workout-app-structured-bike-and-run-workouts-with-smart-trainer-support).

## Permissions (manifest.xml)

| Permission | For |
| --- | --- |
| `Communications` | `makeWebRequest` through Garmin Connect Mobile (pair, setup, summary, config, strength and activity upload, segments, routes) |
| `Sensor` | heart rate between sets (`Sensor.enableSensorEvents`) |
| `Fit` | `ActivityRecording`: run / ride / more as Garmin activities, the optional strength activity |
| `Positioning` | GPS for outdoor recordings (`Position.enableLocationEvents`), segment timing and route following |
| `FitContributor` | 23.11.: the trainer's power, cadence and ERG target in the indoor ride's FIT file (`Session.createField`) |
| `BluetoothLowEnergy` | 23.11.: the indoor trainer (FTMS / Wahoo) over `Toybox.BluetoothLowEnergy` |
| `UserProfile` | 25.11.: resting heart rate and VO2max for the recovery snapshot (`Health.mc`) |
| `SensorHistory` | 25.11.: the newest body battery sample (`getBodyBatteryHistory`) |

## Memory

The public device list (developer.garmin.com/connect-iq/compatible-devices) gives API 5.2 for all four watches but
no memory limits. They are in the SDK: `~/Library/Application Support/Garmin/ConnectIQ/Devices/<fr265|fr265s|fenix7pro|fenix7xpro>/compiler.json`
(`appTypes` → `watchApp` / `glance` → `memoryLimit`); the simulator shows the use under File → View Memory. Fill in:

| Device | watch-app | glance |
| --- | --- | --- |
| fr265 / fr265s | ? | ? |
| fenix7pro / fenix7xpro | ? | ? |

What the app keeps: the strength setup (< 8 KB from the server), the config (up to ~48 KB of JSON at the limits: 30
workouts × 20 items, usually a few KB), the queue, one `Rec` with two small rings. Look at the peak in View Memory with
a full config; if it is tight, keep `w` (workouts) out of `cfg` (the setup brings them too). Recorder code is outside
the `(:glance)` app class so the glance does not load it. 19.11.: segments (8 × 40 points) and the route (200 points) are
kept as flat `Array<Float>` (x, y, metres along; the route also u, v), about 3 000 numbers at most; no per-second lists.
The JSON answers (< 8 KB, < 12 KB) are dropped after they are turned into these arrays.

## VERIFY items (55 + 1.14.2: Wheel.mc 3, Nav.mc 2, ZzWheelTest 1 + 1.14.4: Flow.mc 1, ZzOneArmTest 1 + 1.14.5: RideframeApp.mc 2, Flow.mc 1 + 1.15.0: Trainer.mc 1, Api.mc 1, Recorder.mc 1, Draw.mc 1 + 1.15.1: Trainer.mc 1)

`grep -rn VERIFY source manifest.xml resources`

- **Recorder.mc** (8): `createSession` takes `Activity.SPORT_*` / `SUB_SPORT_*` (and the API 4.1.6 constants in
  Sports.mc); `Position.Info.accuracy` is a `Position.Quality`; `Activity.Info.currentCadence` on a run is steps per minute;
  `Position.Location.toDegrees()` gives Doubles; `Position.Info.heading` is radians from north; 23.11.: FitContributor fields
  with `:nativeNum` 7 / 4 count as power / cadence in Garmin Connect (2×); `SUB_SPORT_INDOOR_CYCLING`.
- **Trainer.mc** (3): an FTMS trainer that does not indicate the control request is taken as controlled after 3 s; the watch
  reconnects a paired trainer by itself after a drop; `Math.pow` result type.
- **TrainerBle.mc** (5): the `registerProfile` dictionary keys; scanning before the profiles are registered; `onConnectedStateChanged`
  after `pairDevice`; the KICKR's name in the scan response; `Device.equals`.
- **Feed.mc** (1): the `d` suffix for Double literals.
- **Sports.mc** (1): run sub sport `SUB_SPORT_STREET` or `SUB_SPORT_GENERIC` (what the watch's Run app writes).
- **Fields.mc** (1): `Math.pow` result type for NP.
- **Draw.mc** (14): 1.13.3: `StringUtil.charArrayToString` / `Char.toNumber` in `shape` (the cache keys; the digits one width in every font); a Dictionary keyed by the font enum (`gFm`); `isTouchScreen` is true on the fenix 8 (23.11.); the rest screen's clock font and its three XTINY set rows
  fit on 260 px (23.11., 2×); `requiresBurnInProtection` tells AMOLED from MIP; `Gregorian.info(...).day_of_week` is a String with
  `FORMAT_MEDIUM`; the glyphs of `FONT_NUMBER_*` (digits, `:`, `.`, `-`; anything else uses text fonts) (2×); "PR"
  in `FONT_LARGE` may look small; the unit's vertical place next to a number; the two XTINY lines on the ready screen
  (data pages, route) do not touch.
- **Api.mc** (3): device label; JSON body / GET without body / negative codes in `makeWebRequest`; a query string in
  the URL of a GET with null params.
- **FlowDelegate.mc** (4): returning true from `onKeyPressed` / `onKeyReleased` stops onSelect / onBack / onNextPage;
  1.13.2: `onKeyPressed` always comes before its `onKeyReleased`; the START key is `KEY_ENTER` on the fenix 8; 23.11.: START held (`KEY_ENTER`) reaches the app; `onDrag` / `DragEvent` (API 3.3.0) on the fenix 8.
- **RideframeApp.mc** (8): pause / resume of the strength `ActivityRecording`; `(:glance)` on the app class; what onStart may do in the glance; the system closing the app
  mid-workout; the size limit of one Storage value (queue); which exception a too large value throws (`store`, `saveActs`);
  sets as laps in the native strength activity.
- **Glance.mc** (2): Storage readable in the glance; glance colours.
- **Wheel.mc** (3, 1.14.2): the firmware places a `WatchUi.Text` from `getDrawable` in its row (centred by the layout constants) and the
  fonts fit; the `:title` Text sits in the title area and 16 characters of XTINY fit; `onAccept`'s values are the columns' `getValue`.
- **Nav.mc** (1.14.2, 2 more): `pushView` from `onTap` shows the Picker at once; whether the firmware sends an accept right after the opening tap.
- **Flow.mc** (1, 1.14.4): `C_HOLD` (the hold's triple vibration) is felt mid-hold and comes 9 to 10 s after the START of a 10 s hold.
- **RideframeApp.mc** (2, 1.14.5): `Attention.playTone({ :toneProfile, :repeatCount })` with `ToneProfile(Hz, ms)` (API 3.1.0); whether the tones
  reach paired Bluetooth headphones or only the watch's speaker.
- **Flow.mc** (1, 1.14.5, `cueVibe`): the 40 ms tick and the 50 % soft pulse are felt while riding and told from the strong double.
- **tests/ZzOneArmTest.mc** (1, 1.14.4): the casts of the plan's entries (`x[1] as Float`) pass the type checker.
- **manifest.xml** (1): product ids.
- **resources/drawables/drawables.xml** (1): launcher icon size.

Most likely to fail the build, in order: the `Activity.SPORT_*` / `SUB_SPORT_*` enum return types in `Sports.mc` and
the API 4.1.6 constants; null narrowing of `Rec or Null` / `Dictionary or Null` members (all are copied to a local and
checked with a plain `if` first); `Math.pow(...) as Float`; `try { } catch (e) { }` in `store`; `String.substring`
returning `String or Null` (cast with `as String`). 19.11. (`Feed.mc`): Double literals (`6371008.8d`) and Double / Float
mixing in `Proj` (untyped members on purpose); `Array` elements cast with `as Float` / `as Number` from `fdNearest`'s
`[index, distance, along]`; `Lang.Object.toString()` on a segment id that comes as a Number; the same local name (`s`, `o`,
`rf`) in sibling blocks of `SegFeed.step`.

## Simulator test script (step 2, 19.11. additions in 10 to 13)

Build for `fr265` and again for `fenix7xpro`, run, pair (or put a `token` into File → Edit Persistent Storage).

1. **Start menu**: Run, Ride, Strength, More with the week points at the bottom; UP / DOWN wrap, a tap on a row opens
   it; BACK leaves. Restart: the sport used last is on top.
2. **Config**: Settings → Connection Type / "BLE" off → start: the defaults (run 2 pages, ride 2 pages). Back on → the
   account's config (change a page on the phone, restart the app). File → Edit Persistent Storage shows `cfg`.
3. **Run**: Simulation → Activity Data (or File → playback of a FIT / GPX file of a run): READY shows "GPS search",
   then "GPS ready" with a fix (Simulation → Set Position / GPS quality if the menu has it). START: the page with pace,
   distance, time, heart rate; UP / DOWN and swipe up / down: page 2; BACK: lap banner "LAP 1" for 5 s with a long
   vibration; after 1 km of playback: no lap (1.13.4: no auto lap). START: the pause list (Resume / Save / Discard); START resumes; START, DOWN, START (Save): SAVED with time, km,
   pace, kcal; the simulator writes the FIT file of the saved activity (check where on the Mac).
4. **Ride**: as 3 with a ride FIT file (power, cadence): auto pause shows "AUTO PAUSE" and the ring turns dim while the
   playback stands still, and it stays paused through a 1 to 2 s speed blip (1.13.4); no lap at 5 km; the summary shows km/h and AVG W. Discard: back on the start menu, nothing saved.
5. **More**: More → Yoga (indoor: heart rate, no GPS) and Hike (GPS): one page heart rate, time, clock, calories;
   Save: the summary shows KCAL and LAPS, the activity's sport is Training / Yoga and Hiking.
6. **Strength, workout**: needs a workout set up on the phone. Strength → START → the workout (second row): "SET 1 OF 3"
   with the planned kg / reps; START, START (or DONE) → rest with the planned rest, the sets so far and NEXT; BACK → the
   workout's exercise list ("1/3 sets"); BACK → Keep training / Finish & save / Discard. Done as planned: no "Save as
   workout?"; one set more or less, or Skip exercise (menu, BACK held): "Update <name> / Save as new / No". A plank in the workout: START starts the clock, a vibration at the planned
   seconds, START logs them.
7. **Strength, free**: Exercises → the list starts with the recent exercises, then the standard 21 (Front squat after
   Squat); Finish → the summary pages (UP / DOWN) → "Save as workout?" → Save: the phone shows it; the session uploads
   as before (Settings → Connection Type off: "Will send when the phone is near", on again: SAVED).
8. **Route page / segment, demo** (only with `DEMO_FEED = true`, rebuild): READY says "+ route" and "Route: Riverside 8k",
   the last page is the route with the next turn; 30 s into a run the segment popup counts down, then shows ahead /
   behind, then the result for 5 s (BACK closes it first; BACK again is a lap). DOWN on READY: None takes the route page away.
9. **fenix 7X Pro** (MIP): every screen once more; no dark grey text, field labels white, colours unchanged by the
   64-colour palette.
10. **Activity upload** (`DEMO_FEED = false`, paired): record a short run, Save. File → Edit Persistent Storage: `aqueue`
    has it while the connection is off, empty after it is back (within 30 s); on the phone it shows under Activities
    ("Recorded on watch"). With the same run on Strava (or a Strava import afterwards): one entry, not two.
11. **Routes**: on the phone, Outdoor → Routes → **Send to watch** on a route. On the watch, Run → READY → DOWN: the list
    (None, the route with km and climb); pick it: "Route: <name>", START: the route page is the last page. Play a GPX of
    that route (Simulation → playback): the dot moves along, the distance left shrinks, the next turn counts down. Play a
    GPX that leaves the route: after 8 s "OFF ROUTE" with the metres; back on it, the turn again.
12. **Segments**: an account linked to Strava (connected in the app while signed in). Play a GPX along a known
    segment: about 300 m before the start "SEGMENT IN" with the countdown (only when heading to it), at the start the
    live delta against the PR (or KOM) with the needed pace / speed, at the end the result for 5 s; leave the segment for
    more than 10 s: the popup goes. Without a Strava link nothing shows (the answer is `strava: false`).
13. **Every 3 km**: on a long playback the watch asks again (server log: `GET /api/watch/segments` about every 3 km), never
    while a segment is timed.

## Native activity (optional, off by default)

With the app setting **Also save as a Garmin activity** the workout is also recorded as a strength activity
(`ActivityRecording`, one lap per set) and lands in Garmin Connect. If Garmin Connect passes it on to Strava, the
Strava `WeightTraining` is linked to the watch session (start within 2 minutes, both orders, 19.11.) instead of
becoming a second session.

## Check first on a real watch

1. It compiles for `fr265`, `fr265s`, `fenix7pro`, `fenix7xpro` and `fenix8solar47mm`; fix every `VERIFY`
   (`grep -rn VERIFY source manifest.xml resources`).
2. The launcher icon shows (size per device), the app opens, BACK on the start screen closes it.
3. Buttons: UP / DOWN step once on a press and keep stepping when held (10 kg); START on kg goes to reps, START on reps
   logs the set; START held 0.7 s switches kg / reps; BACK leaves the set for the exercise list; BACK held opens the menu. No double events (a press must not also trigger onSelect / onNextPage).
4. Touch: see "1.13.6: Touch, one concept" (the gesture table and what to check on the fenix 8).
5. Pairing with the code over Garmin Connect Mobile on the iPhone (HTTPS to the ts.net host works, no certificate error).
6. A whole session with the phone away: "Will send when the phone is near", then it arrives after the phone is back
   and shows on the phone under Activities with "Recorded on watch".
7. Vibration cues are strong enough mid-set (set saved, record, rest over) and the rest timer returns by itself.
8. Heart rate shows on the rest screen; the numbers stay readable in sunlight on the fenix (MIP) and the AMOLED does
   not stay on full brightness longer than needed.
9. The glance shows the week points after the app ran once.
10. Battery over a 60 minute session (the 200 ms timer and the heart rate sensor are the main cost).
11. A real run and ride: GPS fix time on the ready screen, pace / distance against the watch's own Run app, no auto lap,
    auto pause at traffic lights (it stays paused while the arm moves, resumes within about 3 s of riding off), the saved activity in Garmin Connect with the right sport and laps.
12. A ride with a power meter and a cadence sensor paired on the watch: power, 3 s power, NP and cadence fields fill.
13. A guided workout with a plank: the hold clock and its vibration at the planned time.
    1.14.4: One-arm pull-up: START on "OA lock-off right" gives a short buzz, the triple buzz comes at 10 s and is felt while
    hanging on one arm; START logs; the rest (30 s) says OA LOCK-OFF LEFT; after the left arm 60 s, then the right again, three
    times; the negatives alternate the same way (60 / 90 s); Weighted pull-ups start on 5 kg x 5; the last set ends the workout.
14. 1.14.3: the exercise list's two steps. A group row opens its exercises at once (a new menu, focus on the first row). BACK
    in a group lands on that group's row. MENU in the footer opens the menu on both steps. After a set, BACK shows the exercise
    focused in Recent, and one START picks it again.
15. 1.14.5: Garmin's own lap prompt off (activity / audio prompts); a trainer workout: at every step's start the tone + vibration
    (work: double rising, recovery: soft falling, the 13th rep: one more), the 3-2-1 ticks, the card for 4 s, any key puts it away;
    whether the tones are heard over Bluetooth headphones or only from the watch; Round cues Off / Vibration only in History & settings.

## VERIFY on the device (1.13.4, the crash guard; the app closed itself on an outdoor ride about 30 min in)

1. **Compile** (the new code: `RideframeApp.guard` / `crumb` / `loadErr`, the wrappers in `FlowDelegate`, `TrainerBle`,
   `Recorder.onPosition`, `Api.onResponse`, `FlowView.fallback`): `catch (ex)` with `ex instanceof Lang.Exception`,
   `getErrorMessage()` / `printStackTrace()`; `return` inside `try`; `getApp()` called from `Recorder` and `Api`; `Draw.clock` from the
   `(:glance)` app class (like the other non-glance symbols there).
2. **Test** (`monkeyc -t`): `smokeOutdoorLong` (1.13.5: 45 min of moving time on the default pages, every second drawn: check it stays under the 10 minute limit; it logs
   the memory before / after) and the fixed `pauseBackLap` / `pauseResume` (ZzPauseTest).
3. **A throw on purpose**: put `throw new Lang.InvalidValueException("test");` at the top of `Flow.handle` for `E_SAMPLE` once:
   the ride goes on, the menu (the start list's Menu row) shows `Error: sample: test @m:ss #1`, START on it clears it; in
   `Draw.screen`: the frame shows the time and ERR, the next frames recover.
4. **After a real crash**: the start menu's first row (`crash? @mm:ss mem used/total k 1.13.4` or `closed @…`), and the
   simulator / `CIQ_LOG.YML` (GARMIN/APPS/LOGS on the watch) for the VM error and its line.

## 1.15.2: the kilometres of an indoor ride

A trainer ride without a route (free ride, workout) now has a distance: `flatStep` / `TRide.roll` (`Trainer.mc`, = `js/watchtrainer.js`),
once a second while the ride runs, the speed a road bike would have on the flat with these watts, no wind. It is an estimate: rider 75 kg (the
watch does not know the account's weight; on the flat it hardly matters) + bike 9 kg, rolling 0.004, drag area 0.32, air 1.2, drivetrain
0.975: the physics of the phone's indoor page (`js/physics.js`) and of the route ride. An hour at 100 / 150 / 200 / 250 W: 26.1 / 30.5 / 34.0 /
37.0 km. With 0 W the bike rolls out (about 2 minutes, 400 m from 34 km/h); a pause stops it at once. A route ride keeps its own distance.

**Shown:** the page `dist` (`trDist`): ride time, the kilometres big, km/h and average watts; the last page, so one UP from the target page.
Not without a trainer (Skip). The summary's first page has KM between AVG W and KJ, the history the kilometres. Upload: `dist` (metres).

**Phone's editor:** `dist` in the trainer's pages (`TRAINER_PAGES`). A stored config from before (no `trainer.v`) with exactly the old three
pages gets it at the end; one the rider changed stays as it is. The config sends it from `v=1.15.2` on (`KM_VER`). The FIT file is unchanged.

Tests: `tools/watchtrainer-test.mjs` ("1.15.2"), `tests/ZzDistanceTest.mc`.

## 1.15.1: more than one trainer in the room, the trainers' names

The watch connected to the trainer used last as soon as it saw it, also when the laptop was riding on it and the watch was meant for a
second one (a trainer takes several connections, the last target wins).

**The list first.** The trainer used last connects by itself only when it is still the only device in the list `T_SEE_S` (3 s) after the
first one was seen (`TLink.autoGo`). Otherwise the list stays, the one used last on top ("Last used"). Its rows do not move any more with the
signal; a trainer found later goes to the end, and when a row does move the menu is a new one (`TLink.gen` in `Nav.keyOf`). BACK, a row
chosen, or a connection that failed (`byHand`): nothing connects by itself until a trainer was ready. Lost during a ride: as before, only
that ride's trainer, at once. The power meter step follows the same rule. Two trainers with exactly the same Bluetooth name are one row.

**Names.** Given on the laptop (Pause > Devices, Settings) or the phone (Settings > Devices), kept with the account
(`users/<id>/trainers.json`, `GET` / `PUT /api/watch/trainers`, `js/trainernames.js`). `GET /api/watch/config?v=1.15.1` carries
`tn`: { Bluetooth name: name }, at most 8 of up to 16 characters; older watches do not get it. The list, the connected step and the summary show
the name, the list's sub line the Bluetooth name. A ride's upload carries `tr` (the trainer's Bluetooth name, so the account knows it), only when
the config had `tn`: an older server refuses unknown keys. **The server must be updated before the watch.**

**VERIFY** (the real watch): both trainers awake: the list, no connection; one awake: connected after about 3 s.

Tests: `tools/watchtrainer-test.mjs`, `tools/trainernames-test.mjs`, `tools/trainernames-api-test.mjs`, `tests/ZzTrainerNamesTest.mc`.

## 1.15.0: route ride on the trainer, e-bike

A route planned on the phone is ridden on the trainer with its real gradients. A route may carry a simulated e-bike: its motor helps,
its battery drains, and Auto sets the support so that the battery just lasts to the finish. ERG rides are as before.

**The way.** Indoor trainer > **Route** > the routes sent from the phone (km, m, E-bike) > its profile loads > the trainer > heart rate
> the ride. A route without heights is dimmed and only gives the error cue. Without a trainer there is no route ride (no SKIP). The last
four profiles stay on the watch (`pf0` .. `pf3`, index `pfx`) and the list too (`routes`), so a route opened before rides without the
phone; the phone is asked first each time.

**The ride's pages** (UP / DOWN): route (gradient, speed, watts, what is left; battery and support on an e-bike), profile (the line, the
place, the stages), support (e-bike only: - / +, motor watts, Wh left, Wh needed), then the body and stats pages of every trainer ride.
UP / DOWN held: one support mode up / down (on an ERG ride they stay +- one step of watts). The support is also the last row of the
pause list. At a stage's end: a banner and a lap; at the finish: a banner, then a flat road with the motor off until the ride is saved.
The summary starts with the route page.

**The model** (`RouteRide.mc` = `js/watchroute.js` + `js/ebike.js`). Once a second: the rider's watts from the trainer, the motor's watts
(`motorW`: the mode's percent, the limits of power and torque, faded out from 24 to 25.5 km/h), the speed from the route's own gradient
with both, the metres and the battery (motor / efficiency + 3 W electronics). The trainer gets `feelGrade`: the gradient that leaves the
rider exactly the part the motor does not take, limited to -15 .. +20 %, in 0.1 % steps. Auto (`autoFactor`) reads the table
`nd` (Wh needed from each place to the finish per support percent), every 10 s, at most 15 points a step.

**Bytes.** Both are the ones of `js/trainer.js` (setGrade / setSim), which drive the owner's KICKR from the laptop.

| Protocol | Characteristic | Bytes |
| --- | --- | --- |
| FTMS `0x11` Set Indoor Bike Simulation (Bluetooth SIG, Fitness Machine Service) | `fcp` 0x2AD9 | wind sint16 0.001 m/s (0), gradient sint16 0.01 %, rolling uint8 0.0001, air uint8 0.01 kg/m; answer `80 11 01` |
| Wahoo `0x43`, once per connection | `wcp` | kg x100, rolling x10000, air x1000, each uint16 |
| Wahoo `0x46` | `wcp` | uint16: -100 .. +100 % as 0 .. 65535 |

One write at a time, the newest gradient wins; it is sent again after a reconnect or a refusal. A pause sends 0 %.

**Data.** `GET /api/watch/routes` rows carry `h: 1` (has heights) and `eb: 1` (e-bike). `GET /api/watch/profile?id=` gives `{ id, name,
dist, climb, e0, dd, de, st, ph, eb? }`: `e0` dm, `dd` m and `de` dm per piece (at most 300), `st` the stages' ends in m, `ph` [kg x10,
rolling x10000, air x100]; `eb` { `n`, `kg`, `crr`, `cda`, `mw`, `nm`, `eff`, `wh`, `cap`, `m` (-1 Auto), `md` [[name, %]], `pw`, `nd` }. 404 =
gone: the kept copy is not used then. The upload (`POST /api/watch/activity`) adds `dist`, `climb`, `rt` (the route's id) and `eb`
({ `n`, `used`, `left` }). **The server must be updated before the watch**: an older one refuses the unknown keys with 400 and the watch drops the
ride. FIT: speed and distance (nativeNum 6, 5) and the gradient as developer fields; no target power on a route ride.

**VERIFY** (compiler, simulator or the real watch):

- `Trainer.mc gradeBytes`: the KICKR Core 2 answers `80 11 01` and the gradient is felt within about a second.
- `Api.mc profile`: an 8 KB JSON answer is taken on the fenix 8 (-402 = too large).
- `Recorder.mc`: Garmin Connect shows speed and distance from the developer fields with nativeNum 6 / 5.
- `Draw.mc trProf`: about 100 rectangles a frame, once a second, are quick enough.

**Test in the simulator**

1. Build the tests (`-t`, see Build) for fenix8solar47mm and run them: `routeModel`, `routeLink` and `routeWalk` must pass, and all others.
2. Run the app, pair it, send a route with heights from the phone.
3. Indoor trainer > Route: the route is there with km and m; choose it: "Loading ...", then the trainer step without SKIP.
4. BACK, simulator offline (Settings > Connection), choose it again: the kept copy opens the trainer step.
5. A new route while offline: "Not loaded, try again".
6. The simulator has no trainer, so the ride itself is only walked by `routeWalk`; on the watch: connect the KICKR ("Gradient ready"),
   ride, compare the felt gradient on a climb, hold UP / DOWN, pause (flat), open Support, ride over a stage's end, save, and look at the
   ride in Activities and in Garmin Connect.

Tests: `tools/watchroute-test.mjs`, `tools/watchtrainer-test.mjs`, `tools/watch-layout-test.mjs`, `tests/ZzRouteRideTest.mc`.

## 1.14.5: round cues at the start of every round (tone + vibration), the 3-2-1, the trainer's round card; the strength upload's name

**Why** (the owner 22.12.): "when the round is done the headphones say 'lap 6, 20 seconds' although the next round is due: it is the wrong
way round". That voice is Garmin's own audio prompt for a finished lap (the app marks a lap per step / set: `Recorder.mc`, `TRide.lapN`,
`RideframeApp.lap`); a Connect IQ app cannot speak. The owner switches Garmin's lap prompt off; the laps stay (Strava's intervals).

**THE cue table** (js `CUE_TAB` = `Flow.mc` `cueVibe` / `cueTone` / `cueTone0`; `RideframeApp.vibe` / `tone` play it, no pattern elsewhere):

| Cue (js / Monkey C) | When | Vibration (duty %, ms) | Tone (Hz, ms) | Built-in fallback |
| --- | --- | --- | --- | --- |
| `work` / `C_WORK` | a round of work starts (a hard trainer step, the next strength set) | 100/250, 0/120, 100/250 | 660/90, 880/90, 1320/180 (rising) | `TONE_ALERT_HI` |
| `recov` / `C_RECOV` | recovery / rest starts (also warm-up, cool-down, any easy step) | 50/300 | 1320/90, 880/90, 587/200 (falling) | `TONE_ALERT_LO` |
| `last` / `C_LASTR` | the last round of a block (a repeat's last rep of 2+, a workout item's last set) | work + 0/120, 100/250 | work's + 1760/220 | `TONE_ALERT_HI` |
| `pre` / `C_PRE` | 3-2-1 before a timed step ends (trainer steps, strength rests) | 40/40 | 1760/40 | `TONE_KEY` |
| `fin` / `C_FIN` | the trainer workout is over (was `done`) | 100/800 | 880, 1100, 1320 (150 each), 1760/400 | `TONE_SUCCESS` |
| `hold` / `C_HOLD` | a hold reached its seconds (unchanged triple) | 80/200 x 3 | the falling one | `TONE_ALERT_LO` |
| every other cue | as before | as before | none | none |

**Decisions** (pure, tested in both): `roundCue(p, c, kind, setting)` (the step before / now; none when equal; `RK_DONE` = `fin` in every
setting; Off: none), `preCue(d, left, setting)`: d > 20 s ticks at 3, 2, 1 s; 6 .. 20 s only at 1 s (a 15 s float: one tick, not three);
<= 5 s none; Off none. Fired: trainer `wkSec` (every step change: `wkRound`; every second: `preCue`), `wkEnd` (`fin`), `wkSkipNow` (the
card, the tap's cue as before), `tBegin` (the first step's card); strength `step` tick (the rest's 3-2-1 by whole seconds left, `preL`),
`endRest` (the next set's cue only when the rest ran out; a tapped skip: none). The old trainer cues (3-2-1 `set` before a hard step,
`stop` at its end) and strength's `rest` triple are gone. Outdoor run / ride have no steps (the watch does not guide them).

**Round cues** (History & settings, below History; js `MENU.CUES` = `M_CUES`): START switches **Tone + vibration** (default) / **Vibration
only** / **Off**, plays a sample (`work`), the sub line says the setting; kept in Storage `"rcue"` (`O_RCUE`, `Flow.setRcm`). Tones only
with Tone + vibration and the watch's own tones on (`DeviceSettings.tonesOn`), `ToneProfile` where `Attention has :ToneProfile`, else
the built-in tone.

**The trainer's round card** (`Draw.trCard` = js `trCard`, `Flow.roundCard` = js `roundCard`, `cardOn`): 4 s (`CARD_S`) from a step's start
over whichever page shows: the step counting down on the bezel (orange in work, grey otherwise), the title (`ROUND 7 OF 13` / `ROUND 7/13`,
`LAST ROUND`, `RECOVER`, `WARM-UP`, `COOL-DOWN`, a step's label outside repeats, else `WORK` / `EASY`; orange in work), the step's time
biggest, its watts (with the rider's offset; a ramp `100-188 W`), under it `then 0:15, 125 W` (work) or `next: round 8 of 13` / `next: last
round` / `next: 3:00, 188-238 W` (recovery), `last step`. Chosen over flashing the regular page because that page shows the round only in
XTINY (`SET 1/3, REP 7/13`) and the target only as a small `/ 370`, and nothing says work or recovery but the colour. Any key, tap or
swipe puts it away and still does what it does (pages, ± 5 W, the pause list); the timer, heart rate and the radio do not.

**Strength** (`Draw.drawSet` + `markTxt`, js `markOn`): the set screen already shows the exercise, SET n OF m and kg x reps large, so no card:
for 4 s after a rest SET n OF m (and the exercise's name when it is another one than the set before, e.g. the other arm) is ink on an
orange band. Any input puts it away.

**The strength upload's name**: a session started from a workout sends `"name"` (the workout's name, at most `SESS_NAME` 40) in
`POST /api/watch/strength`, so the server can title it; free sessions and sessions without a workout send none.

**Server / phone**: nothing new needed (the server already takes `name`).

Tests: `tools/watchcue-test.mjs` (table = Flow.mc, decisions, the 30 / 15 ridden, card content, Off / Vibration only, strength, the menu,
the name), `tools/watchtrainer-test.mjs` (the 30 / 15's cues), `tests/ZzCueTest.mc`; scenes `trec-card-*`, `set-mark*`, `menu-cues*`.
VERIFY: `RideframeApp.mc` tone options / headphones, `Flow.mc cueVibe` strength of the short ones (see the list above).

## 1.14.4: the owner's one-arm pull-up and push-up plans; the arms alternate set by set

**The plans** (the owner 19.12.: "twice 6 pull-ups as warm-up, then hold 10 s with the right arm, a pause, the other arm, always with
vibration, that 3 times; then negatives with help, one arm each, 4 reps; at the end weighted pull-ups, 3 sets"; the same for push-ups).
The two standard workouts keep their names and ids and get new items (js `STD_DEF` = `Flow.mc stdWorkouts`):

| One-arm pull-up (`std-oapull`) | sets × reps | rest after | One-arm push-up (`std-oapush`) | sets × reps | rest after |
| --- | --- | --- | --- | --- | --- |
| Pull-ups (`pull`, bw) | 2 × 6 | 60 s | Push-ups (`push`, bw) | 2 × 10 | 60 s |
| OA lock-off right (`oap_hold_r`, timed) | 3 × 10 s | 30 s | OA hold right (`oapu_hold_r`, timed) | 3 × 10 s | 30 s |
| OA lock-off left (`oap_hold_l`, timed) | 3 × 10 s | 60 s | OA hold left (`oapu_hold_l`, timed) | 3 × 10 s | 60 s |
| Negatives right (`oap_negr_r`, bw) | 3 × 4 | 60 s | Negatives right (`oapu_negr_r`, bw) | 3 × 4 | 60 s |
| Negatives left (`oap_negr_l`, bw) | 3 × 4 | 90 s | Negatives left (`oapu_negr_l`, bw) | 3 × 4 | 90 s |
| Weighted pull-ups (`wpull`, w) | 3 × 5 | 120 s | Weighted push-ups (`wpush`, w) | 3 × 8 | 120 s |

The order done: warm-up, then R L R L R L holds, then R L R L R L negatives, then the weighted sets; the last set ends the workout
(17 sets, 6 exercises).

**Alternating items** (`altOf`, `altNext`, js and Flow.mc): an item with an 8th value `1` alternates with the next item set by set.
After a set on either, the other comes next while it has sets left and is not skipped; else the usual rule (the same item while it has
sets left, then `nextOpen`). Each arm stays one item with its own sets, reps and rest. So the exercise list has one row per arm ("0/3
sets, 0:10"), the set screen says SET 2 OF 3, the rest screen names the other arm, undo / skip / Change exercise work as before, the
summary has one page per exercise and "Save as workout?" is not asked when it was done as planned. Six repeated one-set items were the
other way; they work too (every set carries its item, `pi`), but the list would show six nearly equal rows with "0/1 sets" and every
hold would be SET 1 OF 1. Saved workouts (phone / "Save as workout") have no 8th value: a changed standard one-arm workout saved under
its name runs its items one after the other.

**Exercises.** History is shared with the phone by key, and a key has one type. The holds use the phone's guided keys (js/kraftguide.js:
`oap_hold_*` "One-arm lock-off hold", `oapu_hold_*` "One-arm push-up hold", both timed); the server's short names were already "OA
lock-off right" / "OA hold right". The timed `oap_neg_*` / `oapu_neg_*` could not take reps, so the reps negatives are new keys
(`oap_negr_*`, `oapu_negr_*`, bodyweight: + kg possible). There was no weighted pull-up or push-up, so `wpull` / `wpush` are new
(weighted, kg = the weight added; never done they start on 5 kg × 5 / 10 kg × 8: js `EX_START`, Flow.mc `EXS_*`). The old one-arm
exercises (`oap_90_*`, `oap_neg_*`, `oap_asst_*`, `oapu_inc_*`, `archer_pu`, `oapu_neg_*`) are in no standard workout now; js
`STD_OLD` keeps them in `STD_EX` (the server's catalogue: an older watch may still send them) and they keep their groups.

**The hold's target.** A timed exercise on its workout row now starts on the row's seconds (js / Flow.mc `prefillOf`), not on the last
time logged: the clock runs on after the 10 s cue until the second START, so "last used" pushed the target up round by round (10, 12,
13 s ...). Outside a workout the last used seconds stay (1.14.2).

**Rest screen.** "NEXT: <name>" that does not fit shows the name alone before it is cut (`drawRest`: "OA LOCK-OFF LEFT", not "NEXT:
OA LOCK-OFF LE.").

**Server** (tools/watch-api.mjs): the short names of the new keys in `SHORT`; the catalogue takes them from js `STD_EX` as before.
Tests: `tools/watchflow-test.mjs` (both workouts walked set by set: order, prefill, SET n OF m, rests, the end, the summary, no save
question; the list, undo, skip; the hold's target; names, types, groups; the rest screen's NEXT on four watches), `tools/watch-test.mjs`
(names, types, added kg; the old keys still named), `tests/ZzOneArmTest.mc`.

## 1.14.3: the exercise list in groups (Recent on top); lateral raise starts on 7.5 kg × 12

**Two steps** (the owner 18.12.: "put the exercises into groups: legs, shoulders, back, chest and arms"). `S_PICK` works like the
trainer chooser (`tlev` / `tcat`). `Flow.pgrp` (js `F.pgrp`) holds the step: -1 is the first step, 0 … 6 a group, `PG_RECENT` Recent.
- The first step shows a running workout's items first (as before), then **Recent**, then one row per group that has exercises. The
  groups come in a fixed order: Legs, Shoulders, Back, Chest, Arms, Core, Other.
- Recent (`recentIdx`): this session's exercises newest first, then `setup.recent`, at most `RECENT_MAX` (8). Its row is left out when
  all of its exercises are in the running workout.
- A group row's sub line counts the group's exercises. Recent's sub line names its exercises, newest first (`grpSub`, as many as fit).
- The title (`pickTitle`) is the group's name in a group (`SHOULDERS`, `RECENT`), else the workout's name or `EXERCISES`.
- BACK in a group goes to the first step, focused on that group's row (`pickUp`). BACK on the first step does what it did before:
  END when sets are logged, else the strength list.
- After a set, BACK or Change exercise open the step that holds the exercise now, focused on it: its workout item, else Recent, else
  its group (`toPick`). One START picks it again; from the first step it takes two (Recent, then the exercise).
- The footer MENU works on both steps.
- `Nav.keyOf` includes `pgrp`, so each step is a new `CustomMenu` (`switchToView`, as for the trainer chooser's steps).
- A row is `[setup index, item or -1]`. A group row is `[-1 - g, -1]` (`rowsOf`). The rows are kept with the list model
  (`pRows` / js `pkR`, dropped by `lInval`).

**One group table** for the standard exercises: js `EX_GROUP` in `js/watchflow.js`, the same as `Flow.mc` `EXG_ID` / `EXG_G`
(`tools/watchflow-test.mjs` compares them):

| Group | Exercises (ids) |
| --- | --- |
| Legs | squat, frontsquat, legpress, rdl, lunge, legcurl, calf |
| Shoulders | ohp, lateral |
| Back | pull, lat, row, cable, dead, oap_90_l / _r, oap_neg_l / _r, oap_asst_l / _r; 1.14.4: oap_hold_l / _r, oap_negr_l / _r, wpull |
| Chest | bench, incline, dip, push, oapu_inc_l / _r, archer_pu, oapu_neg_l / _r; 1.14.4: oapu_hold_l / _r, oapu_negr_l / _r, wpush |
| Arms | curl, tri |
| Core | plank |

An exercise outside the table takes the `g` that `GET /api/watch/strength/setup` sends: the catalogue's group, or an own exercise's
group (an old German one mapped). The server sends `g` only when it is one of the six; everything else is Other.

**Lateral raise** was already a standard exercise: id `lateral`, "Lateral raise", weighted. It is in watchfields `TOP`, the server's
`SHORT`, kraftlib's catalogue and the standard Push day. It was hard to find at the end of the long flat list. Now it is in Shoulders.
It was not added again under a new id, because a second id would split its history. Never done, it starts on 7.5 kg × 12 (js
`EX_START`, `Flow.mc` `EXS_ID` / `EXS_KG` / `EXS_R`). Once it has been done, the last used numbers win as for every exercise.

Tests: `tools/watchflow-test.mjs` (the table and its Monkey C copy, own exercises, the steps, BACK, MENU, Recent; every older strength
test now walks the steps with `pk`), `tools/watchperf-test.mjs` (titles and sub lines), `tools/watch-test.mjs` (the server's `g`),
`tests/ZzNavTest.mc` `navLists` (Recent → Bench press, Chest and BACK, each step its own menu) and `pickGroups`. `SmokeKit.pickEx` walks
the steps in `ZzWheelTest` and `ZzTouchTest`.

## 1.14.2: weight and reps on the firmware's wheel; every exercise starts on its last used numbers

**The wheel** (the owner 18.12.: weight and reps "by scrolling, really nice", the buttons as before). On the set screen a tap on the
weight or the reps focuses it as before (`E_FOCUS`; UP / DOWN, START, START held, DONE unchanged) and opens the firmware's own wheel
for it at once (`Wheel.mc`): a `WatchUi.Picker` with one `PickerFactory` column, which the firmware scrolls smoothly by touch and by
UP / DOWN (no hand-built finger-following: CIQQA-4206). Tap targets (`FlowDelegate.tapAt`, unchanged areas): the number band
(0.36 < v < 0.72), left half (u < 0.51) = the weight wheel, right half = the reps wheel; a timed exercise: either half = its seconds
(`E_FOCUS` now sets focus 1 there), and no wheel while its hold clock runs. Values (`Flow.wheelVals`, js `wheelVals`): the weight
0 … 500 kg in 2.5 kg (`KG_STEP`, the buttons' step), the reps 1 … 100, a timed exercise's seconds 5 … 600 in 5; a value now off that
grid (a prefill of 21 kg, a hold of 37 s) gets its own place, so the wheel opens on it (`Flow.wheelAt`). Title (`Flow.wheelTitle`):
`<exercise> · kg` (bodyweight `+kg`) up to 16 characters (`WHEEL_TITLE`), else `kg`; `Reps`; `Seconds`. Rows: `WatchUi.Text`, the
selected one `FONT_NUMBER_MEDIUM` white, the others `FONT_MEDIUM` grey, the title `FONT_XTINY` orange; a bodyweight 0 is `BW`.
START (or the picker's confirm) accepts: `Nav.wheelDone` pops the picker and sends `E_SETVAL [column, value]` (js `'setval'`), which
`Flow.setVal` clamps like the buttons (kg to 0.01, 0 … 500; reps 0 … 100; seconds 0 … 600); the focus stays. BACK cancels: popped,
nothing changes. The view stack: the picker is the only view ever pushed (on top of `FlowView`); `Nav.sync()` switches nothing while
`Nav.wheel >= 0`; the timer keeps ticking (heart rate, the hold clock's cue) and redraws the picker. An accept within `NAV_GUARD_MS`
of opening is dropped (the end of the opening tap). The preview has a drawn stand-in (`js/watchscreens.js` `wheelStandIn`, `ui.wheel`;
the firmware draws the real one). Tests: `tools/watchflow-test.mjs` (values, start, clamping, focus kept, cancel), `tools/watchtouch-test.mjs`
(only the wheel is pushed / popped), `tests/ZzWheelTest.mc` `wheelSet` (factory size / values / start / drawables, titles, `E_SETVAL`,
Nav's guards; the Picker itself is not pushed), `ZzTouchTest.mc` (a tap asks for the tapped value's wheel).

**Last used numbers** (the owner 18.12.: every exercise always starts on the weight and reps last used for it). `Flow.prefillOf`
(js `prefillOf`): the exercise's previous set in this session, else the last set of its last session (`lastUsed`: `"ls"`, written by
`keepLast` and by `GET /api/watch/strength/setup`; an old setup without it: the last of `"s"`, which keeps only the first 6 sets), in a
workout row too; only an exercise never done takes the row's numbers (kg 0: the start value) or the start value (20 kg × 8, bodyweight
10, timed 60 s). Before 1.14.2 the first set came from last time's first set (`s[0]`), and a workout row's reps (and its kg when > 0)
overrode it. A session finished without phone / pairing is the next start at once (`keepLast` at the finish, and over the server's
setup while it is queued). Undo still restores the undone set's numbers. Test: `ZzWheelTest.mc` `wheelStartsLast`.

## 1.14.1: a quiet focus, no suggestions, the trainer choice first

**The focus is a marker, not a pill** (the owner 09.12. on the fenix 8: scrolling is smooth now, but the orange pill "jumps after" the
finger: the firmware reports the new focus only once its scroll is done, and a filled pill appearing late reads as a jump; the firmware
owns the scroll, so it cannot be animated). Every native list row (`Nav.drawRow`, the preview's `drawRow`) is drawn the same, in the same
place and size, focused or not: no filled background. The focused row has a white label (the others grey: MIP #aaaaaa, AMOLED #8b8b85),
its icon orange (the others grey) and a short orange bar (0.014 S + 1 px wide, 0.7 of the label's height) left of its content. A late
focus change is then a quiet change of colours. The settings row stays set apart (a line above, XTINY, a gear); today's workout on its
sport's choice stays orange while it is not focused. A label too wide for SMALL takes TINY before it is cut ("Indoor trainer", "Full
body" on a narrow row or at a big font size). The self-drawn fallback lists (`Draw.list`, `drawHome`; only when a list has no native
menu, e.g. a flash) lost their pill too: the orange marker and a white label. The preview (`js/watchscreens.js` `navOn`) now draws every
list the watch shows natively (pause list, strength lists, end / save questions, More, Route, History, the scan lists) as the native list,
and takes a row's width where its label is (not at the corners of its box, which the bezel clips without touching the text).

**No suggestions on the watch** (the owner 09.12.: "Suggestion kann erstmal raus"). Only a workout actually planned for today is shown
(its sport's sub line `Today · <name>`, on top for the day, `Today's workout` first on its choice); the automatic suggestions
(`Suggested · …`, `Suggested workout`) are gone from the start list, the sport's choice and the trainer's choice. `GET /api/watch/today`
may still send `sug`: `Flow.setToday(today, sg)` (js `setToday`) ignores it, `todayList()` is the planned workout or nothing, and the
app no longer stores `sug` with the day.

**The trainer: choose first, connect second** (the owner 09.12.: it makes no sense to find the trainer first and only then see the
workouts). Start list → **Indoor trainer** → the choice (`S_TPICK`, at once, the radio still off): `Today's workout` (when one is
planned) / `Free ride (ERG)` / `Training` → categories → workouts, as before. A choice made (`tw`) → the trainer step (`S_TSCAN`; the
scan starts only here): pick the trainer from the list (or SKIP: a ride without a trainer). It does not stop there when the trainer is
ready already or the one used last reconnects by itself: once ready it goes on to the heart rate step (`S_THR`, `tgo` / `tAuto`, on the
radio event or the tick), then START (or a heart rate for 2 s) starts `S_TREC` with the choice. Refuses control: it waits for START (ride
anyway). BACK: `S_THR` → the trainer's state (no going on by itself again; START goes on), the trainer's list → the choice with the one
made focused (the trainer let go), the choice's first step → the start list. The choice survives the scan step (`tw` is cleared only by
the ride's start, the start list, a discard). The outdoor ride's power meter step (`S_PSCAN` → `S_THR` → READY) and calibration are
unchanged. The choice's footer "Still connecting" is gone (nothing connects before it).

## 1.14.0: native lists, one page per swipe, the trainer's watt page and workout page

**Lists are Garmin's own** (`Nav.mc`; Connect IQ API, docs checked on developer.garmin.com: `WatchUi.CustomMenu` (`initialize(itemHeight,
backgroundColor, {:title, :footer, :focus})`), `WatchUi.CustomMenuItem` (`draw(dc)`, `isFocused()`, a `:drawable` is required),
`WatchUi.Menu2InputDelegate` (`onSelect`, `onBack`, `onFooter`), `Menu2.addItem` / `deleteItem`, `WatchUi.switchToView`). Every list
screen (start list, More, strength mode / exercises / end, route choice, History, History & settings, the strength menu, pause list and its
confirm step, trainer list / chooser, power meters, a sport's choice with today's workout) is a `CustomMenu`; each row is a `RowItem` that draws itself from the flow with `Draw.mc`'s row builders
(`labelOf`, `subOf`, `iconOf`, `rightOf`): ink background, paper text, the focused row on an orange (#ff5a1f) pill (1.14.1: no pill any more, see below). Scrolling, focus,
inertia and the key / touch handling are the firmware's. A row chosen = `E_ITEM [index, ms]`, BACK = `E_BACK` (the start list: the app
closes). `Nav.sync()` runs after every input, web answer and BLE event: same screen = rows added / removed in place (`patch`), another
screen or step = a new menu, a screen that is no list = `FlowView`. A select within `NAV_GUARD_MS` (350) of a menu appearing is the key
that opened it and is dropped. The pause list's 600 ms guard (`pzGuard`) still applies. MENU from the exercise list: its footer "MENU"
(touch) or the set screen (Menu2InputDelegate has no `onMenu`).

**The start list** (the owner 08.12.: "suggestions, then activities, then History and Menu at the very bottom: nobody else does it like
this"): ONE kind of row, like Garmin's own activity list. Title RIDEFRAME; the sports (the one used last on top, then Run, Ride, Indoor
trainer, Strength), **More** (the other sports; it stays the last sport row even when used last), and one last row set apart: **History &
settings** (a thin line above it, smaller grey text, a gear; focused: a grey bar). Each sport row: its icon, its name, an optional grey sub
line. **Today's training** has no row of its own: the sport it belongs to says it (`Today · 4 x 8 min Threshold`, a suggestion
`Suggested · …` until 1.14.1) and moves to the top for the day (the first entry of today: the plan's, else the first suggestion; 1.14.1: the plan's only). Choosing that sport
shows it as the first, highlighted (orange) row of its choice: the trainer's chooser (1.14.1: the first step after the start list) is `Today's workout` (sub
line `58 min · <name>`) / `Free ride (ERG)` / `Training` (the trainer has no route choice, so no Routes row); run, ride, strength get a
choice of their own (`S_TODAY`, title the sport): `Today's workout` / `Start`. Outdoors the watch records the run or ride, it does not
guide the workout, so both rows start the same recording there; strength's starts the workout by its id. BACK on that choice: the start
list on the sport. **History & settings** (a native menu; title `HISTORY & SETTINGS`): History, Sync now, Connected (the account's name
as its sub line), Pair again; not paired: History, Pair with phone; the crash guard's `Error: …` row last (START clears it); the version
(and the frame time) under the list. BACK from History: this menu, History selected; BACK here: the start list on its row. **Not paired**
(first launch, glance, a token the server refused): the start list as always (recording needs no phone), the settings row's sub line
says `Pair with phone`; BACK on the code screen: History & settings. A refused token no longer switches a running trainer ride or strength
session to the code screen. During a strength session MENU is the strength menu as before (Change exercise, Skip, Undo, Finish, Pause).

**No finger-following.** The drag recogniser, the kg / reps and trainer wheels, smooth / step list modes, `E_DRAG*`, `E_ANIM`, `E_PRESS`
and the frame-time thresholds are gone. The self-drawn screens take: `onTap` at once (`FlowDelegate.tapAt`), one page per swipe (`onSwipe`,
`onNextPage` / `onPreviousPage`, `onBack` without the key; `PAGE_DEDUP_MS` 300 drops the same swipe's second report; `onNextPage` /
`onPreviousPage` within `KEY_PAGE_MS` 600 of a key are that key's), UP / DOWN one page. Up / left = next, down / right = before. No swipe
laps, pauses, saves or exits.

| Screen | tap | swipe up / down | swipe left | swipe right | keys |
|---|---|---|---|---|---|
| Lists (native menus) | the row | the firmware's scrolling | the firmware's | the firmware's (may be BACK: VERIFY) | UP / DOWN move, START the row, BACK back (start list: exit) |
| Start list | the sport (today's: its choice) / History & settings | the firmware's scrolling | the firmware's | the firmware's | UP / DOWN move, START the row, MENU (UP held) History & settings, BACK exit |
| Data pages (REC) | closes the banner / popup, else nothing | next / before | next page | page before (never a lap) | START pause list, BACK lap |
| Trainer ride (TREC) | watt page: −5 / +5 / −1 / +1 by quadrant; SKIP page: the pill; other pages: nothing | next / before | next page | page before | START pause list, BACK nothing, UP / DOWN held ± 5 W |
| Set (strength) | DONE logs, a value focuses | – | menu | exercise list | as before (no wheel) |
| Free session (KREC) | nothing | nothing | nothing | nothing | START pause list; BACK, UP, DOWN nothing |
| What did you train? (native Menu2) | a toggle / Done / Skip | the firmware's scrolling | the firmware's | the firmware's (may be BACK: VERIFY) | UP / DOWN move, START the row, BACK = Skip |
| Rest, summaries, Ready, Pair, History entry | as in 1.13.6 | page / value as before | – | – | as before |

**The trainer's watt page** (page 2, `tPages` = target, watts, then the config's; `trWatts`, `FlowDelegate.wattQ` = `js/watchtouch.js
wattQ`) is a dial (the owner 08.12.: "no buttons, areas"): the round screen is four quarters that are the touch areas themselves,
filled out to the bezel (each one `Dc.fillPolygon` of 26 points, `wqPoly`; the API's limit is 64), split by a thin ink cross
(0.016 S), the label large towards the outer corner. Greys: AMOLED −5 #2e2e2b, +5 #63635e, −1 #232321, +1 #52524e (all between ink
#0b0b0b and #8b8b85); a MIP watch (fenix 8, the 64-colour palette) has only two greys between black and white, so there −5 / −1 are
#555555 with white labels and +5 / +1 #aaaaaa with black labels (the 5 W and 1 W quarters look the same there; the labels tell them
apart). The pressed quarter is orange for that second. In the middle an ink disc (radius 0.28 S) holds the trainer / heart marks, the
watts ridden (largest) and `TARGET 370 W` (a workout: `, +10 W`; short `TGT …` when it does not fit); the page dots sit on an ink notch
at 9 o'clock. A tap anywhere in a quarter outside the disc and inside the circle is that quarter: `E_ITEM 4..7`; a tap in the disc
does nothing. −1 / +1 are exact (a free ride: target ± 1 in 30..1000; a workout: the offset ± 1 in ±150);
−5 / +5 are exact too (no 5 W grid). The first page has no buttons any more. There is no ride menu with watts (gone since 1.13.2).

**Free session** (the owner 08.12.; strength's choice, first row; the choice still opens on Exercises, so START, START is unchanged):
one row (a tap, or UP then START) starts a timed strength recording at once (`S_KREC`, `drawKrec`): FREE SESSION, the time without
the pauses large, the heart rate. The native activity is `ActivityRecording` SPORT_TRAINING / SUB_SPORT_STRENGTH_TRAINING (`O_KREC`:
recorded even without the `recordActivity` setting, a free session being a timed recording by design). START = the pause list
(Resume / Save / Discard; Discard asks once); BACK, UP, DOWN, taps and swipes do nothing. No sets. Save asks once **What did you
train?** (`S_AREAS`): the firmware's own list, a `WatchUi.Menu2` titled "What did you train?" of six `ToggleMenuItem`s (Push, Pull,
Legs, Core, Full body, Mobility; several at once), then `MenuItem`s Done and Skip (`Nav.buildAreas`; CheckboxMenu would take only
CheckboxMenuItems, so Done and Skip would need boxes). Done saves the ticked areas; Skip or BACK saves none: it never blocks the save.
The recording is paused while it asks. Then the summary (`drawFsum`: the state, the time, the areas, avg / max heart rate, DONE; no
"Save as workout?") → the start list. The upload: `POST /api/watch/strength` `{ id, start, duration, sets: [], free: true, areas:
["legs", "core"], hr }`; the server takes it only with `free: true` (tools/watch-api.mjs `validate`, its own commit: roll it out on the
host first, else the watch gets 400 and drops the session, "NOT SAVED"). The phone's strength list does not show the areas yet.

**A workout's first page** (`trNow`): bezel = the step now counting down (orange in work, grey otherwise); inner ring = one segment per rep
of the set (done paper, now orange, to come dark grey), the sets in the rest between sets, the workout's entries outside repeats; top
`SET 2/3, REP 7/13` / `REP 2/5` / `STEP 3/11`; the time left biggest; `362 / 370` (orange when more than 5 % off while riding); heart rate,
cadence; `NEXT 0:15 FLOAT` / `LAST REP` / `LAST STEP`. Counters from the repeat structure (`TWork.posOf`, `count`, `lastRep`): a repeat of
repeats is a set, a repeat of steps the reps; the server's `wkCompact` folds flat runs into repeats, so the watch does not guess.

**Laps and the upload of a workout.** A lap in the FIT at every step boundary (natural, skipped, the end; `TRide.lapN`,
`Recorder.sync` → `Session.addLap`), so Garmin Connect and Strava show the intervals. BACK takes no lap on the trainer (it does nothing
there, as since 1.13.2). The upload gets `wk`, `wid`, `st` (see the activity format above).

## 1.13.6: Touch, one concept (superseded by 1.14.0 for lists, drags and the trainer's buttons)

The owner on the fenix 8 Solar 47 mm with 1.13.5: "Touch works fluidly now, but it does not FEEL fluid. Switching between the menus
[the data pages while riding] is stuttery, and touch basically does not work for it at all"; and "I have no menu yet that shows what I
rode". A fresh simulator draws a frame in 8 to 21 ms (home 8, pick 19, menu 9, data page 16): five times faster than the numbers that made
1.13.1 put every MIP watch into step mode.

**One recogniser for every screen** (`js/watchtouch.js` = `FlowDelegate.mc` class `Touch`, function by function; the preview drives it with
pointer events, the watch with `onDrag`). A gesture is finger down (`DRAG_TYPE_START`) .. up (`DRAG_TYPE_STOP`), in screen fractions:

- **down**: the list row under the finger lights at once (`E_TOUCH`, drawn like a pressed row); a list that still coasts is caught.
- **moves past `TAP_SLOP` (0.05 S = 13 px on 260)**: decided once, by the main direction and where it started: up / down over a list = the
  list (smooth: by its pixels, `E_DRAG`; step: whole rows, `E_SCROLL`), over kg / reps or the trainer's target = the wheel, sideways = a
  swipe candidate. The lit row goes dark.
- **up**: sideways `SWIPE_X` (0.16 S = 42 px) or more and at least `SWIPE_RATIO` (1.2) times the vertical travel (about 40 degrees of
  drift) = **swipe left / right, from anywhere**, also when the list moved a little first; a gesture that moved nothing and went `SWIPE_X`
  up / down = swipe up / down; a list in smooth mode coasts and snaps (`E_DRAG_END`); never past `TAP_SLOP` and shorter than `TAP_MAX_MS`
  (800 ms) = **a tap where the finger went down** (jitter never loses a tap; a long touch is no tap).
- **the system's own** `onTap`, `onSwipe` and `onBack` without the BACK key (the fenix 8 sends a swipe right as the BACK behaviour) count
  only while the gesture has done nothing yet, whichever order they come in (`SYS_DEDUP_MS` 400 after it ended): one action per gesture.
  A device that sends no drag events at all still works through them.

**Taps act without a fixed delay.** A row lit since the finger went down acts on the release at once. A tap without that (no drag events)
flashes the row; its action runs at the next timer tick once a frame showed it (`prSeen`), at most `PRESS_MS` (130) later. Until 1.13.5 every
row tap waited 130 ms plus the timer (150 to 300 ms on a slow-measured watch).

**Smooth or step by the measured frame time, not by the display.** `Flow.frameDone` (every frame, `FlowView.onUpdate`): `frameMs` = the
smoothed time of all frames (the timer's floor, the menu title); `listMs` = the lists' frames only, each counted at most `FRAME_CAP` (120 ms,
so one GC or radio hiccup never decides). `listMs` over `STEP_MS` (60) = step mode, `SMOOTH_MS` (40) or less = smooth again (hysteresis),
never while a list moves. Every watch starts smooth. While a finger drags, one sample per frame goes to the flow (samples merge while a frame
is pending), only the rows move: no list model rebuilt, no font metric, 1 to 8 text measurements a frame (`tools/watch-perf.mjs` "PERF drag",
`garmin/tests/ZzTouchTest.mc` `perfTouch`). Screen changes stay instant (no transition: it would cost frames on a slow watch).

**The menu title** shows the version, the frame time and the mode: `v1.13.6 18ms S` (S smooth, ST step); shorter forms (`1.13.6 18ms S`,
`1.13.6 18 S`) where it does not fit.

**Start list.** Run, Ride, Indoor trainer, Strength, More (the last used on top), then **History** and **Menu** (Sync now, Pair with phone,
an error row): no hold and no hidden gesture needed. BACK on History / the menu comes back to its row. (1.14.0: replaced by one History & settings row, see the 1.14.0 section.)

| Screen | tap | drag up / down | flick | swipe up / down | swipe left | swipe right |
|---|---|---|---|---|---|---|
| Home (start list) | the row (lit on touch) | the list follows | coasts, snaps on a row | rows | Menu | nothing (BACK key exits) |
| Menu | the row | the list | coasts | rows | nothing | back (to its row) |
| More, exercise list, workouts, route, trainer list / chooser, power meters, History | the row | the list | coasts | rows | exercise list (strength): menu; else nothing | back |
| Pause list (Resume / Save / Discard) | the row (not within 600 ms of it opening) | the list | coasts | rows | nothing | Resume (confirm step: Keep) |
| End, Save as workout | the row | the list | coasts | rows | nothing | back (Keep training / No) |
| Ready | START (the route line: route choice) | nothing | nothing | route choice | nothing | back |
| Data pages (REC) | closes the banner / popup, else nothing | nothing | page | up = next, down = before | next page | page before (never a lap) |
| Trainer ride (TREC) | target page: − / + / step size; SKIP page: the pill; other pages: nothing | target page: the wheel | page | up = next, down = before | next page | page before |
| Set (strength) | kg / reps focus, DONE | kg / reps wheel | wheel | the focused value ± (outside the numbers) | menu | exercise list |
| Rest | skips the rest | nothing | nothing | rest ± | menu | exercise list |
| Summaries SUM / TSUM | SUM: done; TSUM: next page (last page DONE: done) | SUM: rows | page | page | next page | done |
| Run / ride summary (RSUM) | done | nothing | nothing | nothing | nothing | done |
| History entry | the list | nothing | nothing | entry before / after | nothing | the list |
| Today | the row | nothing | nothing | move | nothing | start list |
| Pair | a digit | nothing | nothing | digit ± | nothing | the digit before (never exits) |

While recording no swipe laps, pauses, saves, discards or exits; a page change goes through the lap / PR flash (the first swipe after a lap
used to only clear it). BACK (the key) is the only way out of the app.

**What Connect IQ delivers (Toybox.WatchUi.BehaviorDelegate / InputDelegate; on the fenix 8 partly unverified).** A behaviour comes first;
returning false passes the input on to `onTap` / `onSwipe` (23.11.: returning true from `onSelect` ate every tap on the fenix 8).
Tap: `onSelect` (false) then `onTap` (`CLICK_TYPE_TAP`). Drag: `onDrag` START / CONTINUE / STOP, about 15 a second on the fenix 8 / tactix
(forum CIQQA-4206). Flick / swipe up / down: the drags, then `onNextPage` / `onPreviousPage` (false) and `onSwipe`. Swipe right: the BACK
behaviour `onBack` (true: else the system leaves the app), no `onSwipe`. Swipe left: `onSwipe(SWIPE_LEFT)`. Hold: `onHold` / `onRelease`,
maybe `onMenu` (dropped while a finger is down). VERIFY: whether `DRAG_TYPE_START` comes at the touch (then rows light at once) or only once
the finger moves; whether `onTap` comes before or after `DRAG_TYPE_STOP` (both handled); the system's own swipe travel.

**Why paging while riding failed with 1.13.5** (code at a3d5fcc): (1) a swipe right came as `onBack` and was `E_BACK`
(`FlowDelegate.mc:199-200`, `Flow.mc:1913`), a **lap** on a data page (`Flow.mc:1955`) with its flash or lap page; (2) the next swipe only
cleared that flash (`Flow.mc:1910`); (3) a swipe left was `E_MENU`, nothing on a data page (`Flow.mc:1912`, `1936`), and on the trainer both
sideways swipes did nothing (`Flow.mc:1912-1918`); (4) sideways finger movement was dropped (`FlowDelegate.mc:279`): only the system's own
swipe recognition could page; (5) on lists a diagonal locked as a list drag at 8 px (`FlowDelegate.mc:274`) and the swipe was swallowed once
a row moved (`FlowDelegate.mc:222`, `244-246`, 500 ms); (6) feel: every MIP watch in step mode by display type (`RideframeApp.mc:96`), for
good (`RideframeApp.mc:212`), and row taps waited `PRESS_MS` plus the timer (`Flow.mc:120`, `FlowDelegate.mc:314`, `RideframeApp.mc:219`).

**Check on the fenix 8:**
1. MENU (start list, last row): the title's number and mode. `S` with about 10 to 30 ms is the expected case; `ST` means the lists' frames
   are slower than 60 ms (tell the number).
2. Start list: the row lights when the finger goes down (or flashes on the release); Ride opens right on the release.
3. A data page while riding: short swipes left / right / up / down, also slanted, each one page; a swipe right never laps (no lap banner,
   the lap count stays); BACK still laps.
4. History and Menu rows; a swipe right on the start list never leaves the app.
5. A flick on the exercise list coasts and stops on a row; a finger on it stops it.
6. Tests: `smokeTouch`, `perfTouch` (`ZzTouchTest.mc`), `perfInputs` (now with `touch`).

## 1.13.5: History, Calibrate, flat banners

**History.** 1.14.0: the first row of **History & settings** (1.13.6 – 1.13.x: a row of the start list). It is a list of
the last 10 activities, newest first. Each row shows the sport, and the centre row shows its day, time and distance (the trainer:
avg W; strength: sets). START (or a tap) opens one entry in the run / ride summary's layout: the day and time on top, three
numbers, the name, SENT / SAVED. UP / DOWN show the entry before / after. BACK or START returns to the list. BACK on the list
returns to the start list with History selected (1.13.6). An empty list shows "Nothing yet".
- After a save, the flow asks for the entry with `O_HIST` (after `O_SAVEACT` / `O_KEEP`). `RideframeApp.histKeep` makes it in its
  own `try` (`guard("hist", …)` on a throw) and writes Storage `"hist"`. The native save has already happened, so nothing here can
  block it.
- An entry is an Array of 15 values (`Flow.mc` `H_*`): `[sport, name, start s, local MMDDhhmm, moving s, m, avg HR, max HR,
  avg W, NP, kcal|kJ, laps|exercises, sets, uploaded 0/1, upload id]`. That is about 80 bytes each and under 1.2 KB for all ten.
  `setHist` drops anything not in this exact shape.
- SENT: `onActSent(200)` → `flow.histUp(id)` (the activity body's id), and strength's `sent(id, R_OK)`.

**Calibrate** (the power meter on the outdoor ride's own link, not the watch's own sensor). On PSCAN, once Connected, with a
meter that has the Cycling Power Control Point:
- UP / DOWN switch the one pill between NEXT and CALIBRATE, and the side arc shows 1 / 2.
- CALIBRATE opens "Crank down / No weight on the pedals". START sends it: CCCD 02 00 on 0x2A66, then write 0x0C, both queued like
  every other step.
- The screen shows "Calibrating", then either "OK / Offset n" (NEXT) or "Failed" with a reason (RETRY). The reason is "Try again",
  "Connection lost" or "Not supported"; Not supported shows NEXT and hides the option.
- Failed covers: no answer in `CAL_S` = 10 s, a refused write or subscription, answer result ≠ 1, or the link dropped.
- BACK returns to the connected screen.

**Banners.** The fuel banner, lap flash and PR flash draw from a cached layout (`gFb` / `gFl`): no per-frame allocation, no
`bigHead`. `smokeOutdoorLong` now rides the default pages (lap page and map page included) to 45:00 of moving time. At the second
each fuel banner appears (15:00, 30:00, 45:00), at the segment popup and at the first lap flashes, it draws every page.

VERIFY (1.13.5):
1. Compile: `Flow.histEntry` (array literals with mixed types), `RideframeApp.localStamp` (`Gregorian.info` FORMAT_SHORT `month as
   Number`), `TLink.calAns` (`v` a ByteArray), `Draw.drawHdet` / `sumBody`, `menu.indexOf(M_HIST)`.
2. BLE: does `registerProfile` take a third characteristic in the Cycling Power profile (cpm, Wahoo, 0x2A66)? If a profile is limited
   to fewer, drop the Wahoo one for the power meter. Do `getCharacteristic(uCpc)` and its CCCD exist on a Stages? Does the indication
   arrive through `onCharacteristicChanged`?
3. Does a Stages accept 0x0C over BLE (Stages documents "zero offset" from the Garmin head unit, which uses ANT+ or BLE CPS)? What
   offset range does it answer with?
4. `smokeOutdoorLong` (about 3000 s simulated, plus about 30 extra frames over all pages): does it stay under the simulator's
   10-minute test limit?

## VERIFY on the device (23.11., strength rework after the first fenix 8 run)

Not compiled here; the JS mirror (`js/watchflow.js`, `tools/watchflow-test.mjs`, `tools/watch-ui.cjs`) is green. On the Mac:

1. **Compile for all five**: `fr265`, `fr265s`, `fenix7pro`, `fenix7xpro`, `fenix8solar47mm` (Command Palette → Monkey C: Build
   for Device, or `monkeyc -d <id> -f monkey.jungle -o bin/rideframe-<id>.prg -y ~/garmin/developer_key.der`). Likely build
   errors in the new code: `WatchUi.DragEvent` / `DRAG_TYPE_*` names and `evt.getCoordinates()` in `FlowDelegate.onDrag`;
   `ds has :isTouchScreen` in `Draw.hasTouch`; Dictionary / Array casts in `Flow.saveOffer`, `Flow.sumEx`, `Flow.saveTpl`.
2. **Touch on the fenix 8 at all**: first the watch's own setting (Settings → System → Touch, and the per-activity /
   per-app touch toggle; a "touch off during activities" setting would explain the first run). `Draw.hasTouch()`
   (`DeviceSettings.isTouchScreen`) decides the DONE pill.
3. **Taps**: every list row (4 rows, tap zones ≥ 44 px), the DONE pill, kg / reps on the set screen, the rows of END, SAVEQ and the menu.
4. **Drag scroll** (`onDrag`, API 3.3.0): a list follows the finger, one row per 26 px on 260 px; lifting the finger does
   not also count as a tap or a swipe (`dragEnd`, 500 ms). If the fenix 8 sends no drag events, swipes still step one row.
5. **START held** (`KEY_ENTER`, 700 ms on the existing hold timer) switches kg / reps and is not taken by the system;
   START now fires on release (so a hold does not also log). A short START must still feel instant.
6. **BACK**: set / rest → the exercise list (never leaves the app); list → END when sets are logged; END → Discard asks again.
   BACK held still opens the menu. With nothing logged BACK goes back to the Exercises / workouts choice.
7. **Rest screen** on 260 px: heart rate, clock (`FONT_NUMBER_MEDIUM` when `getFontHeight` ≤ 0.2 S, else `NUMBER_MILD`),
   the exercise name, the last 3 sets, NEXT and SKIP do not touch or clip at the round edge; same on 280 / 360 / 416 px.
8. **Heart rate** on the set and rest screens updates (`Sensor` heart rate) and the summary shows avg / max.
9. **Save as workout**: after a free session "Save as workout" → the phone (strength page, Watch workouts; and Settings →
   Devices → Watch screens & workouts) shows it after the queue is sent; the watch lists it under Strength next start.
   A saved workout done as planned does not ask; with a skipped exercise it offers Update / Save as new / No.
10. **Front squat** appears in the list and uploads as `frontsquat` (Front squat on the phone).

### Indoor trainer (23.11.), most likely to fail first

Nothing of this ran on a watch or in the simulator; the JS mirror and the pretend KICKR are green.

1. **Build errors in the new files**: `TrainerBle.mc` (the `BleDelegate` method signatures and types, `new [n]b` ByteArray,
   `Uuid.equals`, the `registerProfile` dictionary, `results.next()` on the scan iterator, `getServiceUuids()` iterator),
   `Recorder.openTrainer` (`FitContributor.MESG_TYPE_RECORD`, `DATA_TYPE_UINT16`, `:nativeNum`), `Draw.drawTRec` (font lists,
   `Number` / `Float` mixes), the new `Flow` constructor arguments.
2. **Profile registration**: both `onProfileRegister` answers are `STATUS_SUCCESS` (`System.println` shows a status otherwise);
   with a failed one the trainer is not usable.
3. **Scan**: the KICKR CORE 2 shows by name (not only after a second result; `getDeviceName` may be null at first) and carries
   `0x1826`. A trainer paired to the phone or the watch's own sensors may hide or refuse (pair it nowhere else while testing).
4. **Connect**: `pairDevice` then `onConnectedStateChanged(CONNECTED)` within 12 s; `Device.equals` matches the paired device.
5. **Setup**: the two CCCD writes answer in `onDescriptorWrite`; Indoor Bike Data arrives each second (power, cadence on screen);
   the control point indicates `80 00 01` and `80 07 01`. If no indication comes, the 3 s fallback still sends targets: check
   the trainer follows them.
6. **ERG**: UP / DOWN change the resistance within about a second; quick presses end on the last target (latest wins);
   pause drops to 30 W, resume goes back.
7. **Another app**: with the laptop (`pure.html`) or the Wahoo app holding the trainer, the watch shows "Refuses control" and
   keeps the power reading if it gets it; closing the other app gives control back within about 5 s.
8. **Lost**: switch the trainer off mid-ride: "LOST, RECONNECTING", the clock goes on; back on: it reconnects (by itself or
   after the 15 s re-pair) and the target is sent again.
9. **Saved activity**: Garmin Connect shows an Indoor Cycling activity with heart rate; check whether power and cadence show as
   native power / cadence (the `:nativeNum` fields) or as app charts; the ride shows in RIDEFRAME Activities as an indoor ride with
   power, and once only after Strava passes it on.
10. **Finish / Discard**: the trainer is free afterwards (the laptop connects); BACK on the app's home closes it, no scan left on.
11. **Battery** over 60 minutes of ERG (BLE notifications every second, the 200 ms timer, heart rate).

## VERIFY on the device (24.11.: last time on the set screen, GPS on the fenix 8 Solar)

1. **Last time on the set screen** (`Draw.drawSet`, `Draw.lastSet`): last session's kg and reps for this set in `FONT_XTINY` on
   the "SET n OF m" row (y 0.315 S), above the kg / reps columns, pushed outward so they never touch the SET text; timed: the clock
   at x 0.735 S. White on MIP (`P.lbl`). They must not touch the big number font (`FONT_NUMBER_HOT`) on 260 px. First time: nothing.
2. **Exercise list sub line** (`Draw.pickSub` / `lastTxt`): "Last 80x8, 8, 6" with as many whole sets as fit in 0.7 S, then " ...".
3. **Last time without a phone** (`Flow.keepLast`, `O_KEEP`): finish a session with the phone away, start a new one: the set
   screen and the list show today's sets; after the upload the server's setup says the same (queued sessions go over a fresh setup).
4. **GPS on Dynamic SatIQ** (`Recorder.setGps` / `gpsConfig`): the options form `{ :acquisitionType => LOCATION_CONTINUOUS,
   :configuration => cfg }` (API 3.3.6), in the order `CONFIGURATION_SAT_IQ`, `..._GPS_GLONASS_GALILEO_BEIDOU_L1_L5`, `..._L1`, else
   the legacy `enableLocationEvents(LOCATION_CONTINUOUS, ...)`; every symbol checked with `has`, an exception falls back to the
   legacy call. VERIFY: `Position.hasConfigurationSupport(CONFIGURATION_SAT_IQ)` is true on the fenix 8 Solar 47 mm (forum reports
   say the simulator answers false for some new devices, then L1_L5 / L1 / legacy is used); `CONFIGURATION_GPS*` are documented
   as not supported on Dynamic SatIQ devices; the fr265 / fenix 7 Pro still compile (the `has` checks) and get a fix.
5. **Ready screen GPS state** (`Draw.drawReady`, `Recorder.onPosition`): "GPS search" (no callback yet or
   `QUALITY_NOT_AVAILABLE`), "GPS weak" in orange (`QUALITY_POOR` or `QUALITY_LAST_KNOWN`), "GPS ready" in green (usable / good).
   GPS goes on as soon as the ready screen of an outdoor sport shows: `RideframeApp.drain` runs `Recorder.sync` after every
   input and every 200 ms tick, and `sync` wants GPS on `S_READY` or while recording when `Sports.gps(sp, type)`.
   VERIFY: `Position.Info.accuracy` takes `QUALITY_LAST_KNOWN` before the first real fix (the docs list the constants only).
6. **No strength ready screen** (24.11.): Strength on the start menu opens Exercises / workouts (or the exercise list) at once and
   starts the session clock (and the optional native strength activity); BACK there goes to the start menu, which also takes the
   end of a finished or discarded session. With no setup yet the list says "Loading exercises / from the phone" until it comes.
7. **Heart rate** (`RideframeApp.sensorsOn`, `pollHr`, `onActive`): `Sensor.setEnabledSensors([SENSOR_HEARTRATE])` plus
   `Sensor.enableSensorType(SENSOR_ONBOARD_HEARTRATE)` (API 3.2.0, guarded with `has`, in try/catch); sensor events as before; when
   none brought a heart rate for 5 s, once a second `Activity.getActivityInfo().currentHeartRate`, else `Sensor.getInfo().heartRate`.
   `onActive` (API 4.2.3) turns the sensors on again when the app is back in the foreground. VERIFY: that the wrist heart rate
   reaches `onSensor` / `currentHeartRate` on the fenix 8 without a recording session; that defining `onActive` compiles on the
   older targets (it is simply never called there); whether a strength workout without the native activity gets a heart rate at all.
