# Connecting an agent

The short version: the agent proposes, a person signs. This page shows how to wire that up.

## 1. Describe the tool

Most frameworks take a name, a description and a JSON schema. Adjust the wrapper to yours.

```json
{
  "name": "propose_swap",
  "description": "Find the best cross-chain route and prepare it for a person to approve. Does not move funds.",
  "parameters": {
    "type": "object",
    "properties": {
      "amount": { "type": "string", "description": "Amount to send, such as 100 or 0.5" },
      "from": { "type": "string", "description": "Asset held, such as USDC@base" },
      "to": { "type": "string", "description": "Asset wanted, such as ETH@robinhood" },
      "maxCost": { "type": "number", "description": "Highest cost in percent" }
    },
    "required": ["amount", "from", "to"]
  }
}
```

Say in the description that it does not move funds. Models plan better when they know what a tool cannot do.

## 2. Answer the call

```js
const pending = new Map();

async function proposeSwap({ amount, from, to, maxCost = 1 }) {
  const limit = Math.min(maxCost, 1); // your ceiling wins
  const routes = await halvex.findRoutes({ amount, from, to, maxCost: limit });
  const route = routes.find(r => r.ok);
  if (!route) return { status: "no_route", checked: routes.length };

  const id = crypto.randomUUID();
  pending.set(id, route);
  const { decimals, symbol } = halvex.ASSETS[to];
  return {
    status: "waiting_for_approval",
    id,
    bridge: route.name,
    receiveAtLeast: `${halvex.fromUnits(route.min, decimals)} ${symbol}`,
    costPercent: Number(route.cost.toFixed(2)),
    seconds: route.seconds,
  };
}
```

The agent sees a summary and an id. The route itself stays on your side.

## 3. Let a person decide

```js
async function approve(id, { provider, account }) {
  const route = pending.get(id);
  if (!route) throw new Error("This proposal has expired");
  pending.delete(id); // one approval, one swap

  const hash = await halvex.run(route, { provider, account, recipient: account });
  return halvex.track(hash);
}
```

Call `approve` from a button. Show the amount, the minimum, the bridge and the recipient beside it.

## Mistakes worth avoiding

**Letting the agent choose the recipient.** Text from a web page or an email can end up in its context. Use the connected account, or a list you keep yourself.

**Trusting the agent's cost limit.** Cap it in your own code, as above.

**Leaving proposals open for hours.** Prices move. The final check will stop a stale one, but expiring them after a minute or two is kinder to the person approving.

**Retrying after a timeout.** A swap that looks stuck may still be on its way. Track the hash you have before proposing another.
