(() => {
  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');
  const W = canvas.width;
  const H = canvas.height;

  const scoreLeft = document.getElementById('score-left');
  const scoreRight = document.getElementById('score-right');
  const messageEl = document.getElementById('message');

  // ── Constants ──────────────────────────────────────────────────────────────
  const PADDLE_W = 72;
  const PADDLE_H = 10;
  const PADDLE_Y = H - 60;
  const PADDLE2_Y = H - 100; // second paddle for Double mode

  const BALL_R = 6;
  const BRICK_ROWS = 10;
  const BRICK_COLS = 16;
  const BRICK_W = W / BRICK_COLS;
  const BRICK_H = 12;
  const BRICK_TOP = 50;
  const BRICK_PAD = 0;

  const BASE_SPEED = 4.2;
  const MAX_SPEED = 9; // maxSpeed cap for dynamic difficulty scaling

  const ROW_COLORS = ['#ff3a3a','#3a7aff','#3a7aff','#c07aff','#a0ff50','#a0ff50','#ffffff','#ffffff'];
  const ROW_POINTS = [7, 7, 5, 5, 3, 3, 1, 1];

  const MODES = ['classic','double','cavity','progressive'];

  // ── State ──────────────────────────────────────────────────────────────────
  let mode = 'classic';
  let gameState = 'idle'; // idle | playing | dead | gameover | won
  let score = 0;
  let lives = 3;
  let bricks = [];
  let balls = [];
  let paddle = { x: W / 2 - PADDLE_W / 2, y: PADDLE_Y, w: PADDLE_W };
  let paddle2 = { x: W / 2 - PADDLE_W / 2, y: PADDLE2_Y, w: PADDLE_W };
  let progressiveOffset = 0;
  let progressiveTimer = 0;
  let cavityBallsFreed = 0;
  let animId = null;
  let lastTime = 0;

  // Double mode penalty state
  let doublePenaltyActive = false;   // true when one ball has been lost
  let doublePenaltyTimer = 0;        // accumulates dt
  let doublePenaltyRowIndex = 0;     // which row to drop next (bottom-up)
  let fallingRows = [];              // [ { bricks: [...], y, vy } ]

  // Audio context for beeps
  let audioCtx = null;
  let muted = false;
  function getAudio() {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    return audioCtx;
  }
  function beep(freq, duration, vol = 0.18) {
    if (muted) return;
    try {
      const ac = getAudio();
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.connect(gain);
      gain.connect(ac.destination);
      osc.type = 'square';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(vol, ac.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + duration);
      osc.start(ac.currentTime);
      osc.stop(ac.currentTime + duration);
    } catch(e) {}
  }

  // ── Brick helpers ──────────────────────────────────────────────────────────
  function makeBricks() {
    bricks = [];
    for (let r = 0; r < BRICK_ROWS; r++) {
      for (let c = 0; c < BRICK_COLS; c++) {
        bricks.push({
          r, c,
          x: c * BRICK_W,
          y: BRICK_TOP + r * (BRICK_H + BRICK_PAD),
          alive: true,
          cavity: false,
        });
      }
    }
    // In Cavity mode, hide 2 balls inside pockets in the upper rows
    if (mode === 'cavity') {
      const pockets = [
        { r: 1, c: 3 },
        { r: 1, c: 8 },
      ];
      pockets.forEach(p => {
        const b = getBrick(p.r, p.c);
        if (b) b.cavity = true;
      });
    }
  }

  function getBrick(r, c) {
    return bricks.find(b => b.r === r && b.c === c) || null;
  }

  function bricksRemaining() {
    return bricks.filter(b => b.alive).length;
  }

  // ── Ball helpers ───────────────────────────────────────────────────────────
  function makeBall(onPaddle = true, paddleRef = null) {
    const p = paddleRef || paddle;
    const angle = (Math.random() * 60 - 30) * Math.PI / 180;
    return {
      x: p.x + p.w / 2,
      y: p.y - BALL_R - 1,
      vx: Math.sin(angle) * BASE_SPEED,
      vy: -Math.abs(Math.cos(angle) * BASE_SPEED),
      onPaddle: onPaddle,
      active: true,
      speed: BASE_SPEED,
    };
  }

  function makeCavityBall(brickObj) {
    return {
      x: brickObj.x + BRICK_W / 2,
      y: brickObj.y + BRICK_H / 2,
      vx: (Math.random() > 0.5 ? 1 : -1) * BASE_SPEED * 0.7,
      vy: BASE_SPEED * 0.7,
      onPaddle: false,
      active: true,
      speed: BASE_SPEED * 0.7,
    };
  }

  // ── Init ───────────────────────────────────────────────────────────────────
  function initGame() {
    score = 0;
    lives = 3;
    progressiveOffset = 0;
    progressiveTimer = 0;
    cavityBallsFreed = 0;
    doublePenaltyActive = false;
    doublePenaltyTimer = 0;
    doublePenaltyRowIndex = 0;
    fallingRows = [];
    paddle.x = W / 2 - PADDLE_W / 2;
    paddle2.x = W / 2 - PADDLE_W / 2;
    makeBricks();

    balls = [];
    if (mode === 'double') {
      balls.push(makeBall(true, paddle));
      balls.push(makeBall(true, paddle2));
      balls[1].onPaddle = true;
    } else {
      balls.push(makeBall(true, paddle));
    }

    updateHUD();
    gameState = 'playing';
  }

  function resetBall() {
    balls = balls.filter(b => b.active);
    doublePenaltyActive = false;
    doublePenaltyTimer = 0;
    doublePenaltyRowIndex = 0;
    fallingRows = [];
    if (mode === 'double') {
      // reset both paddles
      const deadCount = (balls.filter(b => !b.active).length);
      balls = [];
      balls.push(makeBall(true, paddle));
      balls.push(makeBall(true, paddle2));
    } else {
      balls = [makeBall(true, paddle)];
    }
  }

  // ── HUD ────────────────────────────────────────────────────────────────────
  function updateHUD() {
    scoreLeft.textContent = score;
    scoreRight.textContent = lives;
  }

  function setMessage(msg) {
    messageEl.textContent = msg;
  }

  // ── Speed ──────────────────────────────────────────────────────────────────
  function calcSpeed(ball) {
    const total = BRICK_ROWS * BRICK_COLS;
    const broken = total - bricksRemaining();
    const t = Math.min(broken / total, 1);
    return BASE_SPEED + (MAX_SPEED - BASE_SPEED) * t * t;
  }

  function setSpeed(ball, spd) {
    const mag = Math.sqrt(ball.vx * ball.vx + ball.vy * ball.vy);
    if (mag === 0) return;
    ball.vx = (ball.vx / mag) * spd;
    ball.vy = (ball.vy / mag) * spd;
    ball.speed = spd;
  }

  // ── Collision ──────────────────────────────────────────────────────────────
  function rectCircle(rx, ry, rw, rh, bx, by, br) {
    const nearX = Math.max(rx, Math.min(bx, rx + rw));
    const nearY = Math.max(ry, Math.min(by, ry + rh));
    const dx = bx - nearX;
    const dy = by - nearY;
    return dx * dx + dy * dy <= br * br;
  }

  function resolveCircleRect(ball, rx, ry, rw, rh) {
    const nearX = Math.max(rx, Math.min(ball.x, rx + rw));
    const nearY = Math.max(ry, Math.min(ball.y, ry + rh));
    const dx = ball.x - nearX;
    const dy = ball.y - nearY;
    if (Math.abs(dx) > Math.abs(dy)) {
      ball.vx *= -1;
      ball.x += ball.vx > 0 ? 2 : -2;
    } else {
      ball.vy *= -1;
      ball.y += ball.vy > 0 ? 2 : -2;
    }
  }

  function hitPaddle(ball, p) {
    const relX = (ball.x - (p.x + p.w / 2)) / (p.w / 2);
    const angle = relX * 60 * Math.PI / 180;
    const spd = calcSpeed(ball);
    ball.vx = Math.sin(angle) * spd;
    ball.vy = -Math.abs(Math.cos(angle) * spd);
    ball.y = p.y - BALL_R - 1;
    ball.speed = spd;
    beep(220, 0.05);
  }

  // ── Update ─────────────────────────────────────────────────────────────────
  function update(dt) {
    if (gameState !== 'playing') return;

    // Progressive: wall descends every ~2s
    if (mode === 'progressive') {
      progressiveTimer += dt;
      // Scale speed: move slower at first, then slightly faster as bricks are cleared
      const total = BRICK_ROWS * BRICK_COLS;
      const broken = total - bricksRemaining();
      const difficultyMult = 1 + (broken / total) * 0.5; // Up to 1.5x speed
      const interval = 2500 / difficultyMult; 

      if (progressiveTimer > interval) {
        progressiveTimer = 0;
        progressiveOffset += 6;
        bricks.forEach(b => { b.y += 6; });
      }
    }

    // Double mode penalty: drop brick rows layer by layer when one ball is lost
    if (mode === 'double' && doublePenaltyActive) {
      const PENALTY_INTERVAL = 2200; // ms between row drops
      const FALL_SPEED = 0.47;       // px per frame (~20s to reach bottom)

      doublePenaltyTimer += dt;
      if (doublePenaltyTimer > PENALTY_INTERVAL && doublePenaltyRowIndex >= 0 && fallingRows.length === 0) {
        doublePenaltyTimer = 0;

        // Grab all alive bricks in the target row, detach them as a falling group
        const rowBricks = bricks.filter(b => b.alive && b.r === doublePenaltyRowIndex);
        if (rowBricks.length > 0) {
          rowBricks.forEach(b => { b.alive = false; });
          fallingRows.push({
            bricks: rowBricks.map(b => ({ ...b, alive: true })),
            vy: FALL_SPEED,
          });
          beep(200, 0.12, 0.22);
        }
        doublePenaltyRowIndex--;
      }

      // Move falling rows downward; check if they hit either paddle, ball, or exit screen
      fallingRows = fallingRows.filter(fr => {
        fr.bricks.forEach(b => { b.y += fr.vy; });

        // Collision with balls — ball bounces off falling bricks
        fr.bricks = fr.bricks.filter(b => {
          let hitByBall = false;
          balls.forEach(ball => {
            if (!ball.active || ball.onPaddle) return;
            if (rectCircle(b.x, b.y, BRICK_W, BRICK_H, ball.x, ball.y, BALL_R)) {
              resolveCircleRect(ball, b.x, b.y, BRICK_W, BRICK_H);
              beep(440 + b.r * 40, 0.07);
              score += ROW_POINTS[b.r] || 1;
              updateHUD();
              hitByBall = true;
            }
          });
          return !hitByBall;
        });

        // Collision with paddles — hitting a paddle destroys the falling brick
        fr.bricks = fr.bricks.filter(b => {
          const hitP1 = rectCircle(paddle.x, paddle.y, paddle.w, PADDLE_H,
                                   b.x + BRICK_W / 2, b.y + BRICK_H / 2, BRICK_W / 2);
          const hitP2 = rectCircle(paddle2.x, paddle2.y, paddle2.w, PADDLE_H,
                                   b.x + BRICK_W / 2, b.y + BRICK_H / 2, BRICK_W / 2);
          if (hitP1 || hitP2) {
            beep(350, 0.08);
            return false;
          }
          return true;
        });

        // If any brick passes the bottom, clear the row and allow the next one to drop
        const escaped = fr.bricks.some(b => b.y > H);
        if (escaped) {
          doublePenaltyTimer = 0;
          return false;
        }

        return fr.bricks.length > 0;
      });
    }

    balls.forEach(ball => {
      if (!ball.active) return;

      if (ball.onPaddle) {
        const p = (mode === 'double' && balls.indexOf(ball) === 1) ? paddle2 : paddle;
        ball.x = p.x + p.w / 2;
        ball.y = p.y - BALL_R - 1;
        return;
      }

      ball.x += ball.vx;
      ball.y += ball.vy;

      // Wall collisions
      if (ball.x - BALL_R < 0) { ball.x = BALL_R; ball.vx = Math.abs(ball.vx); beep(180, 0.04); }
      if (ball.x + BALL_R > W) { ball.x = W - BALL_R; ball.vx = -Math.abs(ball.vx); beep(180, 0.04); }
      if (ball.y - BALL_R < 0) { ball.y = BALL_R; ball.vy = Math.abs(ball.vy); beep(180, 0.04); }

      // Paddle collisions
      const p1Hit = !ball.onPaddle &&
        ball.vy > 0 &&
        rectCircle(paddle.x, paddle.y, paddle.w, PADDLE_H, ball.x, ball.y, BALL_R);

      const p2Hit = mode === 'double' &&
        !ball.onPaddle &&
        ball.vy > 0 &&
        rectCircle(paddle2.x, paddle2.y, paddle2.w, PADDLE_H, ball.x, ball.y, BALL_R);

      if (p1Hit) {
        hitPaddle(ball, paddle);
      } else if (p2Hit) {
        hitPaddle(ball, paddle2);
      }

      // Brick collisions
      for (let i = 0; i < bricks.length; i++) {
        const bk = bricks[i];
        if (!bk.alive) continue;
        if (rectCircle(bk.x, bk.y, BRICK_W - BRICK_PAD, BRICK_H, ball.x, ball.y, BALL_R)) {
          bk.alive = false;

          // Cavity: release trapped ball
          if (bk.cavity) {
            const nb = makeCavityBall(bk);
            balls.push(nb);
            cavityBallsFreed++;
            beep(660, 0.15, 0.25);
          } else {
            beep(440 + bk.r * 40, 0.07);
          }

          let pts = ROW_POINTS[bk.r] || 1;
          // bonus multipliers
          const activeBalls = balls.filter(b => b.active && !b.onPaddle).length;
          if (mode === 'double' && activeBalls >= 2) pts *= 2;
          if (mode === 'cavity' && activeBalls >= 3) pts *= 3;
          score += pts;
          updateHUD();

          resolveCircleRect(ball, bk.x, bk.y, BRICK_W - BRICK_PAD, BRICK_H);
          break;
        }
      }

      // Ball lost
      if (ball.y - BALL_R > H) {
        ball.active = false;
      }
    });

    // Check loss condition
    const activeBalls = balls.filter(b => b.active && !b.onPaddle);
    const allBalls = balls.filter(b => b.active);

    if (mode === 'double') {
      const activeLive = balls.filter(b => b.active);
      const inPlay = balls.filter(b => b.active && !b.onPaddle);

      // Detect transition from 2 active balls to 1
      if (!doublePenaltyActive && activeLive.length === 1) {
        doublePenaltyActive = true;
        doublePenaltyTimer = 0;
        doublePenaltyRowIndex = BRICK_ROWS - 1;
        beep(300, 0.2, 0.25);
        setMessage('Ball lost — bricks are falling!');
      }

      // Both balls gone → lose a life
      if (activeLive.length === 0 || (activeLive.every(b => !b.onPaddle) && inPlay.length === 0)) {
        doublePenaltyActive = false;
        fallingRows = [];
        loseLife();
      }
    } else {
      if (allBalls.length === 0) {
        loseLife();
      }
    }

    // Win condition
    if (bricksRemaining() === 0) {
      gameState = 'won';
      beep(880, 0.1); setTimeout(() => beep(1100, 0.1), 120); setTimeout(() => beep(1320, 0.2), 240);
      setMessage('YOU WIN! Press SPACE to play again.');
    }
  }

  function loseLife() {
    lives--;
    updateHUD();
    beep(110, 0.3, 0.3);
    if (lives <= 0) {
      gameState = 'gameover';
      setMessage('GAME OVER — Press SPACE to play again.');
    } else {
      gameState = 'dead';
      setTimeout(() => {
        if (gameState === 'dead') {
          resetBall();
          gameState = 'playing';
          setMessage('Press SPACE or click to launch');
        }
      }, 800);
    }
  }

  // ── Draw ───────────────────────────────────────────────────────────────────
  function draw() {
    ctx.clearRect(0, 0, W, H);

    // Bricks
    bricks.forEach(bk => {
      if (!bk.alive) return;
      const color = ROW_COLORS[bk.r % ROW_COLORS.length];
      
      // Draw brick body
      ctx.fillStyle = color;
      ctx.fillRect(bk.x, bk.y, BRICK_W, BRICK_H);
      
      // Draw outline to differentiate blocks
      ctx.strokeStyle = 'rgba(0,0,0,0.3)';
      ctx.lineWidth = 1;
      ctx.strokeRect(bk.x, bk.y, BRICK_W, BRICK_H);

      if (bk.cavity) {
        ctx.fillStyle = '#555';
        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.fillRect(bk.x, bk.y, BRICK_W, BRICK_H);
        ctx.strokeRect(bk.x, bk.y, BRICK_W, BRICK_H);
        ctx.fillStyle = color;
        ctx.font = 'bold 9px Courier New';
        ctx.textAlign = 'center';
        ctx.fillText('●', bk.x + BRICK_W / 2, bk.y + BRICK_H - 3);
      } else {
        // shine
        ctx.fillStyle = 'rgba(255,255,255,0.18)';
        ctx.fillRect(bk.x, bk.y, BRICK_W, 4);
      }
    });

    // Falling rows (Double mode penalty)
    fallingRows.forEach(fr => {
      fr.bricks.forEach(bk => {
        const color = ROW_COLORS[bk.r % ROW_COLORS.length];
        ctx.fillStyle = color;
        ctx.fillRect(bk.x, bk.y, BRICK_W, BRICK_H);
        ctx.strokeStyle = 'rgba(0,0,0,0.5)';
        ctx.lineWidth = 1;
        ctx.strokeRect(bk.x, bk.y, BRICK_W, BRICK_H);
        ctx.fillStyle = 'rgba(255,255,255,0.18)';
        ctx.fillRect(bk.x, bk.y, BRICK_W, 4);
      });
    });

    // Paddles
    const drawPaddle = (p) => {
      ctx.fillStyle = '#808000'; // Olive color as requested
      ctx.beginPath();
      ctx.roundRect(p.x, p.y, p.w, PADDLE_H, 4);
      ctx.fill();
    };
    drawPaddle(paddle);
    if (mode === 'double') drawPaddle(paddle2);

    // Balls
    balls.forEach(ball => {
      if (!ball.active) return;
      ctx.beginPath();
      ctx.arc(ball.x, ball.y, BALL_R, 0, Math.PI * 2);
      ctx.fillStyle = '#fff';
      ctx.fill();
      ctx.shadowColor = '#88ccff';
      ctx.shadowBlur = 8;
      ctx.fill();
      ctx.shadowBlur = 0;
    });

    // Overlay messages
    if (gameState === 'idle') {
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 32px Courier New';
      ctx.textAlign = 'center';
      ctx.fillText('SUPER BREAKOUT', W / 2, H / 2 - 20);
      ctx.font = '16px Courier New';
      ctx.fillStyle = '#aaa';
      ctx.fillText('Select a mode and press SPACE', W / 2, H / 2 + 20);
    }

    if (gameState === 'gameover') {
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#ff4444';
      ctx.font = 'bold 36px Courier New';
      ctx.textAlign = 'center';
      ctx.fillText('GAME OVER', W / 2, H / 2 - 10);
      ctx.fillStyle = '#aaa';
      ctx.font = '16px Courier New';
      ctx.fillText('Score: ' + score, W / 2, H / 2 + 24);
    }

    if (gameState === 'won') {
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#ffcc00';
      ctx.font = 'bold 36px Courier New';
      ctx.textAlign = 'center';
      ctx.fillText('YOU WIN!', W / 2, H / 2 - 10);
      ctx.fillStyle = '#aaa';
      ctx.font = '16px Courier New';
      ctx.fillText('Score: ' + score, W / 2, H / 2 + 24);
    }
  }

  // ── Game loop ──────────────────────────────────────────────────────────────
  function loop(ts) {
    const dt = ts - lastTime;
    lastTime = ts;
    update(dt);
    draw();
    animId = requestAnimationFrame(loop);
  }

  function startLoop() {
    if (animId) cancelAnimationFrame(animId);
    lastTime = performance.now();
    animId = requestAnimationFrame(loop);
  }

  // ── Input ──────────────────────────────────────────────────────────────────
  let mouseX = W / 2;

  canvas.addEventListener('mousemove', e => {
    const rect = canvas.getBoundingClientRect();
    mouseX = e.clientX - rect.left;
    movePaddles(mouseX);
  });

  canvas.addEventListener('click', () => launch());

  document.addEventListener('keydown', e => {
    if (e.code === 'Space') {
      e.preventDefault();
      launch();
    }
    if (e.code === 'KeyM') {
      muted = !muted;
      setMessage(muted ? 'Muted' : '');
    }
    if (e.code === 'ArrowLeft') movePaddles(paddle.x + paddle.w / 2 - 18);
    if (e.code === 'ArrowRight') movePaddles(paddle.x + paddle.w / 2 + 18);
  });

  // Continuous arrow key movement
  const keys = {};
  document.addEventListener('keydown', e => { keys[e.code] = true; });
  document.addEventListener('keyup', e => { keys[e.code] = false; });

  function processKeys() {
    if (keys['ArrowLeft']) movePaddles(paddle.x + paddle.w / 2 - 6);
    if (keys['ArrowRight']) movePaddles(paddle.x + paddle.w / 2 + 6);
  }

  function movePaddles(cx) {
    paddle.x = Math.max(0, Math.min(W - paddle.w, cx - paddle.w / 2));
    if (mode === 'double') {
      paddle2.x = Math.max(0, Math.min(W - paddle2.w, cx - paddle2.w / 2));
    }
  }

  function launch() {
    if (gameState === 'idle' || gameState === 'gameover' || gameState === 'won') {
      initGame();
      setMessage('');
      return;
    }
    if (gameState === 'playing') {
      let launched = false;
      balls.forEach(ball => {
        if (ball.onPaddle) {
          ball.onPaddle = false;
          const angle = (Math.random() * 40 - 20) * Math.PI / 180;
          const spd = BASE_SPEED;
          ball.vx = Math.sin(angle) * spd;
          ball.vy = -Math.abs(Math.cos(angle) * spd);
          launched = true;
        }
      });
      if (launched) setMessage('');
    }
  }

  // ── Mode buttons ───────────────────────────────────────────────────────────
  document.querySelectorAll('.mode-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.mode-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      mode = btn.dataset.mode;
      gameState = 'idle';
      initGame();
      // Re-idle so user sees the start screen
      gameState = 'idle';
      balls.forEach(b => { b.onPaddle = true; });
      setMessage('Press SPACE or click to start \u2022 Mouse / Arrow Keys to move paddle');
      updateHUD();
    });
  });

  // ── Patched loop with key processing ──────────────────────────────────────
  function loop2(ts) {
    const dt = ts - lastTime;
    lastTime = ts;
    processKeys();
    update(dt);
    draw();
    animId = requestAnimationFrame(loop2);
  }

  // ── Boot ───────────────────────────────────────────────────────────────────
  initGame();
  gameState = 'idle';
  balls.forEach(b => { b.onPaddle = true; });
  updateHUD();
  setMessage('Press SPACE or click to start \u2022 Mouse / Arrow Keys to move paddle');

  if (animId) cancelAnimationFrame(animId);
  lastTime = performance.now();
  animId = requestAnimationFrame(loop2);
})();
