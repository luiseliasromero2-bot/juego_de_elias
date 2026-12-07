const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
const bgImage = new Image();
bgImage.src = 'img/fondo_casa.png';

const startScreen = document.getElementById('startScreen');
const endScreen = document.getElementById('endScreen');
const endTitle = document.getElementById('endTitle');
const endMessage = document.getElementById('endMessage');
const startBtn = document.getElementById('startBtn');
const restartBtn = document.getElementById('restartBtn');
const muteBtn = document.getElementById('muteBtn');
const pauseScreen = document.getElementById('pauseScreen');
const resumeBtn = document.getElementById('resumeBtn');
const quitBtn = document.getElementById('quitBtn');
const dashBtn = document.getElementById('dashBtn');

// --- CARGA DE SPRITES DEL PERSONAJE ---
const spriteNames = ['idle', 'walk0', 'walk2', 'walk4', 'walk6', 'interact', 'climb0', 'climb1'];
const sprites = {};
spriteNames.forEach(name => {
  const img = new Image();
  img.src = `img/character_maleAdventurer_${name}.png`;
  sprites[name] = img;
});

let gameState = 'MENU';
let currentLevel = 1;
const maxLevels = 20;
let levelBannerTimer = 0;

let waterTank = 100;
let leaksFixed = 0;
let totalLeaksGoal = 3;
let spawnTimer = 0;
let dripSoundTimer = 0;
let lastTime = 0;

// --- SISTEMA DE MEJORAS (MÁXIMO 3) ---
const playerUpgrades = {
  speed: false,
  dash: false,
  fastFix: false,
  extraWater: false,
  ecoValves: false
};

const UPGRADE_POOL = [
  { id: 'speed', name: '👟 Botas Ligeras', desc: 'Aumenta tu velocidad al correr un 30%.' },
  { id: 'dash', name: '⚡ Turbo Horizontal', desc: 'Presiona [SHIFT] o el botón ⚡ para impulsarte rápido (10s recarga).' },
  { id: 'fastFix', name: '🔧 Llave Maestra', desc: 'Reparas fugas un 30% más rápido en mini-juegos.' },
  { id: 'extraWater', name: '💧 Tanque Extra', desc: 'Recuperas el doble de agua (+12%) por reparación.' },
  { id: 'ecoValves', name: '🛡️ Válvulas Eco', desc: 'Reduce un 20% la pérdida de agua por fugas.' }
];

let upgradeChoices = [];
let dashCooldown = 0;
let dashTimer = 0;

const keys = {};
const mouse = { x: 0, y: 0, down: false };

const player = {
  x: 180,
  y: 512,
  floor: 1,
  width: 58,
  height: 76,
  speed: 250,
  facing: 1,
  animTimer: 0,
  animFrame: 0,
  isMoving: false,
  isClimbing: false,
  targetY: 512
};

const stairs = { x: 365, width: 70 };

const leakSpots = [
  { id: 0, name: 'Regadera del Baño', room: 'BAÑO (Piso 2)', floor: 2, x: 130, y: 278, type: 'ROTATE', active: false, drainRate: 2.0 },
  { id: 1, name: 'Lavabo Principal', room: 'CUARTO DE ASEO (Piso 2)', floor: 2, x: 555, y: 278, type: 'TIMING', active: false, drainRate: 2.1 },
  { id: 2, name: 'Fregadero de Cocina', room: 'COCINA (Piso 1)', floor: 1, x: 155, y: 512, type: 'MASH', active: false, drainRate: 2.2 },
  { id: 3, name: 'Manguera del Patio', room: 'JARDÍN (Piso 1)', floor: 1, x: 655, y: 512, type: 'CLICK_HOLES', active: false, drainRate: 2.3 }
];

let activeLeak = null;
let mgData = {};

// --- RÉCORD LOCAL Y EVENTO DE LLUVIA ---
let bestLevel = parseInt(localStorage.getItem('mcd_bestLevel')) || 1;
let totalLitersSaved = parseInt(localStorage.getItem('mcd_totalLiters')) || 0;

const rainEvent = {
  active: false,
  timer: 14,
  duration: 9,
  x: 615,
  y: 512
};

function updateRecordUI() {
  const box = document.getElementById('recordBox');
  if (box) {
    box.textContent = `🏆 Récord: Nivel ${bestLevel} | ${totalLitersSaved} L ahorrados`;
  }
}
updateRecordUI();

function updateDashBtn() {
  if (dashBtn) dashBtn.hidden = !playerUpgrades.dash;
}

// --- TECLADO ---
window.addEventListener('keydown', (e) => {
  keys[e.code] = true;

  if (e.code === 'Escape') {
    if (gameState === 'MINIGAME') {
      gameState = 'PLAYING';
      activeLeak = null;
    } else if (gameState === 'PLAYING') {
      togglePause(true);
    } else if (gameState === 'PAUSED') {
      togglePause(false);
    }
    return;
  }

  if (gameState === 'PLAYING') {
    if (e.code === 'KeyE' && !player.isClimbing) {
      tryInteract();
    } else if ((e.code === 'ShiftLeft' || e.code === 'ShiftRight') && playerUpgrades.dash && dashCooldown <= 0 && !player.isClimbing) {
      dashTimer = 0.22;
      dashCooldown = 10.0;
      if (typeof SoundFX !== 'undefined') SoundFX.interact();
    }
  } else if (gameState === 'MINIGAME') {
    if (e.code === 'Space') {
      e.preventDefault();
      handleMinigameSpace();
    }
  } else if (gameState === 'UPGRADE') {
    if (e.code === 'Digit1' && upgradeChoices) selectUpgrade(0);
    if (e.code === 'Digit2' && upgradeChoices) selectUpgrade(1);
    if (e.code === 'Digit3' && upgradeChoices) selectUpgrade(2);
  }
});

window.addEventListener('keyup', (e) => { keys[e.code] = false; });

// --- PUNTERO (MOUSE / TOUCH / LÁPIZ) ---
function updatePointer(e) {
  const rect = canvas.getBoundingClientRect();
  mouse.x = (e.clientX - rect.left) * (canvas.width / rect.width);
  mouse.y = (e.clientY - rect.top) * (canvas.height / rect.height);
}

canvas.addEventListener('pointermove', (e) => {
  updatePointer(e);
  if (gameState === 'MINIGAME' && activeLeak?.type === 'ROTATE' && mouse.down) {
    handleRotateDrag();
  }
});

canvas.addEventListener('pointerdown', (e) => {
  updatePointer(e);
  mouse.down = true;
  if (mgData) mgData.lastAngle = null;
  canvas.setPointerCapture?.(e.pointerId);

  if (gameState === 'MINIGAME') {
    handleMinigameClick();
  } else if (gameState === 'UPGRADE') {
    for (let i = 0; i < upgradeChoices.length; i++) {
      const cx = 80 + i * 225;
      const cy = 175;
      if (mouse.x >= cx && mouse.x <= cx + 190 && mouse.y >= cy && mouse.y <= cy + 230) {
        selectUpgrade(i);
        break;
      }
    }
  }
});

function releasePointer() {
  mouse.down = false;
  if (mgData) mgData.lastAngle = null;
}
window.addEventListener('pointerup', releasePointer);
window.addEventListener('pointercancel', releasePointer);

// --- CONTROLES TÁCTILES ---
// Botones que se mantienen presionados (movimiento)
document.querySelectorAll('[data-hold]').forEach(btn => {
  const code = btn.dataset.hold;
  const press = (e) => { e.preventDefault(); keys[code] = true; btn.setPointerCapture?.(e.pointerId); };
  const release = (e) => { e.preventDefault(); keys[code] = false; };
  btn.addEventListener('pointerdown', press);
  btn.addEventListener('pointerup', release);
  btn.addEventListener('pointercancel', release);
  btn.addEventListener('lostpointercapture', release);
});

// Botones de un solo toque (E, ESC, SHIFT): simulan la tecla
document.querySelectorAll('[data-tap]').forEach(btn => {
  btn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    window.dispatchEvent(new KeyboardEvent('keydown', { code: btn.dataset.tap }));
    window.dispatchEvent(new KeyboardEvent('keyup', { code: btn.dataset.tap }));
  });
});

document.addEventListener('contextmenu', (e) => {
  if (e.target.closest('.touch-controls') || e.target === canvas) e.preventDefault();
});

// --- BOTONES DE MENÚ ---
startBtn.addEventListener('click', () => {
  if (typeof SoundFX !== 'undefined') SoundFX.init();
  startGame();
});

restartBtn.addEventListener('click', () => {
  if (typeof SoundFX !== 'undefined') SoundFX.init();
  startGame();
});

muteBtn.addEventListener('click', () => {
  if (typeof SoundFX !== 'undefined') {
    SoundFX.init();
    const isMuted = SoundFX.toggleMute();
    muteBtn.textContent = isMuted ? '🔇 Silencio' : '🔊 Sonido';
  }
});

function togglePause(pause) {
  if (pause) {
    gameState = 'PAUSED';
    pauseScreen.classList.remove('hidden');
  } else {
    gameState = 'PLAYING';
    pauseScreen.classList.add('hidden');
    lastTime = performance.now();
    requestAnimationFrame(gameLoop);
  }
}

resumeBtn.addEventListener('click', () => togglePause(false));

quitBtn.addEventListener('click', () => {
  pauseScreen.classList.add('hidden');
  startScreen.classList.remove('hidden');
  gameState = 'MENU';
});

// --- FLUJO DEL JUEGO ---
function startGame() {
  Object.keys(playerUpgrades).forEach(k => playerUpgrades[k] = false);
  updateDashBtn();
  dashCooldown = 0;
  dashTimer = 0;

  startLevel(1);
  startScreen.classList.add('hidden');
  endScreen.classList.add('hidden');
  gameState = 'PLAYING';
  lastTime = performance.now();
  requestAnimationFrame(gameLoop);
}

function startLevel(lvl) {
  currentLevel = lvl;
  waterTank = 100;
  leaksFixed = 0;
  totalLeaksGoal = 3 + Math.floor((lvl - 1) / 3);
  spawnTimer = 1.0;
  levelBannerTimer = 2.0;
  player.x = 240;
  player.floor = 1;
  player.y = 512;
  player.isClimbing = false;
  activeLeak = null;

  leakSpots.forEach(spot => spot.active = false);
  activateRandomLeak();
  if (lvl >= 6) activateRandomLeak();
  if (lvl >= 14) activateRandomLeak();
}

function openUpgradeSelection() {
  gameState = 'UPGRADE';
  const available = UPGRADE_POOL.filter(u => !playerUpgrades[u.id]);
  upgradeChoices = available.sort(() => Math.random() - 0.5).slice(0, 3);
}

function selectUpgrade(index) {
  const chosen = upgradeChoices[index];
  if (!chosen) return;
  playerUpgrades[chosen.id] = true;
  updateDashBtn();
  if (typeof SoundFX !== 'undefined') SoundFX.fixSuccess();
  upgradeChoices = [];
  startLevel(currentLevel + 1);
  gameState = 'PLAYING';
}

function endGame(victory) {
  gameState = 'END';
  endScreen.classList.remove('hidden');
  const litrosAhorrados = (currentLevel - 1) * 180 + leaksFixed * 45;

  if (victory) {
    if (typeof SoundFX !== 'undefined') SoundFX.win();
    endTitle.textContent = '¡Leyenda del Agua!';
    endTitle.style.color = '#00f2fe';
    endMessage.textContent = `¡Superaste los ${maxLevels} niveles y ahorraste ${litrosAhorrados} litros de agua!`;
  } else {
    if (typeof SoundFX !== 'undefined') SoundFX.lose();
    endTitle.textContent = `¡Reserva Agotada en Nivel ${currentLevel}!`;
    endTitle.style.color = '#ff6b6b';
    endMessage.textContent = `Llegaste al nivel ${currentLevel} de ${maxLevels} y reparaste ${leaksFixed} fugas antes de quedarte sin agua.`;
  }
}

function activateRandomLeak() {
  const inactive = leakSpots.filter(s => !s.active);
  if (inactive.length > 0) {
    const chosen = inactive[Math.floor(Math.random() * inactive.length)];
    chosen.active = true;
    if (typeof SoundFX !== 'undefined') SoundFX.drip();
  }
}

function tryInteract() {
  // 1. Recolectar agua de lluvia en el Jardín (Piso 1)
  if (rainEvent.active && player.floor === 1 && Math.abs(player.x - rainEvent.x) < 65) {
    rainEvent.active = false;
    rainEvent.timer = 16 + Math.random() * 6;
    waterTank = Math.min(100, waterTank + 15);
    totalLitersSaved += 60;
    localStorage.setItem('mcd_totalLiters', totalLitersSaved);
    updateRecordUI();
    if (typeof SoundFX !== 'undefined') SoundFX.fixSuccess();
    return;
  }

  // 2. Reparar fugas normales
  for (const spot of leakSpots) {
    if (!spot.active || spot.floor !== player.floor) continue;
    if (Math.abs(player.x - spot.x) < 65) {
      startMinigame(spot);
      break;
    }
  }
}

function startMinigame(spot) {
  if (typeof SoundFX !== 'undefined') SoundFX.interact();
  activeLeak = spot;
  gameState = 'MINIGAME';
  if (spot.type === 'ROTATE') mgData = { progress: 0, lastAngle: null };
  else if (spot.type === 'MASH') mgData = { progress: 0 };
  else if (spot.type === 'TIMING') mgData = { cursor: 0, dir: 1, hits: 0, targetStart: 0.38, targetWidth: 0.24 };
  else if (spot.type === 'CLICK_HOLES') {
    const holes = [];
    const count = currentLevel >= 10 ? 5 : 4;
    while (holes.length < count) {
      const rx = 255 + Math.random() * 290;
      const ry = 278 + Math.random() * 34;
      if (!holes.some(h => Math.hypot(h.x - rx, h.y - ry) < 42)) {
        holes.push({ x: rx, y: ry, fixed: false });
      }
    }
    mgData = { holes };
  }
}

function completeMinigame() {
  if (typeof SoundFX !== 'undefined') SoundFX.fixSuccess();
  activeLeak.active = false;
  activeLeak = null;
  leaksFixed++;
  totalLitersSaved += 45;
  if (currentLevel > bestLevel) bestLevel = currentLevel;
  localStorage.setItem('mcd_totalLiters', totalLitersSaved);
  localStorage.setItem('mcd_bestLevel', bestLevel);
  updateRecordUI();

  const bonus = playerUpgrades.extraWater ? 12 : 6;
  waterTank = Math.min(100, waterTank + bonus);
  gameState = 'PLAYING';

  if (leaksFixed >= totalLeaksGoal) {
    if (currentLevel < maxLevels) {
      if (typeof SoundFX !== 'undefined') SoundFX.win();
      const upgradesCount = Object.values(playerUpgrades).filter(Boolean).length;
      // Cada 5 niveles (5, 10, 15) ofrece mejora hasta un máximo de 3
      if (currentLevel % 5 === 0 && upgradesCount < 3) {
        openUpgradeSelection();
      } else {
        startLevel(currentLevel + 1);
      }
    } else {
      endGame(true);
    }
  } else if (!leakSpots.some(s => s.active)) {
    activateRandomLeak();
  }
}

function handleRotateDrag() {
  const angle = Math.atan2(mouse.y - 290, mouse.x - 400);
  if (mgData.lastAngle !== null && mgData.lastAngle !== undefined) {
    let diff = angle - mgData.lastAngle;
    if (diff > Math.PI) diff -= Math.PI * 2;
    if (diff < -Math.PI) diff += Math.PI * 2;
    if (Math.abs(diff) < 0.5) {
      const fixMult = playerUpgrades.fastFix ? 1.3 : 1.0;
      mgData.progress += Math.abs(diff) * 14 * fixMult;
      if (Math.random() < 0.2 && typeof SoundFX !== 'undefined') SoundFX.progress();
    }
  }
  mgData.lastAngle = angle;
  if (mgData.progress >= 100) completeMinigame();
}

function handleMinigameSpace() {
  if (!activeLeak) return;
  if (activeLeak.type === 'MASH') {
    const fixMult = playerUpgrades.fastFix ? 1.3 : 1.0;
    mgData.progress += 14 * fixMult;
    if (typeof SoundFX !== 'undefined') SoundFX.progress();
    if (mgData.progress >= 100) completeMinigame();
  } else if (activeLeak.type === 'TIMING') checkTimingHit();
}

function handleMinigameClick() {
  if (!activeLeak) return;
  if (activeLeak.type === 'TIMING') checkTimingHit();
  else if (activeLeak.type === 'MASH') handleMinigameSpace();
  else if (activeLeak.type === 'CLICK_HOLES') {
    for (const h of mgData.holes) {
      if (!h.fixed && Math.hypot(mouse.x - h.x, mouse.y - h.y) < 26) {
        h.fixed = true;
        if (typeof SoundFX !== 'undefined') SoundFX.progress();
      }
    }
    if (mgData.holes.every(h => h.fixed)) completeMinigame();
  }
}

function checkTimingHit() {
  const inZone = mgData.cursor >= mgData.targetStart && mgData.cursor <= mgData.targetStart + mgData.targetWidth;
  if (inZone) {
    mgData.hits++;
    if (typeof SoundFX !== 'undefined') SoundFX.progress();
    mgData.targetStart = 0.15 + Math.random() * 0.55;
    if (mgData.hits >= 3) completeMinigame();
  } else {
    mgData.hits = Math.max(0, mgData.hits - 1);
  }
}

// --- ACTUALIZACIÓN ---
function update(dt) {
  if (gameState !== 'PLAYING' && gameState !== 'MINIGAME') return;
  if (levelBannerTimer > 0) levelBannerTimer -= dt;
  if (dashCooldown > 0) dashCooldown = Math.max(0, dashCooldown - dt);
  if (dashTimer > 0) dashTimer = Math.max(0, dashTimer - dt);

  if (gameState === 'PLAYING') {
    if (player.isClimbing) {
      const dir = Math.sign(player.targetY - player.y);
      player.y += dir * 300 * dt;
      player.animTimer += dt;
      if (player.animTimer >= 0.09) {
        player.animTimer = 0;
        player.animFrame = (player.animFrame + 1) % 2;
      }
      if ((dir < 0 && player.y <= player.targetY) || (dir > 0 && player.y >= player.targetY)) {
        player.y = player.targetY;
        player.isClimbing = false;
        player.animFrame = 0;
      }
    } else {
      let vx = 0;
      if (dashTimer > 0) {
        vx = player.facing;
      } else {
        if (keys['KeyA'] || keys['ArrowLeft']) { vx = -1; player.facing = -1; }
        if (keys['KeyD'] || keys['ArrowRight']) { vx = 1; player.facing = 1; }
      }

      const stairsCenter = stairs.x + stairs.width / 2;
      if (Math.abs(player.x - stairsCenter) < 45 && dashTimer <= 0) {
        if ((keys['KeyW'] || keys['ArrowUp']) && player.floor === 1) {
          player.x = stairsCenter;
          player.floor = 2;
          player.targetY = 278;
          player.isClimbing = true;
        } else if ((keys['KeyS'] || keys['ArrowDown']) && player.floor === 2) {
          player.x = stairsCenter;
          player.floor = 1;
          player.targetY = 512;
          player.isClimbing = true;
        }
      }

      const baseSpeed = playerUpgrades.speed ? player.speed * 1.3 : player.speed;
      const currentSpeed = dashTimer > 0 ? 1600 : baseSpeed;

      player.x += vx * currentSpeed * dt;
      player.x = Math.max(55, Math.min(745, player.x));
      player.isMoving = vx !== 0;

      if (player.isMoving) {
        player.animTimer += dt;
        if (player.animTimer >= 0.11) {
          player.animTimer = 0;
          player.animFrame = (player.animFrame + 1) % 4;
        }
      } else {
        player.animFrame = 0;
      }
    }
  }

  if (gameState === 'MINIGAME' && activeLeak) {
    if (activeLeak.type === 'MASH') mgData.progress = Math.max(0, mgData.progress - 22 * dt);
    else if (activeLeak.type === 'TIMING') {
      mgData.cursor += mgData.dir * (1.1 + (currentLevel - 1) * 0.04) * dt;
      if (mgData.cursor >= 1) { mgData.cursor = 1; mgData.dir = -1; }
      if (mgData.cursor <= 0) { mgData.cursor = 0; mgData.dir = 1; }
    }
  }

  // +5% de dificultad por cada nivel nuevo
  const levelMultiplier = 1 + (currentLevel - 1) * 0.05;
  const ecoMultiplier = playerUpgrades.ecoValves ? 0.8 : 1.0;

  let activeCount = 0;
  for (const spot of leakSpots) {
    if (spot.active) {
      activeCount++;
      waterTank -= spot.drainRate * levelMultiplier * ecoMultiplier * dt;
    }
  }

  if (activeCount > 0) {
    dripSoundTimer += dt;
    if (dripSoundTimer >= 1.4) { dripSoundTimer = 0; if (typeof SoundFX !== 'undefined') SoundFX.drip(); }
  }

  spawnTimer += dt;
  const spawnInterval = Math.max(3.5, 7.5 / levelMultiplier);
  if (spawnTimer >= spawnInterval && activeCount < 4) {
    spawnTimer = 0;
    activateRandomLeak();
  }

  // Ciclo del evento de lluvia en el Jardín
  if (!rainEvent.active) {
    rainEvent.timer -= dt;
    if (rainEvent.timer <= 0) {
      rainEvent.active = true;
      rainEvent.duration = 9.0;
    }
  } else {
    rainEvent.duration -= dt;
    if (rainEvent.duration <= 0) {
      rainEvent.active = false;
      rainEvent.timer = 15 + Math.random() * 6;
    }
  }

  if (waterTank <= 0) { waterTank = 0; endGame(false); }
}

// --- DIBUJO ---
function drawHouse() {
  if (bgImage.complete && bgImage.naturalWidth > 0) {
    ctx.drawImage(bgImage, 0, 60, 800, 490);
  } else {
    ctx.fillStyle = '#264653';
    ctx.fillRect(0, 60, 800, 490);
  }
}

function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  drawHouse();

  if (Math.abs(player.x - (stairs.x + stairs.width / 2)) < 45 && gameState === 'PLAYING') {
    ctx.fillStyle = '#f1c40f';
    ctx.font = 'bold 13px Segoe UI';
    ctx.textAlign = 'center';
    ctx.fillText(player.floor === 1 ? '▲ Subir' : '▼ Bajar', stairs.x + stairs.width / 2, 252);
  }

  const pulse = Math.sin(performance.now() / 160) * 4;
  for (const spot of leakSpots) {
    if (!spot.active) continue;

    // Charco en el piso
    ctx.fillStyle = 'rgba(0, 198, 255, 0.5)';
    ctx.beginPath();
    ctx.ellipse(spot.x, spot.y, 35 + pulse, 8, 0, 0, Math.PI * 2);
    ctx.fill();

    // 3 gotas de agua cayendo
    ctx.fillStyle = '#00f2fe';
    for (let i = 0; i < 3; i++) {
      const dropProgress = ((performance.now() / 450) + i * 0.33) % 1;
      const dropY = (spot.y - 68) + dropProgress * 66;
      const dropX = spot.x + (i - 1) * 8;
      ctx.beginPath();
      ctx.arc(dropX, dropY, 4, 0, Math.PI * 2);
      ctx.fill();
    }

    // Alerta flotante
    ctx.fillStyle = '#ff6b6b';
    ctx.font = 'bold 15px Segoe UI';
    ctx.textAlign = 'center';
    ctx.fillText('💧 ¡FUGA!', spot.x, spot.y - 88);

    if (spot.floor === player.floor && Math.abs(player.x - spot.x) < 65 && gameState === 'PLAYING') {
      ctx.fillStyle = '#f1c40f';
      ctx.font = 'bold 14px Segoe UI';
      ctx.fillText('Presiona [E] / 🔧 para reparar', spot.x, spot.y - 106);
    }
  }

  // Evento de lluvia en el Jardín
  if (rainEvent.active) {
    ctx.fillStyle = '#90e0ef';
    ctx.beginPath();
    ctx.arc(rainEvent.x - 18, 335, 18, 0, Math.PI * 2);
    ctx.arc(rainEvent.x + 2, 328, 22, 0, Math.PI * 2);
    ctx.arc(rainEvent.x + 22, 336, 17, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#00f2fe';
    ctx.lineWidth = 2;
    for (let i = 0; i < 6; i++) {
      const rx = rainEvent.x - 24 + i * 10;
      const ry = 355 + ((performance.now() / 3 + i * 25) % 145);
      ctx.beginPath(); ctx.moveTo(rx, ry); ctx.lineTo(rx - 3, ry + 10); ctx.stroke();
    }

    ctx.fillStyle = '#f1c40f';
    ctx.fillRect(rainEvent.x - 14, rainEvent.y - 24, 28, 24);

    ctx.fillStyle = '#00f2fe';
    ctx.font = 'bold 14px Segoe UI';
    ctx.textAlign = 'center';
    ctx.fillText(`🌧️ ¡LLUVIA! (${Math.ceil(rainEvent.duration)}s)`, rainEvent.x, 305);

    if (player.floor === 1 && Math.abs(player.x - rainEvent.x) < 65 && gameState === 'PLAYING') {
      ctx.fillStyle = '#2ecc71';
      ctx.font = 'bold 14px Segoe UI';
      ctx.fillText('Presiona [E] / 🔧 para recolectar (+15% Agua)', rainEvent.x, rainEvent.y - 36);
    }
  }

  // Personaje
  const walkFrames = ['walk0', 'walk2', 'walk4', 'walk6'];
  const climbFrames = ['climb0', 'climb1'];
  let currentKey = 'idle';
  if (player.isClimbing) currentKey = climbFrames[player.animFrame % 2];
  else if (gameState === 'MINIGAME') currentKey = 'interact';
  else if (player.isMoving) currentKey = walkFrames[player.animFrame];

  const sprite = sprites[currentKey];
  ctx.save();
  ctx.translate(player.x, player.y);
  ctx.scale(player.facing, 1);
  if (sprite && sprite.complete && sprite.naturalWidth > 0) {
    ctx.drawImage(sprite, -player.width / 2, -player.height, player.width, player.height);
  } else {
    ctx.fillStyle = '#00f2fe';
    ctx.fillRect(-16, -60, 32, 60);
  }
  ctx.restore();

  drawHUD();

  // Indicador de Turbo
  if (playerUpgrades.dash && gameState === 'PLAYING') {
    ctx.fillStyle = dashCooldown <= 0 ? '#2ecc71' : '#95a5a6';
    ctx.font = 'bold 13px Segoe UI';
    ctx.textAlign = 'left';
    ctx.fillText(
      dashCooldown <= 0 ? '⚡ TURBO: ¡LISTO!' : `⚡ TURBO: ${Math.ceil(dashCooldown)}s`,
      25, 535
    );
  }

  if (levelBannerTimer > 0 && gameState === 'PLAYING') {
    ctx.fillStyle = 'rgba(15, 32, 39, 0.85)';
    ctx.fillRect(240, 210, 320, 80);
    ctx.strokeStyle = '#00f2fe'; ctx.lineWidth = 3;
    ctx.strokeRect(240, 210, 320, 80);
    ctx.fillStyle = '#00f2fe'; ctx.font = 'bold 24px Segoe UI'; ctx.textAlign = 'center';
    ctx.fillText(`NIVEL ${currentLevel} / ${maxLevels}`, 400, 248);
    ctx.fillStyle = '#ecf0f1'; ctx.font = '14px Segoe UI';
    ctx.fillText(`Dificultad: +${(currentLevel - 1) * 5}% | Meta: ${totalLeaksGoal} fugas`, 400, 274);
  }

  if (gameState === 'UPGRADE') drawUpgradeScreen();
  if (gameState === 'MINIGAME' && activeLeak) drawMinigame();

  ctx.fillStyle = '#f1c40f';
  ctx.font = 'bold 16px Segoe UI';
  ctx.textAlign = 'center';
  ctx.fillText(`NIVEL ${currentLevel} / ${maxLevels}`, 515, 36);
}

function drawHUD() {
  ctx.fillStyle = '#15222b'; ctx.fillRect(0, 0, 800, 60);
  ctx.fillStyle = '#ecf0f1'; ctx.font = 'bold 16px Segoe UI'; ctx.textAlign = 'left';
  ctx.fillText('RESERVA DE AGUA:', 20, 36);
  ctx.fillStyle = '#2c3e50'; ctx.fillRect(185, 18, 260, 24);
  ctx.fillStyle = waterTank > 35 ? '#00c6ff' : '#ff4757';
  ctx.fillRect(185, 18, (waterTank / 100) * 260, 24);
  ctx.strokeStyle = '#4facfe'; ctx.strokeRect(185, 18, 260, 24);
  ctx.fillStyle = '#ffffff'; ctx.textAlign = 'center';
  ctx.fillText(`${Math.ceil(waterTank)}%`, 315, 36);
  ctx.textAlign = 'right'; ctx.fillStyle = '#00f2fe';
  ctx.fillText(`Fugas reparadas: ${leaksFixed} / ${totalLeaksGoal}`, 775, 36);
}

function drawMinigame() {
  ctx.fillStyle = 'rgba(10, 20, 28, 0.88)'; ctx.fillRect(170, 130, 460, 310);
  ctx.strokeStyle = '#00f2fe'; ctx.lineWidth = 3; ctx.strokeRect(170, 130, 460, 310);
  ctx.fillStyle = '#00f2fe'; ctx.font = 'bold 20px Segoe UI'; ctx.textAlign = 'center';
  ctx.fillText(`Reparando: ${activeLeak.name}`, 400, 170);
  ctx.fillStyle = '#bdc3c7'; ctx.font = '14px Segoe UI';
  ctx.fillText('[ESC] / ✖ para cancelar', 400, 420);

  if (activeLeak.type === 'ROTATE') {
    ctx.fillStyle = '#ffffff'; ctx.font = '16px Segoe UI';
    ctx.fillText('Mantén presionado y gira alrededor de la llave', 400, 205);
    ctx.save(); ctx.translate(400, 295); ctx.rotate((mgData.progress / 100) * Math.PI * 4);
    ctx.fillStyle = '#e74c3c'; ctx.fillRect(-55, -10, 110, 20); ctx.fillRect(-10, -55, 20, 110);
    ctx.restore();
    drawProgressBar(250, 375, 300, 18, mgData.progress / 100);
  } else if (activeLeak.type === 'MASH') {
    ctx.fillStyle = '#ffffff'; ctx.font = '16px Segoe UI';
    ctx.fillText('¡Toca la pantalla o [ESPACIO] rápido para apretar la tuerca!', 400, 215);
    drawProgressBar(250, 285, 300, 28, mgData.progress / 100);
  } else if (activeLeak.type === 'TIMING') {
    ctx.fillStyle = '#ffffff'; ctx.font = '16px Segoe UI';
    ctx.fillText(`Toca o [ESPACIO] en la zona verde (${mgData.hits}/3)`, 400, 215);
    const bx = 230, by = 285, bw = 340, bh = 28;
    ctx.fillStyle = '#2c3e50'; ctx.fillRect(bx, by, bw, bh);
    ctx.fillStyle = '#2ecc71'; ctx.fillRect(bx + mgData.targetStart * bw, by, mgData.targetWidth * bw, bh);
    ctx.fillStyle = '#f1c40f'; ctx.fillRect(bx + mgData.cursor * bw - 4, by - 5, 8, bh + 10);
  } else if (activeLeak.type === 'CLICK_HOLES') {
    ctx.fillStyle = '#ffffff'; ctx.font = '16px Segoe UI';
    ctx.fillText('¡Toca todas las grietas de la manguera para parcharlas!', 400, 205);
    ctx.fillStyle = '#27ae60'; ctx.fillRect(240, 275, 320, 40);
    for (const h of mgData.holes) {
      ctx.fillStyle = h.fixed ? '#95a5a6' : '#00c6ff';
      ctx.beginPath(); ctx.arc(h.x, h.y, 18, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#ffffff'; ctx.stroke();
    }
  }
}

function drawProgressBar(x, y, w, h, ratio) {
  ctx.fillStyle = '#2c3e50'; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = '#00f2fe'; ctx.fillRect(x, y, Math.min(1, Math.max(0, ratio)) * w, h);
  ctx.strokeStyle = '#ffffff'; ctx.strokeRect(x, y, w, h);
}

function drawUpgradeScreen() {
  ctx.fillStyle = 'rgba(10, 20, 28, 0.92)';
  ctx.fillRect(0, 60, 800, 490);

  ctx.fillStyle = '#f1c40f';
  ctx.font = 'bold 26px Segoe UI';
  ctx.textAlign = 'center';
  ctx.fillText(`¡NIVEL ${currentLevel} COMPLETADO! ELIGE UNA MEJORA`, 400, 120);

  ctx.fillStyle = '#bdc3c7';
  ctx.font = '15px Segoe UI';
  ctx.fillText('Toca una carta o presiona [1], [2] o [3]', 400, 148);

  upgradeChoices.forEach((upg, i) => {
    const cx = 80 + i * 225;
    const cy = 175;
    const cw = 190;
    const ch = 230;

    ctx.fillStyle = '#1e3240';
    ctx.fillRect(cx, cy, cw, ch);
    ctx.strokeStyle = '#00f2fe';
    ctx.lineWidth = 3;
    ctx.strokeRect(cx, cy, cw, ch);

    ctx.fillStyle = '#00f2fe';
    ctx.font = 'bold 16px Segoe UI';
    ctx.fillText(`[${i + 1}]`, cx + cw / 2, cy + 30);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 17px Segoe UI';
    ctx.fillText(upg.name, cx + cw / 2, cy + 68);

    ctx.fillStyle = '#ecf0f1';
    ctx.font = '14px Segoe UI';
    const words = upg.desc.split(' ');
    let line = '';
    let ly = cy + 115;
    for (const w of words) {
      if ((line + w).length > 22) {
        ctx.fillText(line.trim(), cx + cw / 2, ly);
        line = w + ' ';
        ly += 22;
      } else {
        line += w + ' ';
      }
    }
    ctx.fillText(line.trim(), cx + cw / 2, ly);
  });
}

// --- BUCLE PRINCIPAL ---
function gameLoop(timestamp) {
  const dt = Math.min(0.05, (timestamp - lastTime) / 1000);
  lastTime = timestamp;
  update(dt);
  draw();
  if (gameState === 'PLAYING' || gameState === 'MINIGAME' || gameState === 'UPGRADE') {
    requestAnimationFrame(gameLoop);
  }
}
// Evita el menú de "copiar" y la selección de texto al mantener presionado
document.addEventListener('selectstart', (e) => e.preventDefault());
document.addEventListener('contextmenu', (e) => e.preventDefault());
// Mide la altura real visible (sin la barra del navegador)
function fitGame() {
  document.documentElement.style.setProperty('--vh', window.innerHeight + 'px');
}
window.addEventListener('resize', fitGame);
window.addEventListener('orientationchange', fitGame);
fitGame();
