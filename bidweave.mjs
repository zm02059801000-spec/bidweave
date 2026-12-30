#!/usr/bin/env node
import { readFileSync } from 'node:fs';

const usage = 'Usage: node bidweave.mjs --qty 800 [--to 2500] sample.csv [more.csv ...]';
const fields = ['sku', 'currency', 'supplier', 'unit_price', 'moq', 'pack_size', 'freight', 'one_time_fee'];
const maxDemand = 100_000;

function integer(value, name, max, min = 1) {
  const n = Number(value);
  if (!/^\d+$/.test(value) || n < min || n > max) {
    throw new Error(name + ' must be a whole number from ' + min + ' to ' + max);
  }
  return n;
}

function amount(value, name, places) {
  const [whole, fraction = ''] = value.split('.');
  if (!/^\d+(\.\d+)?$/.test(value) || fraction.length > places) {
    throw new Error(name + ' must be nonnegative with at most ' + places + ' decimal places');
  }
  return BigInt(whole + fraction.padEnd(places, '0'));
}

function decimal(scaled, places = 2) {
  const s = scaled.toString().padStart(places + 1, '0');
  return s.slice(0, -places) + '.' + s.slice(-places);
}

function options(args) {
  const files = [];
  let qty, to;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--qty') qty = integer(args[++i], arg, maxDemand);
    else if (arg === '--to') to = integer(args[++i], arg, maxDemand);
    else if (arg !== '-' && arg.startsWith('-')) throw new Error('Unknown option: ' + arg);
    else files.push(arg);
  }
  if (!files.length || !qty) throw new Error(usage);
  to ??= Math.max(2500, qty);
  if (to < qty) throw new Error('--to must cover --qty');
  return { qty, to, files };
}

// A quote may contain commas or doubled quotation marks. Each quote occupies one line.
function cells(line) {
  const row = [];
  const field = /(?:"((?:[^"]|"")*)"|([^",]*))(?:,|$)/y;
  while (true) {
    const match = field.exec(line);
    if (!match) throw new Error('Malformed CSV field');
    row.push((match[1] ?? match[2]).replaceAll('""', '"').trim());
    if (!match[0].endsWith(',')) return row;
  }
}

function readQuotes(files) {
  const offers = [];
  const names = new Set();
  for (const file of files) {
    const csv = readFileSync(file === '-' ? 0 : file, 'utf8').replace(/^\uFEFF/, '');
    let header;
    const before = offers.length;
    for (const [index, line] of csv.split(/\r\n?|\n/).entries()) {
      if (!line.trim()) continue;
      try {
        if (/[\x00-\x1F\x7F-\x9F\uFFFD]/.test(line)) throw new Error('Use printable UTF-8 text');
        const values = cells(line);
        if (!header) {
          header = values;
          if (header.length !== fields.length || !fields.every(f => header.includes(f))) {
            throw new Error('Use columns: ' + fields.join(','));
          }
          continue;
        }
        if (values.length !== header.length) throw new Error('Wrong column count');
        const row = Object.fromEntries(header.map((key, i) => [key, values[i]]));
        const { sku, currency, supplier } = row;
        if (!sku || !supplier) throw new Error('Missing SKU or supplier');
        if (!/^[A-Z]{3}$/.test(currency)) throw new Error('Use a three-letter uppercase currency code');
        if (offers.length && (offers[0].sku !== sku || offers[0].currency !== currency)) {
          throw new Error('All quotes must share one SKU and currency');
        }
        if (names.has(supplier.toLowerCase())) throw new Error('Duplicate supplier: ' + supplier);
        if (offers.length === 100) throw new Error('Limit: 100 quotes');
        names.add(supplier.toLowerCase());
        offers.push({
          sku, currency, supplier,
          price: amount(row.unit_price, 'unit_price', 4),
          moq: integer(row.moq, 'moq', 1_000_000_000, 0),
          pack: integer(row.pack_size, 'pack_size', 1_000_000_000),
          freight: amount(row.freight, 'freight', 2),
          fee: amount(row.one_time_fee, 'one_time_fee', 2)
        });
      } catch (err) {
        throw new Error(file + ':' + (index + 1) + ': ' + err.message);
      }
    }
    if (offers.length === before) throw new Error(file + ': no quotes found');
  }
  if (offers.length < 2) throw new Error('Provide quotes from at least two suppliers');
  return offers;
}

function cost(offer, qty) {
  const ordered = Math.ceil(Math.max(offer.moq, qty) / offer.pack) * offer.pack;
  const goods = (offer.price * BigInt(ordered) + 50n) / 100n;
  return { ordered, goods, total: goods + offer.freight + offer.fee };
}

function negotiation(quote, best) {
  const { offer, ordered, goods } = quote;
  const budget = best - offer.freight - offer.fee;
  const freightCap = best - goods - offer.fee;
  // In ten-thousandths, 49 above the cent still rounds down. At 50 it rounds up.
  const unit = budget < 0n ? 'infeasible' : decimal((budget * 100n + 49n) / BigInt(ordered), 4);
  const freight = freightCap < 0n ? 'infeasible' : decimal(freightCap);
  return offer.supplier + ' | unit: ' + unit + ' | freight: ' + freight;
}

function printBands(offers, to) {
  let start = 1;
  let previous;
  function print(end) {
    const interval = start === end ? String(start) : start + '-' + end;
    console.log(interval + ' | ' + previous.map(o => o.supplier).join(' = '));
  }
  // Check every integer: pack rounding can make a supplier lose and then win again.
  for (let qty = 1; qty <= to; qty++) {
    let low;
    let winners = [];
    for (const o of offers) {
      const { total } = cost(o, qty);
      if (low === undefined || total < low) {
        winners = [o];
        low = total;
      } else if (total === low) winners.push(o);
    }
    if (previous && (previous.length !== winners.length || previous.some((o, i) => o !== winners[i]))) {
      print(qty - 1);
      start = qty;
    }
    previous = winners;
  }
  print(to);
}

function compare({ qty, to, files }) {
  const offers = readQuotes(files);
  const quotes = offers.map(offer => ({ offer, ...cost(offer, qty) }));
  quotes.sort((a, b) => a.total < b.total ? -1 : a.total > b.total ? 1 : 0);
  const best = quotes[0].total;
  console.log('BidWeave | SKU ' + offers[0].sku + ' | ' + offers[0].currency + ' | demand ' + qty);
  console.log('Supplier | Ordered | Surplus | Goods | Freight | Fee | Total | Above best');
  for (const { offer, ordered, goods, total } of quotes) {
    console.log([offer.supplier, ordered, ordered - qty, decimal(goods), decimal(offer.freight),
      decimal(offer.fee), decimal(total), decimal(total - best)].join(' | '));
  }
  console.log('\nMatch or beat the best total by changing ONE term (maximum acceptable):');
  const runners = quotes.filter(q => q.total > best);
  if (!runners.length) console.log('All suppliers tied.');
  for (const q of runners) console.log(negotiation(q, best));
  console.log('\nDemand | Lowest total (= indicates a tie)');
  printBands(offers, to);
}

const args = process.argv.slice(2);
if (args.includes('--help')) console.log(usage);
else {
  try {
    compare(options(args));
  } catch (err) {
    console.error('BidWeave: ' + err.message);
    process.exitCode = 1;
  }
}
