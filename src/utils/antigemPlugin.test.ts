import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT_DIR = path.resolve(import.meta.dirname, '..', '..');

test('antigem-plugins.json and hisab-kitab/manifest.json match AntiGem V3 repository structure', () => {
  const indexPath = path.join(ROOT_DIR, 'antigem-plugins.json');
  assert.equal(fs.existsSync(indexPath), true, 'antigem-plugins.json must exist at repository root');

  const indexJson = JSON.parse(fs.readFileSync(indexPath, 'utf-8'));
  assert.equal(indexJson.name, 'Hisab-Kitab');
  assert.equal(Array.isArray(indexJson.plugins), true);
  assert.equal(indexJson.plugins.length >= 1, true);

  const entry = indexJson.plugins.find((p: { id: string }) => p.id === 'hisab-kitab');
  assert.ok(entry, 'Plugin entry with id "hisab-kitab" must exist');
  assert.equal(entry.path, 'hisab-kitab');
  assert.equal(entry.version, '1.0.0');
  assert.equal(entry.icon, 'icon.png');

  const pluginDir = path.join(ROOT_DIR, entry.path);
  const manifestPath = path.join(pluginDir, 'manifest.json');
  assert.equal(fs.existsSync(manifestPath), true, 'hisab-kitab/manifest.json must exist');

  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf-8'));
  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.id, entry.id);
  assert.equal(manifest.version, entry.version);
  assert.equal(manifest.name, entry.name);
  assert.deepEqual(manifest.permissions, ['storage']);
  assert.equal(manifest.background?.service_worker, 'worker.js');

  assert.equal(
    fs.existsSync(path.join(pluginDir, manifest.background.service_worker)),
    true,
    'hisab-kitab/worker.js must exist'
  );
  assert.equal(
    fs.existsSync(path.join(pluginDir, entry.icon)),
    true,
    'hisab-kitab/icon.png must exist'
  );
  assert.equal(
    fs.existsSync(path.join(pluginDir, 'skills', 'hisab-kitab.md')),
    true,
    'hisab-kitab/skills/hisab-kitab.md must exist'
  );
});
