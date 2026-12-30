# Regalia (working title)

An original online card-and-board game for 2 to 12 players: play a card, claim its space, make five in a row.

So far this holds the rules engine: `src/engine`, with no dependencies. It runs on the server, checks every move, and gives each player a view without other hands.

    npm test

Needs Node 22.18 or later. Rules: [docs/rules.md](docs/rules.md).
