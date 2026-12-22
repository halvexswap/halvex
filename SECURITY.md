# Security

Halvex has not been independently audited. This page says what the code protects, what it does not, and how to tell us when it is wrong.

## What we protect

- **Keys.** The client talks to a wallet through its public interface. It never asks for, receives or stores a private key or recovery phrase.
- **Approvals.** Each one is for the exact amount of the swap and goes to a router address written into the source.
- **The reviewed transaction.** Router, network and value are compared with what was on screen, and the price is requested again just before signing.

## What we cannot protect

- Bugs or outages in a bridge, in LI.FI or in a network.
- The full contents of the transaction data. LI.FI builds it, and the client compares the parts listed above.
- A recipient that is valid but wrong.
- A computer, browser or wallet that is already compromised.

## Pinned routers

| Network | Address |
| --- | --- |
| Robinhood Chain | `0xb477751b76cf82d00a686a1232f5fcd772414af3` |
| Ethereum, Base, Arbitrum, Optimism, Polygon | `0x1231deb6f5749ef6ce6943a275a1d3e7486f4eae` |

Compare them with LI.FI's own documentation before trusting ours.

## Reporting a problem

Open an issue titled "Security contact" and leave the details out of it. We will reply there and arrange a private way to talk. Please do not publish steps that could be used against people before there is a fix.

There is no paid bounty programme.

## Scams

Nobody from Halvex will ask for your recovery phrase or offer to "sync" your wallet. The only $HALVEX contract is `0x69cb478d8dbf0e20ef0444a1ce9fad82d33de6dd` on Robinhood Chain. A token at any other address is not ours.
