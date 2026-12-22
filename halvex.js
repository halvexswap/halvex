/* Halvex client: finds cross-chain routes (via the public LI.FI API) and runs them
   through the user's own wallet. It never sees a private key. */
(() => {
const API = 'https://li.quest/v1';
// LI.FI's published router on each network. Approvals and transactions to any other address are refused.
const ROUTER = '0x1231deb6f5749ef6ce6943a275a1d3e7486f4eae';
const ROUTERS = { robinhood: '0xb477751b76cf82d00a686a1232f5fcd772414af3' }; // every other network uses ROUTER
const NATIVE = '0x0000000000000000000000000000000000000000';
const SLIPPAGE = 0.005;
const CHAINS = {
  robinhood: { id: 4663, name: 'Robinhood Chain', coin: 'ETH', stable: 'USDG', rpc: 'https://rpc.mainnet.chain.robinhood.com', scan: 'https://robinhoodchain.blockscout.com' },
  ethereum: { id: 1, name: 'Ethereum', coin: 'ETH', rpc: 'https://ethereum-rpc.publicnode.com', scan: 'https://etherscan.io' },
  base: { id: 8453, name: 'Base', coin: 'ETH', rpc: 'https://mainnet.base.org', scan: 'https://basescan.org' },
  arbitrum: { id: 42161, name: 'Arbitrum', coin: 'ETH', rpc: 'https://arb1.arbitrum.io/rpc', scan: 'https://arbiscan.io' },
  optimism: { id: 10, name: 'Optimism', coin: 'ETH', rpc: 'https://mainnet.optimism.io', scan: 'https://optimistic.etherscan.io' },
  polygon: { id: 137, name: 'Polygon', coin: 'POL', rpc: 'https://polygon-bor-rpc.publicnode.com', scan: 'https://polygonscan.com' },
  solana: { id: 1151111081099710, name: 'Solana', coin: 'SOL', scan: 'https://solscan.io' },
};
// Robinhood Chain uses USDG (Global Dollar, 6 decimals) instead of USDC
const STABLE = {
  robinhood: '0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168',
  ethereum: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48', base: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
  arbitrum: '0xaf88d065e77c8cC2239327C5EDb3A432268e5831', optimism: '0x0b2C639c533813f4Aa9D7837CAf62653d097Ff85',
  polygon: '0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359', solana: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
};
const ASSETS = {};
for (const c in CHAINS) {
  const stable = CHAINS[c].stable ||= 'USDC';
  ASSETS[`${stable}@${c}`] = { symbol: stable, chain: c, address: STABLE[c], decimals: 6 };
  const coin = CHAINS[c].coin;
  ASSETS[`${coin}@${c}`] = { symbol: coin, chain: c, address: c === 'solana' ? '11111111111111111111111111111111' : NATIVE, decimals: c === 'solana' ? 9 : 18 };
}
const asset = k => ASSETS[k] || fail(`Unknown asset "${k}".`);
const fail = m => { throw new Error(m); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const hex = n => '0x' + BigInt(n).toString(16);
const pad = v => BigInt(v).toString(16).padStart(64, '0');

function toUnits(amount, decimals) {
  if (String(amount).includes(',')) fail('Write the amount without commas, with a dot for decimals, such as 0.5.');
  const m = /^(\d*)(?:\.(\d*))?$/.exec(String(amount).trim());
  if (!m || !(m[1] || m[2])) fail('Enter a valid amount.');
  if ((m[2] || '').length > decimals) fail(`Use at most ${decimals} decimals.`);
  return BigInt((m[1] || '0') + (m[2] || '').padEnd(decimals, '0'));
}
function fromUnits(units, decimals, places = 6) {
  const s = BigInt(units).toString().padStart(decimals + 1, '0');
  const f = s.slice(-decimals).slice(0, places).replace(/0+$/, '');
  return s.slice(0, -decimals).replace(/\B(?=(\d{3})+$)/g, ',') + (f ? '.' + f : '');
}
async function api(path, body) {
  let r;
  try {
    r = await fetch(API + path, body && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  } catch { fail('Could not reach the route service. Check your connection and try again.'); }
  if (r.status === 429) fail('The free route service is at its limit. Try again later.');
  const d = await r.json().catch(() => ({}));
  if (!r.ok) fail(d.message || 'The route service returned an error.');
  return d;
}
const validAddress = (chain, a) => chain === 'solana' ? /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a) : /^0x[0-9a-fA-F]{40}$/.test(a);

async function findRoutes({ amount, from, to, maxCost = 1 }) {
  const a = asset(from), b = asset(to);
  if (from === to) fail('Pick two different assets.');
  const units = toUnits(amount, a.decimals);
  if (units <= 0n) fail('Enter an amount above zero.');
  const d = await api('/advanced/routes', {
    fromChainId: CHAINS[a.chain].id, toChainId: CHAINS[b.chain].id, fromTokenAddress: a.address, toTokenAddress: b.address,
    fromAmount: units.toString(), options: { slippage: SLIPPAGE, order: 'CHEAPEST' },
  });
  return d.routes
    // one transaction only, and every fee already inside the quoted output
    .filter(r => r.steps.length === 1 && !(r.steps[0].estimate.feeCosts || []).some(f => f.included === false))
    .map(r => {
      const inUSD = +r.fromAmountUSD, outUSD = +r.toAmountUSD;
      const cost = inUSD > 0 && outUSD > 0 ? Math.max(0, (1 - outUSD / inUSD) * 100) : null;
      return {
        name: r.steps[0].toolDetails.name, from, to, amount: String(amount), units,
        out: BigInt(r.toAmount), min: BigInt(r.toAmountMin) * 998n / 1000n,
        seconds: r.steps[0].estimate.executionDuration, gasUSD: +r.gasCostUSD || 0, cost,
        ok: cost !== null && cost <= maxCost, step: r.steps[0],
      };
    })
    .sort((x, y) => x.out < y.out ? 1 : x.out > y.out ? -1 : 0);
}

async function receipt(chain, hash) {
  try {
    const r = await fetch(CHAINS[chain].rpc, { method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(9000), body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_getTransactionReceipt', params: [hash] }) });
    return (await r.json()).result || null;
  } catch { return null; }
}

/* wallets (EIP-6963, with window.ethereum as a fallback) */
const wallets = [];
addEventListener('eip6963:announceProvider', e => {
  if (!wallets.some(w => w.info.uuid === e.detail.info.uuid)) wallets.push(e.detail);
});
dispatchEvent(new Event('eip6963:requestProvider'));
const listWallets = () => {
  dispatchEvent(new Event('eip6963:requestProvider'));
  return wallets.length || !window.ethereum ? wallets : [{ info: { uuid: 'injected', name: 'Browser wallet' }, provider: window.ethereum }];
};

/* reads both assets on every EVM network through its public RPC; a network that does not answer is null */
async function balances(account) {
  if (!validAddress('base', account)) fail('Enter a valid wallet address.');
  const out = {};
  await Promise.all(Object.keys(CHAINS).filter(k => CHAINS[k].rpc).map(async k => {
    try {
      const r = await fetch(CHAINS[k].rpc, { method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(9000), body: JSON.stringify([
        { jsonrpc: '2.0', id: 1, method: 'eth_getBalance', params: [account, 'latest'] },
        { jsonrpc: '2.0', id: 2, method: 'eth_call', params: [{ to: STABLE[k], data: '0x70a08231' + pad(account) }, 'latest'] },
      ]) });
      const d = await r.json(), v = i => BigInt(d.find(x => x.id === i).result);
      out[k] = { coin: v(1), stable: v(2) };
    } catch { out[k] = null; }
  }));
  return out;
}
async function useChain(provider, chain) {
  const c = CHAINS[chain], id = hex(c.id);
  if (BigInt(await provider.request({ method: 'eth_chainId' })) === BigInt(c.id)) return;
  try {
    await provider.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: id }] });
  } catch (e) {
    if (e.code !== 4902 && e.data?.originalError?.code !== 4902) throw e;
    await provider.request({ method: 'wallet_addEthereumChain', params: [{ chainId: id, chainName: c.name, nativeCurrency: { name: c.coin, symbol: c.coin, decimals: 18 }, rpcUrls: [c.rpc], blockExplorerUrls: [c.scan] }] });
  }
  if (BigInt(await provider.request({ method: 'eth_chainId' })) !== BigInt(c.id)) fail(`Switch your wallet to ${c.name} and try again.`);
}
async function mined(provider, hash, chain) {
  for (let i = 0; i < 300; i++) {
    // the public server covers for a wallet that was switched to another network meanwhile
    const r = await provider.request({ method: 'eth_getTransactionReceipt', params: [hash] }).catch(() => null) || await receipt(chain, hash);
    if (r) return BigInt(r.status) === 1n ? r : fail('The transaction failed on-chain. Only the network fee was spent.');
    await sleep(3000);
  }
  throw Object.assign(new Error('The transaction is still pending. Check it in your wallet.'), { pending: true });
}

async function run(route, { provider, account, recipient, onStep = () => {} }) {
  const a = asset(route.from), b = asset(route.to), src = CHAINS[a.chain], router = ROUTERS[a.chain] || ROUTER;
  const read = (to, data) => provider.request({ method: 'eth_call', params: [{ to, data }, 'latest'] });
  if (a.chain === 'solana') fail('Swaps that start on Solana are not supported yet.');
  if (!route.ok) fail('This route costs more than your limit.');
  if (!validAddress(b.chain, recipient)) fail(`Enter a valid ${CHAINS[b.chain].name} address.`);
  onStep('network', `Switching to ${src.name}`);
  await useChain(provider, a.chain);

  const native = a.address === NATIVE;
  const balance = BigInt(native ? await provider.request({ method: 'eth_getBalance', params: [account, 'latest'] }) : await read(a.address, '0x70a08231' + pad(account)));
  if (balance < route.units) fail(`Not enough ${a.symbol} on ${src.name}. Your balance is ${fromUnits(balance, a.decimals)}.`);

  const gas = native ? balance - route.units : BigInt(await provider.request({ method: 'eth_getBalance', params: [account, 'latest'] }));
  if (gas <= 0n) fail(`You also need some ${src.coin} on ${src.name} to pay for gas.`);

  if (!native) {
    if (route.step.estimate.approvalAddress.toLowerCase() !== router) fail('This route uses an unknown contract, so it was stopped.');
    if (BigInt(await read(a.address, '0xdd62ed3e' + pad(account) + pad(router))) < route.units) {
      onStep('approve', `Approve exactly ${route.amount} ${a.symbol} in your wallet`);
      await mined(provider, await provider.request({ method: 'eth_sendTransaction', params: [{ from: account, to: a.address, data: '0x095ea7b3' + pad(router) + pad(route.units) }] }), a.chain);
    }
  }

  onStep('sign', 'Checking the price one last time');
  const step = await api('/advanced/stepTransaction', { ...route.step, action: { ...route.step.action, fromAddress: account, toAddress: recipient } });
  const tx = step.transactionRequest || fail('The route service did not return a transaction.');
  if (BigInt(step.estimate.toAmountMin) < route.min) fail('The price moved below the minimum you reviewed. Find routes again.');
  if (tx.to.toLowerCase() !== router || BigInt(tx.chainId) !== BigInt(src.id) || BigInt(tx.value || 0) !== (native ? route.units : 0n))
    fail('The transaction did not match what you reviewed, so it was stopped.');
  onStep('sign', 'Sign the swap in your wallet');
  const hash = await provider.request({ method: 'eth_sendTransaction', params: [{ from: account, to: tx.to, data: tx.data, value: hex(tx.value || 0), ...(tx.gasLimit && { gas: hex(tx.gasLimit) }) }] });
  onStep('cross', 'Sent. Waiting for the network', hash);
  await mined(provider, hash, a.chain);
  return hash;
}

/* follows a swap until it lands; resolves to 'done', 'partial', 'refunded' or 'failed' */
async function track(hash, onUpdate = () => {}) {
  for (let i = 0; i < 180; i++) {
    const s = await api(`/status?txHash=${hash}`).catch(() => null);
    if (s?.status === 'DONE') return { result: s.substatus === 'PARTIAL' ? 'partial' : s.substatus === 'REFUNDED' ? 'refunded' : 'done', receiving: s.receiving };
    if (s?.status === 'FAILED') return { result: 'failed', note: s.substatusMessage };
    onUpdate(s?.substatusMessage || 'Crossing to the destination network');
    await sleep(10000);
  }
  return { result: 'pending' }; // about 30 minutes without a final answer
}
window.halvex = { CHAINS, ASSETS, findRoutes, run, track, listWallets, balances, useChain, validAddress, fromUnits };
})();
