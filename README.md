# Super Breakout

## Background

Super Breakout is a browser-based reimagining of the classic Atari Breakout arcade game from 1976. The original game tasked players with using a paddle to bounce a ball into a wall of bricks, clearing them one by one. This project modernizes that concept with a self-contained HTML/JavaScript implementation that requires no build tools, no dependencies, and no server — just open `index.html` in a browser and play.

The game is built on a single canvas element (`640×560px`) driven by a `requestAnimationFrame` loop. All audio is synthesized in real time using the Web Audio API, producing retro square-wave beeps without any external sound files.

---

## How It Works

### File Structure

```
superbreakout/
├── index.html   — layout, styles, mode buttons, canvas
└── game.js      — all game logic, rendering, input, and audio
```

### Game Loop

The loop runs via `requestAnimationFrame`. Each frame:
1. `processKeys()` — reads held arrow keys and moves the paddle.
2. `update(dt)` — advances physics, checks collisions, handles mode-specific logic.
3. `draw()` — clears the canvas and redraws all elements.

### Brick Grid

Bricks are arranged in 10 rows × 16 columns. Each brick tracks its row (`r`), column (`c`), pixel position, and an `alive` flag. Row colors and point values are defined in `ROW_COLORS` and `ROW_POINTS` arrays at the top of `game.js`.

### Ball Physics

Balls store `x`, `y`, `vx`, `vy`, and a `speed` scalar. Collision between a ball and the paddle uses relative hit position to compute a new angle (up to ±60°), giving the player directional control. Ball speed scales dynamically from `BASE_SPEED` (4.2) to `MAX_SPEED` (9) as more bricks are destroyed.

### Game Modes

| Mode | Description |
|---|---|
| **Classic** | One ball, one paddle. Clear all bricks to win. |
| **Double** | Two paddles, two balls. Losing one ball triggers a penalty: remaining brick rows detach and fall toward the paddles. Both balls must be lost to forfeit a life. Scoring is doubled while both balls are in play. |
| **Cavity** | Two bricks act as hidden pockets. When hit, each pocket releases a bonus ball. Triple points apply when three or more balls are active simultaneously. |
| **Progressive** | The entire brick wall descends at increasing intervals (~every 2.5s, speeding up as bricks are cleared). Clear all bricks before they reach the paddle. |

### Controls

| Key / Input | Action |
|---|---|
| Mouse move | Move paddle |
| Arrow Left / Right | Move paddle |
| Space / Click | Launch ball / Start game |
| M | Toggle mute |

### Audio

All sound effects are generated with the Web Audio API using a square-wave oscillator with an exponential volume ramp. `beep(freq, duration, vol)` is the single function used for all game events (wall hits, brick breaks, life lost, win fanfare). Pressing `M` sets a `muted` flag that short-circuits every `beep()` call.

---

## Next Steps & Possible Tweaks

### Gameplay Changes
- **Power-ups** — Bricks could randomly drop pickups when destroyed: paddle width expansion, multi-ball, slow-motion, or a laser that shoots bricks directly.
- **Ball trails** — Render a fading trail behind each ball each frame for a visual speed effect.
- **Brick hit points** — Give certain rows 2–3 hits before breaking, indicated by a cracked texture or color shift.
- **Shrinking paddle** — Reduce paddle width as the player progresses through levels to raise difficulty over time.
- **High score persistence** — Store the top score in `localStorage` and display it in the HUD.

### New Modes
- **Endless / Survival** — Bricks never fully clear; a new row is added at the top every N seconds.
- **Versus (two players)** — Split keyboard controls so one player uses arrow keys and the other uses WASD, each with their own paddle on opposite sides of the canvas.
- **Time Attack** — Award bonus points for clearing the board under a countdown timer.

### Visual & Audio Polish
- Replace the synthesized beeps with sampled audio loaded via the Web Audio API for a richer sound palette.
- Add a particle burst effect when bricks are destroyed using small canvas-drawn circles that fade out.
- Implement a screen-shake effect (translate the canvas context by a small random offset) when a life is lost.
- Add a scanline overlay or CRT-style vignette filter to `index.html` via CSS for a more authentic retro aesthetic.

### Technical Improvements
- Extract game constants (speeds, grid dimensions, colors) into a separate `config.js` so they can be tweaked without touching game logic.
- Add a pause key (`P`) that suspends the animation loop and overlays a "PAUSED" message.
- Make the canvas resolution responsive so the game scales to fill different screen sizes while preserving aspect ratio.
