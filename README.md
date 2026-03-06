# Ten Candles

A browser-based interactive horror storytelling game inspired by the tragic horror RPG *Ten Candles* by Stephen Dewey.

> *"These things are true: The world is dark. And we are alive."*

## How to Play

### Multiplayer (recommended)

Play with friends over the internet. Requires Node.js.

```bash
npm install
node server.js
```

The server starts at `http://localhost:3000`. Share your IP or deploy to play with friends remotely.

1. One player creates a game and gets a **5-letter room code**
2. Other players enter the code to join (up to 6 players)
3. The host picks a scenario, then everyone creates a character
4. Choices are made by **group vote** — majority wins, ties broken randomly
5. Key story moments spotlight individual players for personal decisions

### Solo

Open `ten_candles.html` directly in any browser — no server needed.

A terminal version (`ten_candles.py`) is also included — run with `python3 ten_candles.py`.

## About the Game

Ten days ago, the sky went black. No sun. No moon. No stars. Then They came. You are among the last survivors, armed with nothing but ten candles and the will to keep going. You will not survive — but your choices determine what your light meant before the end.

### Features

- **Multiplayer** — create or join rooms with a 5-letter code, play with up to 6 friends
- **Group voting** — major decisions are voted on together; spotlight moments give individuals the choice
- **Three scenarios** — a hospital, a ranger station, and an underground bunker, each with unique narrative paths
- **Character creation** — choose a background, virtue, vice, and a final "moment of truth"
- **Branching story** — six scenes with meaningful choices that shape NPC relationships, survival, and the ending
- **Dice mechanics** — d6 pool rolls with hope dice you can burn for critical rerolls
- **NPC trust system** — your words and actions determine who stays, who betrays you, and who sacrifices themselves
- **Animated gothic UI** — flickering candle flames, dramatic extinguish effects, dice roll animations, and a dark aesthetic
- **The inevitable end** — all candles go out, and you choose how to face the dark

### Scenarios

| Scenario | Setting | Goal |
|---|---|---|
| The Last Ward | St. Albans Hospital, overrun | Reach the harbor, twelve blocks north |
| The Ranger Station | Blackpine National Forest | Drive the fire road to the highway |
| The Underground | Cold War bunker, air failing | Climb three levels to the surface |

## Project Structure

```
games/
  server.js            # Multiplayer server (Express + Socket.io)
  public/
    index.html         # Multiplayer client
    ten_candles.html   # Solo version (no server needed)
  ten_candles.html     # Solo version (standalone)
  ten_candles.py       # Terminal version
  package.json
```

## Deployment

To play over the internet, deploy the server to any Node.js host (Render, Railway, Fly.io, etc.) or use a tool like `ngrok` for quick tunneling:

```bash
npx ngrok http 3000
```

Share the generated URL with friends.

## Credits

Inspired by [Ten Candles](https://cavalrygames.com/ten-candles) by Stephen Dewey / Cavalry Games. This is a fan-made digital adaptation for personal use, not affiliated with or endorsed by the original creator.
