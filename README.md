# Regalia (working title)

An original online card-and-board game for 2 to 12 friends: play a card, claim its space, make five in a row. People join by link, with no sign-up.

- `src/engine`: the rules, with no dependencies. See [docs/rules.md](docs/rules.md).
- `worker`: live tables on Cloudflare, one Durable Object per table. It checks every move and never sends anyone another player's hand.
- `src`: the site, hosted on Vercel.

## Run it locally

Needs Node 22.18 or later.

    npm install
    npm run rooms    # live tables on localhost:8787
    npm run dev      # the site, in a second terminal

`npm test` runs the rule and table tests, and `npm run check` checks types. `e2e/play.cjs` plays whole games in real browsers and needs Playwright; its first lines say what to start.

## Put it online

1. **Cloudflare (free plan).** Workers & Pages, Create application, GitHub, choose this repository. Name it `regalia-rooms`, which must match `wrangler.jsonc`. Leave the build command empty and use `npx wrangler deploy` as the deploy command. Copy the `workers.dev` address it gives you. Opening it should say "Game rooms are running."
2. **Vercel.** Import this repository. Before deploying, add the environment variable `VITE_ROOMS_URL` with that address, including `https://`. Changing it later needs a redeploy.

## Staying connected

Each browser keeps a secret that holds its seat, so a refresh or a locked phone returns to the same hand. Every reconnection receives the whole table again. A move made offline is kept and sent on return under the same id, so it is never played twice. Tables are saved after every move and cleared after three quiet days. If someone is gone for a while on their turn, others can skip them.
