// Runs halvex.js outside the browser with a fake wallet and a fake route service.
// Nothing here touches the network. Run with: node --test
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROUTER = '0x1231deb6f5749ef6ce6943a275a1d3e7486f4eae';
const STRANGER = '0x000000000000000000000000000000000000dead';
const ME = '0x1111111111111111111111111111111111111111';
const source = fs.readFileSync(path.join(__dirname, '..', 'halvex.js'), 'utf8');
const word = v => '0x' + BigInt(v).toString(16).padStart(64, '0');

const quote = (over = {}) => ({
  fromAmountUSD: '100', toAmountUSD: '99.6', toAmount: '40000000000000000', toAmountMin: '39800000000000000', gasCostUSD: '0.01',
  steps: [{ toolDetails: { name: 'Bridge A' }, action: {}, estimate: { approvalAddress: ROUTER, executionDuration: 12, feeCosts: [], toAmountMin: '39800000000000000' } }],
  ...over,
});

function setup({ routes = [quote()], tx = {}, freshMin = '39800000000000000', balance = 500_000_000n, allowance = 0n, gas = 10n ** 16n } = {}) {
  const sent = [];
  const fetch = async (url, options) => {
    const body = options?.body ? JSON.parse(options.body) : null;
    let reply;
    if (url.endsWith('/advanced/routes')) reply = { routes };
    else if (url.endsWith('/advanced/stepTransaction')) reply = {
      estimate: { toAmountMin: freshMin },
      transactionRequest: { to: ROUTER, data: '0xabcdef', value: '0x0', chainId: 8453, ...tx },
    };
    else throw new Error(`Unexpected request to ${url} ${JSON.stringify(body)}`);
    return { ok: true, status: 200, json: async () => reply };
  };
  const window = {};
  vm.runInNewContext(source, { window, fetch, addEventListener() {}, dispatchEvent() {}, Event: class {}, AbortSignal, setTimeout, BigInt, console });

  const provider = {
    async request({ method, params }) {
      if (method === 'eth_chainId') return '0x2105'; // Base
      if (method === 'eth_getBalance') return word(gas);
      if (method === 'eth_call') return word(params[0].data.startsWith('0xdd62ed3e') ? allowance : balance);
      if (method === 'eth_getTransactionReceipt') return { status: '0x1' };
      if (method === 'eth_sendTransaction') { sent.push(params[0]); return '0x' + String(sent.length).padStart(64, '0'); }
      throw new Error(`Unexpected wallet call ${method}`);
    },
  };
  const halvex = window.halvex;
  const find = (over = {}) => halvex.findRoutes({ amount: '100', from: 'USDC@base', to: 'ETH@robinhood', maxCost: 1, ...over });
  const run = async (recipient = ME) => halvex.run((await find())[0], { provider, account: ME, recipient });
  return { halvex, find, run, sent };
}
const refuses = (promise, pattern) => assert.rejects(promise, e => pattern.test(e.message));

test('routes are ranked by the amount that arrives', async () => {
  const { find } = setup({ routes: [quote({ toAmount: '1' }), quote({ toAmount: '3' }), quote({ toAmount: '2' })] });
  assert.deepEqual((await find()).map(r => String(r.out)), ['3', '2', '1']);
});

test('routes with several transactions or a fee on top are dropped', async () => {
  const several = quote(); several.steps = [several.steps[0], several.steps[0]];
  const extra = quote(); extra.steps[0].estimate.feeCosts = [{ included: false }];
  const { find } = setup({ routes: [several, extra, quote()] });
  assert.equal((await find()).length, 1);
});

test('a route over the limit, or with an unknown cost, cannot be used', async () => {
  const { find } = setup({ routes: [quote({ toAmountUSD: '95' }), quote({ toAmountUSD: '0' })] });
  assert.deepEqual((await find()).map(r => r.ok), [false, false]);
  await refuses(setup({ routes: [quote({ toAmountUSD: '95' })] }).run(), /more than your limit/);
});

test('amounts are read exactly or refused', async () => {
  const { find } = setup();
  assert.equal((await find({ amount: '0.5' }))[0].units, 500000n);
  await refuses(find({ amount: '0,5' }), /without commas/);
  await refuses(find({ amount: '1.1234567' }), /at most 6 decimals/);
  await refuses(find({ amount: '0' }), /above zero/);
});

test('approval is for the exact amount and goes to the known router', async () => {
  const { run, sent } = setup();
  await run();
  assert.equal(sent.length, 2);
  assert.equal(sent[0].data, '0x095ea7b3' + ROUTER.slice(2).padStart(64, '0') + (100_000_000n).toString(16).padStart(64, '0'));
  assert.equal(sent[1].to, ROUTER);
});

test('no second approval when the allowance already covers it', async () => {
  const { run, sent } = setup({ allowance: 100_000_000n });
  await run();
  assert.equal(sent.length, 1);
});

test('an unknown approval contract is refused before anything is sent', async () => {
  const bad = quote(); bad.steps[0].estimate.approvalAddress = STRANGER;
  const { run, sent } = setup({ routes: [bad] });
  await refuses(run(), /unknown contract/);
  assert.equal(sent.length, 0);
});

for (const [name, tx] of [['address', { to: STRANGER }], ['network', { chainId: 1 }], ['value', { value: '0x1' }]])
  test(`a swap transaction with a different ${name} is refused`, async () => {
    const { run, sent } = setup({ allowance: 100_000_000n, tx });
    await refuses(run(), /did not match what you reviewed/);
    assert.equal(sent.length, 0);
  });

test('a fresh price below the reviewed minimum stops the swap', async () => {
  const { run, sent } = setup({ allowance: 100_000_000n, freshMin: '39000000000000000' });
  await refuses(run(), /below the minimum/);
  assert.equal(sent.length, 0);
});

test('balance, gas and recipient are checked first', async () => {
  await refuses(setup({ balance: 1n }).run(), /Not enough USDC on Base/);
  await refuses(setup({ gas: 0n }).run(), /to pay for gas/);
  await refuses(setup().run('not an address'), /valid Robinhood Chain address/);
});
