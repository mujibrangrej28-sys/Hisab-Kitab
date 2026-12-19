import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { patchAndroidManifestXml } from '../../scripts/patch-android-manifest.mjs';

const CAPACITOR_MANIFEST = `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">

    <application
        android:allowBackup="true"
        android:icon="@mipmap/ic_launcher"
        android:label="@string/app_name"
        android:theme="@style/AppTheme">

        <activity
            android:configChanges="orientation|keyboardHidden|keyboard|screenSize|locale|smallestScreenSize|screenLayout|uiMode"
            android:name=".MainActivity"
            android:label="@string/title_activity_main"
            android:theme="@style/AppTheme.NoActionBarLaunch"
            android:launchMode="singleTask"
            android:exported="true">

            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>

        </activity>

    </application>

</manifest>
`;

describe('patchAndroidManifestXml', () => {
  it('adds android:screenOrientation="portrait" to multi-line Capacitor MainActivity while preserving existing attributes', () => {
    const result = patchAndroidManifestXml(CAPACITOR_MANIFEST);

    const mainActivityMatch = result.match(/<activity\b[^>]*android:name="[^"]*MainActivity"[^>]*\/?>/);
    assert.ok(mainActivityMatch, 'MainActivity tag should be present');

    const tag = mainActivityMatch[0];
    assert.ok(tag.includes('android:screenOrientation="portrait"'), 'portrait orientation must be added');
    assert.ok(tag.includes('android:exported="true"'), 'android:exported="true" must be preserved');
    assert.ok(
      tag.includes(
        'android:configChanges="orientation|keyboardHidden|keyboard|screenSize|locale|smallestScreenSize|screenLayout|uiMode"'
      ),
      'android:configChanges must be preserved'
    );
    assert.ok(tag.includes('android:launchMode="singleTask"'), 'android:launchMode must be preserved');
    assert.ok(tag.includes('android:theme="@style/AppTheme.NoActionBarLaunch"'), 'android:theme must be preserved');
  });

  it('is 100% idempotent when run twice (exactly one android:screenOrientation="portrait")', () => {
    const once = patchAndroidManifestXml(CAPACITOR_MANIFEST);
    const twice = patchAndroidManifestXml(once);

    assert.equal(twice, once, 'second run must produce identical XML');
    const occurrences = twice.match(/android:screenOrientation\s*=/g) || [];
    assert.equal(occurrences.length, 1, 'must have exactly one screenOrientation attribute');
    assert.ok(twice.includes('android:screenOrientation="portrait"'));
  });

  it('replaces existing android:screenOrientation="unspecified" cleanly with "portrait"', () => {
    const xmlWithUnspecified = CAPACITOR_MANIFEST.replace(
      'android:exported="true">',
      'android:screenOrientation="unspecified"\n            android:exported="true">'
    );

    const result = patchAndroidManifestXml(xmlWithUnspecified);
    assert.ok(result.includes('android:screenOrientation="portrait"'));
    assert.ok(!result.includes('android:screenOrientation="unspecified"'));
    const occurrences = result.match(/android:screenOrientation\s*=/g) || [];
    assert.equal(occurrences.length, 1);
  });

  it('leaves neighboring OtherActivity untouched and keeps self-closing MainActivity valid XML', () => {
    const xmlWithOtherAndSelfClosing = `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
    <application android:label="@string/app_name">
        <activity android:name=".OtherActivity" android:screenOrientation="sensor" android:exported="false" />
        <activity android:name="\${applicationId}.MainActivity" android:exported="true"/>
    </application>
</manifest>
`;

    const result = patchAndroidManifestXml(xmlWithOtherAndSelfClosing);

    assert.ok(
      result.includes(
        '<activity android:name=".OtherActivity" android:screenOrientation="sensor" android:exported="false" />'
      ),
      'neighboring OtherActivity tag must remain completely unchanged'
    );
    assert.ok(
      result.includes(
        '<activity android:name="${applicationId}.MainActivity" android:exported="true" android:screenOrientation="portrait" />'
      ),
      'self-closing MainActivity tag must stay valid and self-closing'
    );
  });

  it('keeps RECORD_AUDIO, INTERNET, and top-level <queries> (RecognitionService & TTS_SERVICE) intact', () => {
    const result = patchAndroidManifestXml(CAPACITOR_MANIFEST);

    const appIdx = result.indexOf('<application');
    const manifestHeader = result.slice(0, appIdx);

    assert.ok(manifestHeader.includes('<uses-permission android:name="android.permission.INTERNET" />'));
    assert.ok(manifestHeader.includes('<uses-permission android:name="android.permission.RECORD_AUDIO" />'));
    assert.ok(manifestHeader.includes('<queries>'));
    assert.ok(manifestHeader.includes('</queries>'));
    assert.ok(manifestHeader.includes('<action android:name="android.speech.RecognitionService" />'));
    assert.ok(manifestHeader.includes('<action android:name="android.intent.action.TTS_SERVICE" />'));
  });

  it('throws an explicit error when MainActivity <activity> tag is missing', () => {
    const missingMainActivityXml = `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
    <application android:label="@string/app_name">
        <activity android:name=".SecondaryActivity" android:exported="false" />
    </application>
</manifest>
`;

    assert.throws(
      () => patchAndroidManifestXml(missingMainActivityXml),
      /MainActivity/i
    );
  });
});
