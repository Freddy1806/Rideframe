// The Android shell and Health Connect (8.12.): what the merged manifest will ask for, checked statically (no Android SDK here; the
// CI build .github/workflows/android.yml is the real check). The plugin @capgo/capacitor-health declares read + write for every type
// it supports; app/android's manifest removes each one but READ_SLEEP. The plugin part needs app/node_modules (npm ci in app/).
// Usage: node --test tools/android-health-test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const R = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const PLUGIN = 'app/node_modules/@capgo/capacitor-health/android/src/main/AndroidManifest.xml';
const app = R('app/android/app/src/main/AndroidManifest.xml'), uses = [...app.matchAll(/<uses-permission\s+android:name="([^"]+)"([^>]*)\/>/g)].map(m => ({ n: m[1], remove: /tools:node="remove"/.test(m[2]) }));

test('the app asks Health Connect for READ_SLEEP only; every other health permission of the plugin is removed', { skip: !existsSync(new URL('../' + PLUGIN, import.meta.url)) && 'app/node_modules missing' }, () => {
  const plugin = R(PLUGIN), theirs = [...plugin.matchAll(/android:name="(android\.permission\.health\.[A-Z0-9_]+)"/g)].map(m => m[1]);
  assert.ok(theirs.includes('android.permission.health.READ_SLEEP') && theirs.length > 10, 'the plugin declares its list');
  const merged = new Set(theirs); for (const u of uses) if (u.remove) merged.delete(u.n); else merged.add(u.n);
  assert.deepEqual([...merged].filter(n => n.startsWith('android.permission.health.')), ['android.permission.health.READ_SLEEP']);
  assert.ok(!uses.some(u => u.n === 'android.permission.health.READ_SLEEP' && u.remove));
  assert.ok(!uses.some(u => u.n.includes('READ_HEALTH_DATA_HISTORY') && !u.remove), 'no history permission');
  // what the plugin brings and the app relies on: the rationale entry points and the Health Connect package query
  assert.match(plugin, /androidx\.health\.ACTION_SHOW_PERMISSIONS_RATIONALE/); assert.match(plugin, /android\.intent\.action\.VIEW_PERMISSION_USAGE/);
  assert.match(plugin, /android\.intent\.category\.HEALTH_PERMISSIONS/); assert.match(plugin, /<package android:name="com\.google\.android\.apps\.healthdata"/);
  assert.match(R('app/node_modules/@capgo/capacitor-health/android/src/main/java/app/capgo/plugin/health/PermissionsRationaleActivity.kt'), /"health_connect_privacy_policy_url"/);
});

test('the shell: plugin included on Android, minSdk 26, the privacy page of the live server, the tools namespace', () => {
  const cfg = JSON.parse(R('app/capacitor.config.json')), host = new URL(cfg.server.url).host;
  assert.ok(cfg.android.includePlugins.includes('@capgo/capacitor-health'));
  assert.ok(+/minSdkVersion = (\d+)/.exec(R('app/android/variables.gradle'))[1] >= 26, 'Health Connect needs API 26');
  assert.equal(/name="health_connect_privacy_policy_url"[^>]*>([^<]+)</.exec(R('app/android/app/src/main/res/values/strings.xml'))[1], `https://${host}/datenschutz.html`);
  assert.match(app, /xmlns:tools="http:\/\/schemas\.android\.com\/tools"/);
  assert.match(R('app/android/capacitor.settings.gradle'), /@capgo\/capacitor-health\/android/); assert.match(R('app/android/app/capacitor.build.gradle'), /:capgo-capacitor-health/);
  assert.doesNotMatch(R('datenschutz.html'), /<script/i, 'the plugin\'s WebView runs without JavaScript');
});
