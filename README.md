<p align="center"><img src="cover.png" alt="Halvex. Cross-chain swaps for AI agents. You sign them." width="100%"></p>

<p align="center">
  <a href="https://github.com/halvexswap/halvex/actions/workflows/test.yml"><img src="https://github.com/halvexswap/halvex/actions/workflows/test.yml/badge.svg" alt="Tests"></a>
  <img src="https://img.shields.io/badge/dependencies-0-ff7d42" alt="No dependencies">
  <img src="https://img.shields.io/badge/networks-7-f0568a" alt="Seven networks">
  <img src="https://img.shields.io/badge/status-early-8357e8" alt="Status: early">
  <a href="https://x.com/HalvexHQ"><img src="https://img.shields.io/badge/follow-%40HalvexHQ-150a12?logo=x" alt="Follow @HalvexHQ on X"></a>
</p>

<p align="center">
  <a href="https://halvex.finance"><b>halvex.finance</b></a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="docs/client.md">Client reference</a> ·
  <a href="docs/agents.md">Agent guide</a> ·
  <a href="SECURITY.md">Security</a> ·
  <a href="#roadmap">Roadmap</a> ·
  <a href="https://x.com/HalvexHQ">X</a>
</p>

# Halvex

Your agent found something to do on Robinhood Chain. Your money is on Base.

Halvex closes that gap. It asks several bridges for a live price, puts the one that delivers the most at the top, checks the transaction, and passes it to your wallet. You read it, you sign it. The agent never holds a key, and neither do we.

![The swap page with live routes from Base to Robinhood Chain](media/swap.png)

It comes in two parts:

- **[A website](https://halvex.finance)** where anyone can compare routes and swap with their own wallet.
- **`halvex.js`**, the client behind it. One file, no dependencies, no build step, no API key.

> [!WARNING]
> This is early software and nobody has audited it independently. A signed swap moves real funds and cannot be undone. Start with an amount you could lose without minding much.

## Contents

- [Why it exists](#why-it-exists)
- [Quick start](#quick-start)
- [How a swap works](#how-a-swap-works)
- [What gets checked before you sign](#what-gets-checked-before-you-sign)
- [Letting an agent propose swaps](#letting-an-agent-propose-swaps)
- [Networks and assets](#networks-and-assets)
- [How routes are ranked](#how-routes-are-ranked)
- [Fees](#fees)
- [Project layout](#project-layout)
- [Tests](#tests)
- [Known limits](#known-limits)
- [Roadmap](#roadmap)
- [$HALVEX](#halvex-1)
- [Questions](#questions)
- [Contributing](#contributing)

## Why it exists

Giving an agent a funded private key is the easy way to let it move money across networks. It is also how you lose the money: one bad prompt, one wrong address, one leaked environment variable.

The other extreme is doing it by hand. Open three bridge sites, compare numbers that are calculated differently, copy an address, hope the approval you just signed was not unlimited.

We wanted something in between. The agent does the looking and the comparing. A person sees one clear screen and decides. The code sits in the middle and refuses anything that does not match what was on that screen.

## Quick start

### Run the site

There is nothing to install.

```sh
git clone https://github.com/halvexswap/halvex.git
cd halvex
python -m http.server 4173
```

Open `http://localhost:4173`. Any static file server will do; wallets just need the page to come from a server rather than from a `file://` path.

### Get a price from code

Looking at prices needs no wallet and no account.

```html
<script src="halvex.js"></script>
<script>
(async () => {
  const routes = await halvex.findRoutes({
    amount: "100",
    from: "USDC@base",
    to: "ETH@robinhood",
    maxCost: 1, // percent
  });

  for (const r of routes) {
    console.log(r.name, halvex.fromUnits(r.out, 18), "ETH", r.ok ? "" : "(over your limit)");
  }
})();
</script>
```

### Make the swap

```js
const route = routes.find(r => r.ok);
const [{ provider }] = halvex.listWallets();
const [account] = await provider.request({ method: "eth_requestAccounts" });

const hash = await halvex.run(route, {
  provider,
  account,
  recipient: account,
  onStep: (step, message) => console.log(message),
});

const { result } = await halvex.track(hash);
// "done", "partial", "refunded", "failed" or "pending"
```

`run` moves real funds once the wallet request is approved. Show the route to a person first. Every function and field is described in the [client reference](docs/client.md).

## How a swap works

```mermaid
sequenceDiagram
    participant A as Agent or person
    participant H as Halvex
    participant L as LI.FI
    participant W as Your wallet
    participant B as Bridge

    A->>H: 100 USDC on Base to ETH on Robinhood Chain
    H->>L: Ask for routes
    L-->>H: Live quotes
    H-->>A: Ranked by what arrives
    A->>H: Pick a route
    H->>W: Check network, balance and gas
    H->>W: Approve this exact amount, if needed
    H->>L: Ask for the price again
    H->>H: Compare it with what was reviewed
    H->>W: Request a signature
    W->>B: Signed transaction
    B-->>A: ETH on Robinhood Chain
```

You can walk away at any point before the signature. The only thing you may have spent by then is the gas for a token approval.

After signing, the swap belongs to the bridge. The website keeps following it, and picks it up again if you close the tab and come back.

## What gets checked before you sign

These run inside `halvex.run`, in this order. The first one that fails stops the swap with a readable message.

| Check | What it prevents |
| --- | --- |
| The cost is known and under your limit | Picking an expensive route by accident |
| The recipient fits the destination network | Sending to an EVM address on Solana, or the reverse |
| The wallet is on the network you are leaving | Signing in the wrong place |
| There is enough balance, plus something for gas | Transactions that were always going to fail |
| The approval goes to LI.FI's published router | Handing an unknown contract access to your tokens |
| The approval covers this amount only | Leaving an unlimited allowance behind |
| A fresh quote still meets your minimum | The market moving while you were reading |
| Router, network and value match | A transaction that is not the one you reviewed |

Router addresses are written into [`halvex.js`](halvex.js) rather than taken from the API response, so a tampered response cannot swap in another contract.

What the checks cannot tell you is whether a bridge is sound, or whether every byte of the transaction data is what it should be. That data is built by LI.FI. Read the last screen in your wallet. More on this in [SECURITY.md](SECURITY.md).

## Letting an agent propose swaps

An agent is good at noticing that funds are in the wrong place. Give it one tool that prepares a swap, and no way to sign.

```js
const pending = new Map();

async function proposeSwap({ amount, from, to, maxCost = 1 }) {
  const limit = Math.min(maxCost, 1); // your ceiling, whatever the agent asks for
  const routes = await halvex.findRoutes({ amount, from, to, maxCost: limit });
  const route = routes.find(r => r.ok);
  if (!route) return { status: "no_route" };

  const id = crypto.randomUUID();
  pending.set(id, route);
  return { status: "waiting_for_approval", id, bridge: route.name };
}
```

The agent gets back an id. Your interface shows the stored route, and only a click from a person calls `run`. The [agent guide](docs/agents.md) has the tool schema, the approval step and the mistakes worth avoiding.

## Networks and assets

| Network | Chain ID | Assets | Send | Receive |
| --- | --- | --- | :---: | :---: |
| Robinhood Chain | 4663 | `USDG@robinhood` `ETH@robinhood` | Yes | Yes |
| Ethereum | 1 | `USDC@ethereum` `ETH@ethereum` | Yes | Yes |
| Base | 8453 | `USDC@base` `ETH@base` | Yes | Yes |
| Arbitrum | 42161 | `USDC@arbitrum` `ETH@arbitrum` | Yes | Yes |
| Optimism | 10 | `USDC@optimism` `ETH@optimism` | Yes | Yes |
| Polygon | 137 | `USDC@polygon` `POL@polygon` | Yes | Yes |
| Solana | n/a | `USDC@solana` `SOL@solana` | Not yet | Yes |

Robinhood Chain uses USDG where the others use USDC. Availability still depends on the bridges, so a pair can have no route at a given moment.

## How routes are ranked

By the amount that arrives. Nothing else moves a route up the list, and nobody can pay to be higher.

Two kinds are dropped before you see them:

- **Routes that need several transactions.** If the second one fails you are left holding something you did not ask for.
- **Routes with a fee on top of the quote.** The number on screen would be wrong.

The winner changes with the size of the swap. A flat fee is painful on $20 and invisible on $5,000, while a large transfer needs a bridge with the liquidity to hold its price. Try a couple of amounts and watch the order change.

## Fees

Halvex adds none. You pay the bridge, LI.FI and the network.

```
cost = (1 - value received / value sent) x 100

Send $100.00, receive $99.60   ->   cost 0.40%
```

Gas is shown separately. If a dollar value is missing from the quote, the cost is unknown, and unknown counts as over your limit.

## Project layout

```
halvex/
├── index.html      The site: front page, swap, networks, code, security
├── docs.html       Documentation, with examples that run in the page
├── risks.html      What can go wrong
├── halvex.js       The client
├── pages.css       Styles for the documentation and risk pages
├── docs/           Client reference and agent guide
├── test/           Tests for the client
├── wallets/        Wallet logos, which belong to their owners
└── media/          Images used in this file
```

The site is plain HTML, CSS and JavaScript. The object on the front page is drawn with WebGL2 straight from `index.html`, without a 3D library.

![The Halvex front page](media/home.jpg)

## Tests

```sh
node --test
```

They need Node 22 or newer and nothing else. A fake wallet and a fake route service stand in for the real ones, so no test touches the network or any funds. Most of them try to get a bad swap through: a strange router, the wrong network, a changed value, a price that slipped. Each has to be refused before the wallet is asked to send anything.

## Known limits

- Swaps cannot start on Solana yet.
- Two assets per network: its dollar stablecoin and its own coin.
- Slippage is fixed at 0.5%.
- Route requests use LI.FI's free service, which limits how often one connection can ask.
- The client runs in browsers. There is no server version.
- The full flow has been tested with simulated wallets. Treat your first real swap as a test too.

## Roadmap

**Working now**
- [x] Live routes across seven networks
- [x] Swaps from six EVM networks
- [x] Cost limits and a minimum received
- [x] Tracking that survives a closed tab
- [x] $HALVEX on Robinhood Chain

**Next**
- [ ] Swaps that start on Solana
- [ ] More assets on each network
- [ ] History of past swaps

**Later**
- [ ] A server client for agents that sign for themselves
- [ ] Spending rules per agent
- [ ] An independent security review

No dates, because we would only be guessing.

## $HALVEX

$HALVEX launched on Robinhood Chain on 22 December 2026. This is its only contract address:

```text
0x69cb478d8dbf0e20ef0444a1ce9fad82d33de6dd
```

[Explorer](https://robinhoodchain.blockscout.com/token/0x69cb478d8dbf0e20ef0444a1ce9fad82d33de6dd) · [Pons](https://ponsfamily.com/launchpad/0x69cb478d8dbf0e20ef0444a1ce9fad82d33de6dd)

A token at any other address is not ours, whatever its name. Pons lists a 2% creator fee. The price can fall to zero, and you do not need the token to use Halvex.

## Questions

<details>
<summary><b>Do you ever hold my funds?</b></summary>

No. Funds go from your wallet to the bridge's contracts and on to the address you entered.
</details>

<details>
<summary><b>Do I need an account or an API key?</b></summary>

No. Prices load without a wallet, and swapping only needs the wallet you already use.
</details>

<details>
<summary><b>Which wallets work?</b></summary>

Browser wallets that announce themselves through EIP-6963, such as MetaMask, Rabby, Coinbase Wallet, Trust Wallet and OKX Wallet. On a phone, open the site from the browser inside your wallet app.
</details>

<details>
<summary><b>My swap has been crossing for ages. What now?</b></summary>

Open the transaction in the block explorer. If it failed there, the asset never left. If it succeeded, the bridge has it, and its support team can find it with the transaction hash. Do not send again until you know which one it is.
</details>

<details>
<summary><b>Why LI.FI?</b></summary>

It covers many bridges behind one interface and publishes its router addresses, which lets the client pin them.
</details>

<details>
<summary><b>Is this connected to Robinhood?</b></summary>

No. Halvex supports Robinhood Chain as a network. It is not affiliated with or endorsed by Robinhood or LI.FI.
</details>

## Contributing

Bug reports are the most useful thing you can send, above all ones about a number that looked wrong. [CONTRIBUTING.md](CONTRIBUTING.md) explains what helps. For anything that could cost someone money, read [SECURITY.md](SECURITY.md) first.

News about the project goes out on X at [@HalvexHQ](https://x.com/HalvexHQ).
