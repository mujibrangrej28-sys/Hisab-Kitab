import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PERMISSIONS_TO_ENSURE = [
  'android.permission.INTERNET',
  'android.permission.RECORD_AUDIO',
];

const QUERIES_ACTIONS_TO_ENSURE = [
  'android.speech.RecognitionService',
  'android.intent.action.TTS_SERVICE',
];

const MAIN_ACTIVITY_TAG_REGEX = /<activity\b[^>]*android:name="[^"]*MainActivity"[^>]*\/?>/;
const SCREEN_ORIENTATION_ATTR_REGEX = /android:screenOrientation\s*=\s*["'][^"']*["']/;
const PORTRAIT_ATTR = 'android:screenOrientation="portrait"';

function insertBeforeApplication(source, snippet) {
  const appMatch = source.match(/<application\b/);
  if (appMatch && typeof appMatch.index === 'number') {
    const idx = appMatch.index;
    const before = source.slice(0, idx);
    const after = source.slice(idx);
    const needsNewline = !before.endsWith('\n');
    return `${before}${needsNewline ? '\n' : ''}${snippet}\n\n    ${after.trimStart()}`;
  }
  const closeIdx = source.lastIndexOf('</manifest>');
  if (closeIdx === -1) {
    throw new Error('Closing </manifest> tag not found in AndroidManifest.xml');
  }
  return `${source.slice(0, closeIdx)}${snippet}\n</manifest>\n`;
}

// Compute the manifest header section before <application> so checks strictly verify direct-child placement
function getManifestRootPrefix(source) {
  const appMatch = source.match(/<application\b/);
  return appMatch && typeof appMatch.index === 'number'
    ? source.slice(0, appMatch.index)
    : source;
}

// Find a <queries>...</queries> block strictly outside <application>...</application>
function findTopLevelQueriesRange(source) {
  const appOpen = source.search(/<application\b/);
  const appClose = source.lastIndexOf('</application>');
  const queriesRegex = /<queries\b[^>]*>[\s\S]*?<\/queries>/g;
  let match;
  while ((match = queriesRegex.exec(source)) !== null) {
    const start = match.index;
    const insideApp = appOpen !== -1 && appClose !== -1 && start > appOpen && start < appClose;
    if (!insideApp) {
      return { start, end: start + match[0].length, content: match[0] };
    }
  }
  return null;
}

function applyAndroidManifestPatches(inputXml) {
  if (typeof inputXml !== 'string') {
    throw new Error('AndroidManifest XML input must be a string');
  }

  let xml = inputXml;
  const changes = [];

  // Ensure <uses-permission> declarations exist as direct children of <manifest> (before <application>)
  for (const perm of PERMISSIONS_TO_ENSURE) {
    const rootPrefix = getManifestRootPrefix(xml);
    const permRegex = new RegExp(`<uses-permission[^>]*android:name=["']${perm.replace(/\./g, '\\.')}["'][^>]*/?>`);
    if (!permRegex.test(rootPrefix)) {
      xml = insertBeforeApplication(xml, `    <uses-permission android:name="${perm}" />`);
      changes.push(`Added permission: ${perm}`);
    }
  }

  // Ensure a <queries> block exists as a direct child of <manifest> (never inside <application>)
  const queriesRange = findTopLevelQueriesRange(xml);

  if (!queriesRange) {
    const intentLines = QUERIES_ACTIONS_TO_ENSURE
      .map(
        (action) =>
          `        <intent>\n            <action android:name="${action}" />\n        </intent>`
      )
      .join('\n');
    const queriesBlock = `    <queries>\n${intentLines}\n    </queries>`;
    xml = insertBeforeApplication(xml, queriesBlock);
    changes.push('Added top-level <queries> block with RecognitionService and TTS_SERVICE');
  } else {
    let updatedQueries = queriesRange.content;
    for (const action of QUERIES_ACTIONS_TO_ENSURE) {
      const actionRegex = new RegExp(`android:name=["']${action.replace(/\./g, '\\.')}["']`);
      if (!actionRegex.test(updatedQueries)) {
        const intentBlock = `\n        <intent>\n            <action android:name="${action}" />\n        </intent>`;
        updatedQueries = updatedQueries.replace(/<\/queries>/, `${intentBlock}\n    </queries>`);
        changes.push(`Added <queries> intent: ${action}`);
      }
    }
    if (updatedQueries !== queriesRange.content) {
      xml = xml.slice(0, queriesRange.start) + updatedQueries + xml.slice(queriesRange.end);
    }
  }

  // Strictly lock only the MainActivity opening tag to upright portrait orientation
  const mainActivityMatch = xml.match(MAIN_ACTIVITY_TAG_REGEX);
  if (!mainActivityMatch || typeof mainActivityMatch.index !== 'number') {
    throw new Error(
      'MainActivity <activity> tag not found in AndroidManifest.xml — cannot apply portrait lock.'
    );
  }

  const originalTag = mainActivityMatch[0];
  let updatedTag;

  if (SCREEN_ORIENTATION_ATTR_REGEX.test(originalTag)) {
    updatedTag = originalTag.replace(SCREEN_ORIENTATION_ATTR_REGEX, PORTRAIT_ATTR);
    if (updatedTag !== originalTag) {
      changes.push(`Updated MainActivity orientation to ${PORTRAIT_ATTR}`);
    }
  } else if (originalTag.endsWith('/>')) {
    const beforeClose = originalTag.slice(0, -2);
    const separator = /\s$/.test(beforeClose) ? '' : ' ';
    updatedTag = `${beforeClose}${separator}${PORTRAIT_ATTR} />`;
    changes.push(`Locked MainActivity to upright portrait (${PORTRAIT_ATTR})`);
  } else {
    const beforeClose = originalTag.slice(0, -1);
    updatedTag = `${beforeClose} ${PORTRAIT_ATTR}>`;
    changes.push(`Locked MainActivity to upright portrait (${PORTRAIT_ATTR})`);
  }

  if (updatedTag !== originalTag) {
    xml =
      xml.slice(0, mainActivityMatch.index) +
      updatedTag +
      xml.slice(mainActivityMatch.index + originalTag.length);
  }

  return { xml, changes };
}

/**
 * Pure XML patcher for AndroidManifest.xml.
 * Ensures INTERNET, RECORD_AUDIO, top-level <queries> (RecognitionService + TTS_SERVICE),
 * and strictly locks MainActivity to android:screenOrientation="portrait".
 *
 * @param {string} xml
 * @returns {string}
 */
export function patchAndroidManifestXml(xml) {
  return applyAndroidManifestPatches(xml).xml;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const manifestPath = path.resolve(
    process.env.ANDROID_MANIFEST_PATH || 'android/app/src/main/AndroidManifest.xml'
  );

  if (!fs.existsSync(manifestPath)) {
    console.error(`[patch-android-manifest] ERROR: Manifest not found at ${manifestPath}`);
    process.exit(1);
  }

  try {
    const sourceXml = fs.readFileSync(manifestPath, 'utf8');
    const { xml, changes } = applyAndroidManifestPatches(sourceXml);
    fs.writeFileSync(manifestPath, xml, 'utf8');

    if (changes.length > 0) {
      console.log(`[patch-android-manifest] Patched ${manifestPath}:\n  - ${changes.join('\n  - ')}`);
    } else {
      console.log(
        `[patch-android-manifest] Verified ${manifestPath}: all required permissions, <queries> intents, and MainActivity portrait lock (${PORTRAIT_ATTR}) already present.`
      );
    }
  } catch (err) {
    console.error(
      `[patch-android-manifest] ERROR: ${err instanceof Error ? err.message : String(err)}`
    );
    process.exit(1);
  }
}
