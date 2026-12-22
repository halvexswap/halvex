<p align="center"><img src="cover.png" alt="Halvex" width="100%"></p>

# Halvex

Cross-chain swaps for AI agents and the people who run them.

Halvex asks for live bridge routes through [LI.FI](https://li.fi), ranks them by what actually arrives, checks the chosen one, and hands it to your own wallet to sign. It never sees a private key.

> **Early software.** Halvex has not been independently audited. Swaps move real funds and cannot be reversed. Read [the risks](risks.html) and start with a small amount.

## Networks

Robinhood Chain, Ethereum, Base, Arbitrum, Optimism, Polygon and Solana. Each supports its own coin and a dollar stablecoin: USDG on Robinhood Chain, USDC elsewhere. Solana can receive a swap but cannot start one yet.

## Run it locally

There is nothing to install or build. Serve the folder with any static server:

```sh
python -m http.server 4173
```

Then open `http://localhost:4173`.

## Use the client

`halvex.js` is one file with no dependencies. Looking at prices needs no wallet, key or account.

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
  console.log(routes);
})();
</script>
```

| Function | What it does |
| --- | --- |
| `findRoutes` | Fetches live routes and marks those within your cost limit |
| `run` | Checks a route again, then asks the wallet to sign |
| `track` | Follows a sent swap until it lands, is refunded or fails |
| `listWallets` | Finds browser wallets (EIP-6963) |
| `balances` | Reads an address's balances on the supported networks |
| `useChain` | Asks the wallet to switch network |

The full reference is in [docs.html](docs.html).

## Before a wallet opens

- The balance covers the amount being sent
- The contract is LI.FI's published router for that network; any other address is refused
- Token approval is limited to the exact amount
- The cost is within the limit you set
- The refreshed price is not below the minimum you reviewed
- The network and amount match what you reviewed

## Files

| Path | Contents |
| --- | --- |
| `index.html` | The site: front page, swap, networks, code and the rest |
| `docs.html` | Documentation |
| `risks.html` | Risks |
| `halvex.js` | The client |
| `pages.css` | Styles for the documentation and risk pages |
| `wallets/` | Wallet logos, property of their respective owners |

## $HALVEX

$HALVEX is planned for Robinhood Chain and **has not launched**. No contract address exists yet, so treat any token using the name as unrelated.

Halvex is not affiliated with or endorsed by Robinhood or LI.FI.

[@HalvexHQ on X](https://x.com/HalvexHQ)
