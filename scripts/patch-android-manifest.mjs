import fs from 'node:fs';
import path from 'node:path';

const manifestPath = path.resolve(
  process.env.ANDROID_MANIFEST_PATH || 'android/app/src/main/AndroidManifest.xml'
);

if (!fs.existsSync(manifestPath)) {
  console.error(`[patch-android-manifest] ERROR: Manifest not found at ${manifestPath}`);
  process.exit(1);
}

let xml = fs.readFileSync(manifestPath, 'utf8');
const changes = [];

// Ensure <uses-permission> declarations exist as direct children of <manifest> (before <application)
const permissionsToEnsure = [
  'android.permission.INTERNET',
  'android.permission.RECORD_AUDIO',
];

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

for (const perm of permissionsToEnsure) {
  const rootPrefix = getManifestRootPrefix(xml);
  const permRegex = new RegExp(`<uses-permission[^>]*android:name=["']${perm.replace(/\./g, '\\.')}["'][^>]*/?>`);
  if (!permRegex.test(rootPrefix)) {
    xml = insertBeforeApplication(xml, `    <uses-permission android:name="${perm}" />`);
    changes.push(`Added permission: ${perm}`);
  }
}

// Ensure a <queries> block exists as a direct child of <manifest> (never inside <application>)
const queriesActionsToEnsure = [
  'android.speech.RecognitionService',
  'android.intent.action.TTS_SERVICE',
];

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

let queriesRange = findTopLevelQueriesRange(xml);

if (!queriesRange) {
  const intentLines = queriesActionsToEnsure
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
  for (const action of queriesActionsToEnsure) {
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

fs.writeFileSync(manifestPath, xml, 'utf8');

if (changes.length > 0) {
  console.log(`[patch-android-manifest] Patched ${manifestPath}:\n  - ${changes.join('\n  - ')}`);
} else {
  console.log(`[patch-android-manifest] Verified ${manifestPath}: all required permissions and <queries> intents already present.`);
}
