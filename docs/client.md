# Client reference

`halvex.js` adds one object, `window.halvex`. Load it with a script tag:

```html
<script src="halvex.js"></script>
```

[findRoutes](#findroutes) · [run](#run) · [track](#track) · [Wallets](#wallets) · [Balances](#balances) · [Helpers](#helpers) · [Errors](#errors)

## Asset names

Assets are written `SYMBOL@network`, for example `USDC@base` or `ETH@robinhood`. All of them are in `halvex.ASSETS`, and the networks are in `halvex.CHAINS`.

## findRoutes

```js
const routes = await halvex.findRoutes({ amount, from, to, maxCost });
```

| Option | Type | Notes |
| --- | --- | --- |
| `amount` | string | Decimal with a dot, such as `"0.5"`. Commas are refused, since they mean different things in different countries |
| `from` | string | Asset you hold |
| `to` | string | Asset you want |
| `maxCost` | number | Percent. Defaults to `1` |

It resolves to an array sorted by what arrives, largest first. It can be empty.

| Field | Type | Meaning |
| --- | --- | --- |
| `name` | string | The bridge |
| `from`, `to`, `amount` | string | What you asked for |
| `units` | bigint | The amount in the asset's smallest unit |
| `out` | bigint | Expected amount received |
| `min` | bigint | The least you agree to receive |
| `cost` | number or null | Percent lost on the way. `null` when a dollar value is missing |
| `gasUSD` | number | Estimated gas in dollars |
| `seconds` | number | The bridge's own time estimate |
| `ok` | boolean | `true` when the cost is known and within `maxCost` |
| `step` | object | The raw LI.FI step. Leave it as it is; `run` needs it |

`min` is 0.2% below the figure LI.FI returns. Without that margin, small movements between the first quote and the last would stop swaps you would have accepted.

## run

```js
const hash = await halvex.run(route, { provider, account, recipient, onStep });
```

Moves real funds. Resolves to the transaction hash once the first network confirms it.

| Option | Type | Notes |
| --- | --- | --- |
| `provider` | object | An EIP-1193 provider |
| `account` | string | The address that sends |
| `recipient` | string | The address that receives, on the destination network |
| `onStep` | function | Called with `(step, message, hash)` |

The steps are `network`, `approve`, `sign` and `cross`. `approve` is skipped for a network's own coin, or when the allowance is already enough. `hash` arrives with `cross`; store it then, so the swap can be followed after a reload.

Always pass a route that `findRoutes` returned recently. Prices go stale in seconds, and an old route will usually be stopped by the price check.

## track

```js
const { result } = await halvex.track(hash, message => console.log(message));
```

Asks every ten seconds for about half an hour.

| Result | Meaning |
| --- | --- |
| `done` | It arrived |
| `partial` | The bridge delivered a different token, usually its own version of the asset |
| `refunded` | The bridge sent it back |
| `failed` | It did not go through. `note` may say why |
| `pending` | No final answer yet. Call `track` again later with the same hash |

## Wallets

```js
const wallets = halvex.listWallets();
// [{ info: { name, icon, uuid, rdns }, provider }]
```

Wallets are found through EIP-6963, with `window.ethereum` as a fallback. Ask to connect when someone presses a button, not when the page loads.

```js
await halvex.useChain(provider, "robinhood");
```

Switches the wallet, and offers to add the network when the wallet does not know it.

## Balances

```js
const all = await halvex.balances(account);
all.base; // { coin: 12000000000000000n, stable: 250000000n }
```

Reads the six EVM networks through their public servers. A network that does not answer is `null`, which is not the same as zero.

## Helpers

```js
halvex.fromUnits(250000000n, 6);            // "250"
halvex.validAddress("solana", "0x1234");    // false
```

`validAddress` checks the format only. It cannot tell whether anyone controls the address.

## Errors

Failures throw an `Error` with a message you can show as it is. When a person declines in the wallet, the wallet's own error comes through, normally with code `4001`.

| Message starts with | What to do |
| --- | --- |
| Write the amount without commas | Use a dot: `0.5` |
| This route costs more than your limit | Choose another, or raise the limit on purpose |
| Not enough USDC on Base | Lower the amount or top up |
| You also need some ETH on Base | Add a little for gas |
| The price moved below the minimum | Find routes again |
| This route uses an unknown contract | Do not use that route |
| The transaction did not match | Do not retry it. Find new routes |
| The transaction is still pending | Look in your wallet before sending again. The error has `pending: true` |
| The free route service is at its limit | Wait, then try again |
