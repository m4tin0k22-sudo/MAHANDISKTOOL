const test = require('node:test');
const assert = require('node:assert');
const { validate, isDestructive, cleanSettings } = require('../dist/shared/validate');
const { interpret, metrics } = require('../dist/shared/health');

test('rejects unknown commands and bad arguments', () => {
  assert.throws(() => validate('shell', {}));
  assert.throws(() => validate('toString', {}));
  assert.throws(() => validate('check', { disk: 0, id: 'x', letter: 'C:\\ & del', fix: false }));
  assert.throws(() => validate('smart', { disk: -1 }));
});
test('drops unexpected fields', () => {
  assert.deepStrictEqual(validate('smart', { disk: 1, extra: 'x' }).args, { disk: 1 });
});
test('marks data-changing commands', () => {
  for (const c of ['format', 'convert', 'createPartition', 'deletePartition', 'writebench']) assert.ok(isDestructive(c, {}));
  assert.ok(isDestructive('check', { fix: true }));
  assert.ok(!isDestructive('check', { fix: false }));
  assert.ok(!isDestructive('scan', {}));
});
test('health is unknown without data and warns on pending sectors', () => {
  assert.strictEqual(interpret(null).health, 'unknown');
  const s = { counters: null, nvme: null, notes: [], ata: { predictFailure: false, attributes: [{ id: 197, prefail: false, value: 100, worst: 100, threshold: 0, raw: 8 }] } };
  assert.strictEqual(interpret(s).health, 'warning');
  assert.strictEqual(metrics(s).reallocated, null);
});
test('clamps settings', () => {
  assert.deepStrictEqual(cleanSettings({ slowMs: 1, blockKb: 1e9 }), { slowMs: 20, blockKb: 8192, maxMbps: 0 });
});
