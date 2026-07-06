(() => {
  const FIELD_W = 1920;
  const FIELD_H = 1080;

  const stage = document.getElementById('stage');
  const field = document.querySelector('.field');
  const ballEl = document.getElementById('ball');
  const paddleMeEl = document.getElementById('paddleMe');
  const paddleEnemyEl = document.getElementById('paddleEnemy');
  const timerEl = document.getElementById('timer');

  const startScreen = document.getElementById('startScreen');
  const victoryScreen = document.getElementById('victoryScreen');
  const defeatScreen = document.getElementById('defeatScreen');

  const startBtn = document.getElementById('startBtn');
  const victoryBtn = document.getElementById('victoryBtn');
  const defeatBtn = document.getElementById('defeatBtn');

  const confettiCanvas = document.getElementById('confetti');
  const confettiCtx = confettiCanvas.getContext('2d');
  confettiCanvas.width = FIELD_W;
  confettiCanvas.height = FIELD_H;

  // ---- Responsive scaling: keep the 1920x1080 design pixel-perfect, letterboxed ----
  function fitStage() {
    const scale = Math.min(window.innerWidth / FIELD_W, window.innerHeight / FIELD_H);
    field.style.transform = `scale(${scale})`;
  }
  window.addEventListener('resize', fitStage);
  fitStage();

  // ---- Geometry constants (from design) ----
  const WALL_LEFT_INNER = 82 + 62;   // 144
  const WALL_RIGHT_INNER = 1775;     // left wall's x coordinate
  const PADDLE_W = 360;
  const PADDLE_H = 68;
  const PADDLE_MIN_X = WALL_LEFT_INNER;
  const PADDLE_MAX_X = WALL_RIGHT_INNER - PADDLE_W;
  const PADDLE_CENTER_X = (PADDLE_MIN_X + PADDLE_MAX_X) / 2; // 780, matches design rest position

  const ENEMY_TOP = 49;
  const ENEMY_BOTTOM = ENEMY_TOP + PADDLE_H; // 117
  const PLAYER_TOP = 962;
  const PLAYER_BOTTOM = PLAYER_TOP + PADDLE_H; // 1030

  const BALL_SIZE = 92;
  const BALL_MIN_X = WALL_LEFT_INNER;
  const BALL_MAX_X = WALL_RIGHT_INNER - BALL_SIZE;

  const BASE_SPEED = 620; // px/sec, starting ball speed

  // Difficulty presets: how fast the enemy paddle can move, how wobbly its
  // aim is (px of sinusoidal error), and how quickly the ball accelerates
  // over the course of a match (px/sec of speed gained per second elapsed).
  const DIFFICULTY_PRESETS = {
    easy:   { enemySpeed: 420, wobble: 70, accel: 22, maxSpeed: 1100 },
    medium: { enemySpeed: 580, wobble: 30, accel: 36, maxSpeed: 1450 },
    hard:   { enemySpeed: 760, wobble: 6,  accel: 55, maxSpeed: 1900 },
  };
  let difficulty = 'medium';

  const diffButtons = document.querySelectorAll('.diff-btn');
  function setDifficulty(value) {
    difficulty = value;
    diffButtons.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.difficulty === value);
    });
  }
  diffButtons.forEach((btn) => {
    btn.addEventListener('click', () => setDifficulty(btn.dataset.difficulty));
  });

  let state = 'idle'; // idle | playing | victory | defeat
  let paddleMeX = PADDLE_CENTER_X;
  let paddleEnemyX = PADDLE_CENTER_X;
  let ball = { x: 0, y: 0, vx: 0, vy: 0 };
  let targetPaddleX = PADDLE_CENTER_X;
  let elapsed = 0;
  let lastTime = null;
  let rafId = null;

  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  function formatTime(t) {
    const totalSeconds = Math.floor(t);
    const m = Math.floor(totalSeconds / 60).toString().padStart(2, '0');
    const s = (totalSeconds % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
  }

  function resetPositions() {
    paddleMeX = PADDLE_CENTER_X;
    paddleEnemyX = PADDLE_CENTER_X;
    targetPaddleX = PADDLE_CENTER_X;
    ball.x = FIELD_W / 2 - BALL_SIZE / 2;
    ball.y = FIELD_H / 2 - BALL_SIZE / 2;
    const angle = (Math.random() * 0.5 + 0.25) * Math.PI; // between 45 and 135 deg
    const dir = Math.random() < 0.5 ? -1 : 1;
    ball.vx = Math.cos(angle) * BASE_SPEED * dir;
    ball.vy = (Math.random() < 0.5 ? -1 : 1) * BASE_SPEED;
    elapsed = 0;
    render();
  }

  function render() {
    paddleMeEl.style.transform = `translate3d(${paddleMeX}px, ${PLAYER_TOP}px, 0)`;
    paddleEnemyEl.style.transform = `translate3d(${paddleEnemyX}px, ${ENEMY_TOP}px, 0)`;
    ballEl.style.transform = `translate3d(${ball.x}px, ${ball.y}px, 0)`;
    timerEl.textContent = formatTime(elapsed);
  }

  function showOverlay(el) {
    startScreen.classList.add('hidden');
    victoryScreen.classList.add('hidden');
    defeatScreen.classList.add('hidden');
    if (el) el.classList.remove('hidden');
  }

  // ---- Confetti (victory celebration) ----
  const CONFETTI_COLORS = ['#268b14', '#6eb3f3', '#ffd23f', '#ff6b6b', '#ffffff', '#f77f00'];
  const CONFETTI_GRAVITY = 900; // px/sec^2
  const CONFETTI_DRAG = 0.35; // air resistance, 1/sec
  const CONFETTI_DURATION = 4500; // ms, safety cap even if particles never fully settle

  let confettiParticles = [];
  let confettiRafId = null;
  let confettiLastTime = null;
  let confettiStartTime = null;

  function spawnConfetti() {
    confettiParticles = [];
    const count = 180;
    for (let i = 0; i < count; i++) {
      const fromLeft = i % 2 === 0;
      confettiParticles.push({
        x: fromLeft ? -20 : FIELD_W + 20,
        y: FIELD_H * 0.15 + Math.random() * FIELD_H * 0.5,
        vx: (fromLeft ? 1 : -1) * (500 + Math.random() * 500),
        vy: -600 - Math.random() * 500,
        size: 8 + Math.random() * 10,
        color: CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)],
        rotation: Math.random() * Math.PI * 2,
        rotationSpeed: (Math.random() - 0.5) * 10,
        sway: Math.random() * Math.PI * 2,
        swaySpeed: 1 + Math.random() * 2,
        shape: Math.random() < 0.5 ? 'rect' : 'circle',
      });
    }
    confettiLastTime = null;
    confettiStartTime = performance.now();
    if (confettiRafId) cancelAnimationFrame(confettiRafId);
    confettiRafId = requestAnimationFrame(confettiLoop);
  }

  function stopConfetti() {
    if (confettiRafId) cancelAnimationFrame(confettiRafId);
    confettiRafId = null;
    confettiParticles = [];
    confettiCtx.clearRect(0, 0, FIELD_W, FIELD_H);
  }

  function confettiLoop(ts) {
    if (confettiLastTime === null) confettiLastTime = ts;
    const dt = Math.min((ts - confettiLastTime) / 1000, 0.033);
    confettiLastTime = ts;

    confettiCtx.clearRect(0, 0, FIELD_W, FIELD_H);

    let anyOnScreen = false;
    const drag = Math.exp(-CONFETTI_DRAG * dt * 10);
    for (const p of confettiParticles) {
      p.vy += CONFETTI_GRAVITY * dt;
      p.vx *= drag;
      p.sway += p.swaySpeed * dt;
      p.x += p.vx * dt + Math.sin(p.sway) * 60 * dt;
      p.y += p.vy * dt;
      p.rotation += p.rotationSpeed * dt;

      if (p.y < FIELD_H + 40 && p.y > -60 && p.x > -60 && p.x < FIELD_W + 60) {
        anyOnScreen = true;
      }

      confettiCtx.save();
      confettiCtx.translate(p.x, p.y);
      confettiCtx.rotate(p.rotation);
      confettiCtx.fillStyle = p.color;
      if (p.shape === 'rect') {
        confettiCtx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
      } else {
        confettiCtx.beginPath();
        confettiCtx.arc(0, 0, p.size / 2, 0, Math.PI * 2);
        confettiCtx.fill();
      }
      confettiCtx.restore();
    }

    const elapsedConfetti = ts - confettiStartTime;
    if (anyOnScreen && elapsedConfetti < CONFETTI_DURATION) {
      confettiRafId = requestAnimationFrame(confettiLoop);
    } else {
      confettiCtx.clearRect(0, 0, FIELD_W, FIELD_H);
      confettiRafId = null;
    }
  }

  function startGame() {
    state = 'playing';
    showOverlay(null);
    stopConfetti();
    ballEl.style.visibility = 'visible';
    resetPositions();
    lastTime = null;
    if (rafId) cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(loop);
  }

  function endGame(won) {
    state = won ? 'victory' : 'defeat';
    ballEl.style.visibility = 'hidden';
    showOverlay(won ? victoryScreen : defeatScreen);
    if (won) spawnConfetti();
    if (rafId) cancelAnimationFrame(rafId);
    rafId = null;
  }

  function loop(ts) {
    if (lastTime === null) lastTime = ts;
    const dt = Math.min((ts - lastTime) / 1000, 0.033);
    lastTime = ts;

    if (state === 'playing') {
      update(dt);
      render();
      rafId = requestAnimationFrame(loop);
    }
  }

  function update(dt) {
    elapsed += dt;
    const preset = DIFFICULTY_PRESETS[difficulty];

    // Player paddle eases toward pointer/keyboard target
    paddleMeX += (targetPaddleX - paddleMeX) * Math.min(1, dt * 18);
    paddleMeX = clamp(paddleMeX, PADDLE_MIN_X, PADDLE_MAX_X);

    // Enemy AI chases the ball's x position at limited speed, with a bit of
    // wobble so lower difficulties are visibly less precise
    const wobble = Math.sin(elapsed * 2.3) * preset.wobble;
    const enemyTarget = clamp(ball.x + BALL_SIZE / 2 - PADDLE_W / 2 + wobble, PADDLE_MIN_X, PADDLE_MAX_X);
    const enemyDiff = enemyTarget - paddleEnemyX;
    const enemyStep = preset.enemySpeed * dt;
    if (Math.abs(enemyDiff) <= enemyStep) {
      paddleEnemyX = enemyTarget;
    } else {
      paddleEnemyX += Math.sign(enemyDiff) * enemyStep;
    }
    paddleEnemyX = clamp(paddleEnemyX, PADDLE_MIN_X, PADDLE_MAX_X);

    // Ball speed ramps up continuously over the match so rounds stay short and intense
    const targetSpeed = Math.min(preset.maxSpeed, BASE_SPEED + elapsed * preset.accel);
    const currentSpeed = Math.hypot(ball.vx, ball.vy);
    if (currentSpeed > 0) {
      const scale = targetSpeed / currentSpeed;
      ball.vx *= scale;
      ball.vy *= scale;
    }

    // Move ball
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;

    // Side walls
    if (ball.x <= BALL_MIN_X) {
      ball.x = BALL_MIN_X;
      ball.vx = Math.abs(ball.vx);
    } else if (ball.x >= BALL_MAX_X) {
      ball.x = BALL_MAX_X;
      ball.vx = -Math.abs(ball.vx);
    }

    // Player paddle (bottom) collision
    if (ball.vy > 0 && ball.y + BALL_SIZE >= PLAYER_TOP && ball.y + BALL_SIZE <= PLAYER_BOTTOM + 24) {
      const overlap = ball.x + BALL_SIZE > paddleMeX && ball.x < paddleMeX + PADDLE_W;
      if (overlap) {
        ball.y = PLAYER_TOP - BALL_SIZE;
        bounceOffPaddle(paddleMeX, -1);
      }
    }

    // Enemy paddle (top) collision
    if (ball.vy < 0 && ball.y <= ENEMY_BOTTOM && ball.y >= ENEMY_TOP - 24) {
      const overlap = ball.x + BALL_SIZE > paddleEnemyX && ball.x < paddleEnemyX + PADDLE_W;
      if (overlap) {
        ball.y = ENEMY_BOTTOM;
        bounceOffPaddle(paddleEnemyX, 1);
      }
    }

    // Out of bounds -> win/lose
    if (ball.y + BALL_SIZE < 0) {
      endGame(true);
    } else if (ball.y > FIELD_H) {
      endGame(false);
    }
  }

  function bounceOffPaddle(paddleX, direction) {
    const hitPos = (ball.x + BALL_SIZE / 2 - paddleX) / PADDLE_W; // 0..1
    const offset = clamp(hitPos - 0.5, -0.5, 0.5); // -0.5..0.5
    const speed = Math.hypot(ball.vx, ball.vy);
    const angle = offset * (Math.PI / 2.4); // spread angle
    ball.vx = Math.sin(angle) * speed;
    ball.vy = direction * Math.cos(angle) * speed;
  }

  // ---- Input ----
  field.addEventListener('mousemove', (e) => {
    if (state !== 'playing') return;
    const rect = field.getBoundingClientRect();
    const scale = rect.width / FIELD_W;
    const localX = (e.clientX - rect.left) / scale;
    targetPaddleX = clamp(localX - PADDLE_W / 2, PADDLE_MIN_X, PADDLE_MAX_X);
  });

  const keys = { left: false, right: false };
  window.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') keys.left = true;
    if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') keys.right = true;
  });
  window.addEventListener('keyup', (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') keys.left = false;
    if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') keys.right = false;
  });

  const KEY_SPEED = 900; // px/sec
  setInterval(() => {
    if (state !== 'playing') return;
    if (keys.left) targetPaddleX = clamp(targetPaddleX - KEY_SPEED / 60, PADDLE_MIN_X, PADDLE_MAX_X);
    if (keys.right) targetPaddleX = clamp(targetPaddleX + KEY_SPEED / 60, PADDLE_MIN_X, PADDLE_MAX_X);
  }, 1000 / 60);

  startBtn.addEventListener('click', startGame);
  victoryBtn.addEventListener('click', startGame);
  defeatBtn.addEventListener('click', startGame);

  // initial paint
  render();
})();
