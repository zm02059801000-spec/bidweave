[Open the free calculator](https://zm02059801000-spec.github.io/bidweave/) · [Download the offline edition](https://github.com/zm02059801000-spec/bidweave/releases/latest) · [中文说明](中文说明.md)

# BidWeave · Single-SKU quote comparison

![Illustrative comparison of three supplier quotes](card.png)

You need 800 units. A supplier quotes $1.50 per unit and another quotes $2.40. Which purchase order costs less?

Use this free command-line tool to compare supplier CSVs, find the quantities at which the cheapest supplier changes, and calculate a price or freight target for your next negotiation. It runs locally with Node.js 18 or newer, uses only built-in modules and makes no network requests.

## Try the example

Download the files, open a terminal in their folder and run:

```sh
node bidweave.mjs --qty 800 --to 2500 sample.csv
```

These fictional offers all use USD and have a pack size of one.

| Supplier | Unit quote | Minimum | Ordered | Freight | Order total |
| --- | ---: | ---: | ---: | ---: | ---: |
| Atlas | $2.40 | 100 | 800 | $100 | **$2,020** |
| Beacon | $1.80 | 1,000 | 1,000 | $500 | $2,300 |
| Cobalt | $1.50 | 1,500 | 1,500 | $1,100 | $3,350 |

**Atlas saves $280 against Beacon** at 800 units. Beacon can match Atlas by dropping its unit price to $1.5200 with freight held at $500, or cutting freight to $220 with its $1.80 price unchanged.

The results change with demand:

```text
1-916 | Atlas
917-1999 | Beacon
2000 | Beacon = Cobalt
2001-2500 | Cobalt
```

Each range includes both endpoints. The tool checks every whole quantity from 1 through `--to` because pack rounding can make the same supplier lose and regain first place.

## Compare your own quotes

Copy [sample.csv](sample.csv) and replace its rows. You can also combine files. Each needs a header and at least one quote.

```sh
node bidweave.mjs --qty 1200 --to 5000 north.csv south.csv
```

Use `-` as a filename to read CSV from standard input. The default scan ends at 2,500 or the requested quantity, whichever is larger. Both quantity arguments accept integers from 1 through 100,000. The upper bound must cover the requested quantity.

| Column | Required value |
| --- | --- |
| `sku` | Same item code on every row. |
| `currency` | Same three-letter uppercase code throughout. Use a currency with two decimal places. |
| `supplier` | Unique quote label, ignoring case. Use distinct labels for alternatives from the same supplier. |
| `unit_price` | Price per unit, up to four decimal places. |
| `moq` | Minimum order quantity in units. Use 0 for no minimum. |
| `pack_size` | Units per pack. Use 1 for individual units. |
| `freight` | Flat shipping charge for one order, up to two decimal places. |
| `one_time_fee` | Other fixed order charge, up to two decimal places. Use 0 if none. |

Include all eight columns in any order. Supply 2–100 quotes in total. Use UTF-8, commas, one record per line, a decimal point, and nonnegative numbers without currency symbols or digit grouping. Quote fields containing commas and double any quotation marks inside a quoted field. Minimums and pack sizes are whole units up to 1,000,000,000.

## Check the calculation

1. Take the larger of demand and the supplier's minimum. Round up to the next full pack if needed.
2. Multiply ordered units by the unit price. Round this line total to cents, with half a cent rounded up.
3. Add freight and the fixed fee once. Compare the resulting cash outlays. Surplus units receive no resale or future-use credit.

For each higher quote, BidWeave reports the highest four-decimal unit price or cent-denominated freight charge that would match or beat the best total. Change one term at a time. An `infeasible` result means reducing that term to zero would still leave the quote above the best.

The comparison assumes a constant unit price and flat charges throughout the scan. Normalize units, currency and shipping terms before comparing. Taxes, duties, lead times, quality and tiered discounts require separate review.

## Comparing a parts list?

The optional BidWeave Batch workbook uses Excel formulas to compare 100 items from up to three suppliers, with separate freight and setup per line. [See a six-item illustration](workbook-example.png) or [ask about the US$49 workbook and custom templates](https://bidweave-quotes.imaginativegrain512.chatgpt.site/?ref=github&offer=workbook). An inquiry is free and does not create an order.

For questions about features or availability, [open a public question](https://github.com/zm02059801000-spec/bidweave/issues/new?template=question.md). Keep names, prices, email addresses and supplier files out of public issues.

## Run the regression tests

```sh
node --test test.mjs
```
