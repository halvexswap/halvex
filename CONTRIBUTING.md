# Contributing

Thanks for looking under the hood.

## Reporting a bug

The most helpful reports include:

- the assets and amount you tried
- your wallet and browser
- the message you saw, word for word
- the transaction hash, if there was one

A hash is public and safe to share. Never post a private key or a recovery phrase, not even a partial one.

If the bug could cost someone money, follow [SECURITY.md](SECURITY.md) instead.

## Changing the code

There is no build step. Edit a file, reload the page.

```sh
python -m http.server 4173
node --test
```

A few things we hold on to:

- **No dependencies in `halvex.js`.** People should be able to read all of it before trusting it.
- **Checks fail closed.** If something is unknown, the swap stops.
- **Anything that touches `run` needs a test** showing that the bad case is refused.
- **Messages are for people.** Say what happened and what to do next.

Adding a network means adding its chain ID, stablecoin, public server and explorer in `halvex.js`, plus LI.FI's router if it uses a different address. Link to where each address is published, so it can be checked.

For anything larger than a fix, open an issue before you start. It saves you from building something that does not fit.
