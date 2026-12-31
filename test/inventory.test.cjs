const test = require('node:test');
const assert = require('node:assert');
const { parseInventory, maskSerial, mediaType, healthFromCode } = require('../dist/shared/inventory');

test('missing values stay null or unknown, never zero', () => {
  const [d] = parseInventory('{"disks":[{}]}').disks;
  assert.strictEqual(d.sizeBytes, null);
  assert.strictEqual(d.number, null);
  assert.strictEqual(d.windowsHealth, 'unknown');
  assert.strictEqual(d.media, 'unknown');
  assert.strictEqual(d.isSystem, null);
});

test('maps Windows codes', () => {
  assert.strictEqual(mediaType(4, 17), 'NVMe');
  assert.strictEqual(mediaType(3, 11), 'HDD');
  assert.strictEqual(healthFromCode(2), 'critical');
  assert.strictEqual(healthFromCode(5), 'unknown');
});

test('masks serial numbers', () => {
  assert.strictEqual(maskSerial('ABCD12345'), '••••2345');
  assert.strictEqual(maskSerial('123'), '••••');
  assert.strictEqual(maskSerial(null), null);
});

test('rejects invalid helper output and drops broken partitions', () => {
  assert.throws(() => parseInventory('{}'));
  assert.throws(() => parseInventory('not json'));
  assert.deepStrictEqual(parseInventory('{"disks":[{"partitions":[{"number":1}]}]}').disks[0].partitions, []);
});
