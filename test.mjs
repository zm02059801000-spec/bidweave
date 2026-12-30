import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const folder = fileURLToPath(new URL('.', import.meta.url));
const header = 'sku,currency,supplier,unit_price,moq,pack_size,freight,one_time_fee';

function cli(args, input) {
  const result = spawnSync(process.execPath, ['bidweave.mjs', ...args], {
    cwd: folder, encoding: 'utf8', input, timeout: 10000
  });
  if (result.error) throw result.error;
  return result;
}

function successful(args, input) {
  const r = cli(args, input);
  assert.equal(r.status, 0, r.stderr);
  return r.stdout;
}

test('sample: invoice totals, negotiation ceilings and tied crossover', () => {
  const out = successful(['--qty', '800', 'sample.csv']);
  for (const line of [
    'Atlas | 800 | 0 | 1920.00 | 100.00 | 0.00 | 2020.00 | 0.00',
    'Beacon | 1000 | 200 | 1800.00 | 500.00 | 0.00 | 2300.00 | 280.00',
    'Cobalt | 1500 | 700 | 2250.00 | 1100.00 | 0.00 | 3350.00 | 1330.00',
    'Beacon | unit: 1.5200 | freight: 220.00',
    'Cobalt | unit: 0.6133 | freight: infeasible',
    '1-916 | Atlas', '917-1999 | Beacon', '2000 | Beacon = Cobalt', '2001-2500 | Cobalt'
  ]) assert.ok(out.split('\n').includes(line), line);
});

test('combine files, accept a BOM and quoted supplier, round MOQ to a pack, add fixed fee once', () => {
  const input = '\uFEFF' + header + '\r\nBX-25,USD,"Delta, ""East""",2.3456,11,5,0.26,2.01\r\n';
  const out = successful(['--qty', '10', '--to', '10', 'sample.csv', '-'], input);
  assert.ok(out.includes('Delta, "East" | 15 | 5 | 35.18 | 0.26 | 2.01 | 37.45 | 0.00'));
});

test('round exact half cents up at line level and keep unit ceilings precise', () => {
  const input = [header, 'S,USD,A,0.0050,0,1,0,0', 'S,USD,B,0.0150,0,1,0,0'].join('\n');
  const out = successful(['--qty', '1', '--to', '1', '-'], input);
  assert.ok(out.includes('A | 1 | 0 | 0.01 | 0.00 | 0.00 | 0.01 | 0.00'));
  assert.ok(out.includes('B | unit: 0.0149 | freight: infeasible'));
});

test('pack steps can switch winners more than once', () => {
  const input = [header, 'S,USD,Case,0.80,0,5,0,0', 'S,USD,Each,1,0,1,0,0'].join('\n');
  const out = successful(['--qty', '4', '--to', '10', '-'], input);
  assert.ok(out.includes('All suppliers tied.'));
  assert.ok(out.endsWith('1-3 | Each\n4 | Case = Each\n5 | Case\n6-7 | Each\n8 | Case = Each\n9-10 | Case\n'));
});

test('reject invalid inputs before emitting a partial report', () => {
  for (const [line, error] of [
    ['OTHER,USD,D,1,1,1,0,0', /SKU and currency/],
    ['BX-25,EUR,D,1,1,1,0,0', /SKU and currency/],
    ['BX-25,USD,atlas,1,1,1,0,0', /Duplicate supplier/],
    ['BX-25,USD,D,1,1,0,0,0', /pack_size/],
    ['BX-25,USD,D,1.00001,1,1,0,0', /unit_price/],
    ['BX-25,USD,D,1,1,1,0.001,0', /freight/],
    ['BX-25,USD,D,1,1,1,0,-2', /one_time_fee/],
    ['BX-25,USD,"Oops,1,1,1,0,0', /Malformed CSV/]
  ]) {
    const r = cli(['--qty', '1', 'sample.csv', '-'], header + '\n' + line);
    assert.equal(r.status, 1);
    assert.equal(r.stdout, '');
    assert.match(r.stderr, error);
  }
});
