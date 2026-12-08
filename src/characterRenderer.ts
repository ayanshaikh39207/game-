import type { AngelAnimState, DevilLaughVariant, DevilReaction } from './types.ts';

export function drawAngel(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  state: AngelAnimState,
  time: number,
  facing: 1 | -1,
  vy: number
): void {
  ctx.save();
  const cx = x + w / 2;
  const cy = y + h / 2;

  ctx.translate(cx, cy);
  if (state === 'death') {
    ctx.rotate(Math.sin(time * 22) * 0.45);
    ctx.globalAlpha = Math.max(0.25, 1 - (time % 1.2) * 0.65);
  }
  ctx.scale(facing, 1);

  // Squash & stretch per animation state
  let sx = 1;
  let sy = 1;
  let bobY = 0;
  if (state === 'idle') {
    bobY = Math.sin(time * 4) * 1.8;
    sy = 1 + Math.sin(time * 4) * 0.03;
    sx = 1 - Math.sin(time * 4) * 0.02;
  } else if (state === 'run') {
    bobY = -Math.abs(Math.sin(time * 15)) * 3;
    ctx.rotate(0.08);
  } else if (state === 'jump') {
    sx = 0.88;
    sy = 1.14;
  } else if (state === 'fall') {
    sx = 0.94;
    sy = 1.06;
  } else if (state === 'land') {
    sx = 1.18;
    sy = 0.84;
    bobY = 3;
  } else if (state === 'victory') {
    bobY = -Math.abs(Math.sin(time * 7)) * 8;
    ctx.rotate(Math.sin(time * 5) * 0.14);
  }
  ctx.scale(sx, sy);
  ctx.translate(0, bobY);

  // Soft angelic aura
  const aura = ctx.createRadialGradient(0, -2, 4, 0, -2, 30);
  aura.addColorStop(0, 'rgba(255, 245, 195, 0.36)');
  aura.addColorStop(1, 'rgba(255, 230, 140, 0)');
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(0, -2, 30, 0, Math.PI * 2);
  ctx.fill();

  // Articulated feathered wings
  const wingFlap =
    state === 'jump'
      ? Math.sin(time * 24) * 0.55 - 0.35
      : state === 'fall'
      ? -0.45 + Math.sin(time * 12) * 0.18
      : state === 'victory'
      ? Math.sin(time * 14) * 0.5 - 0.2
      : state === 'run'
      ? Math.sin(time * 15) * 0.25
      : Math.sin(time * 4) * 0.12;

  for (const side of [-1, 1] as const) {
    ctx.save();
    ctx.translate(side * 4 - 3, -3);
    ctx.rotate(side * (0.28 + wingFlap));
    ctx.fillStyle = '#f8fbff';
    ctx.strokeStyle = '#ffd97d';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(side * 16, -15, side * 21, -4);
    ctx.quadraticCurveTo(side * 17, 5, side * 9, 8);
    ctx.quadraticCurveTo(side * 4, 6, 0, 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Inner feather detail
    ctx.strokeStyle = 'rgba(200, 215, 245, 0.8)';
    ctx.beginPath();
    ctx.moveTo(side * 4, 0);
    ctx.lineTo(side * 14, -4);
    ctx.moveTo(side * 4, 3);
    ctx.lineTo(side * 11, 4);
    ctx.stroke();
    ctx.restore();
  }

  // Legs (animated stride in run)
  const stride = state === 'run' ? Math.sin(time * 16) * 6 : state === 'victory' ? Math.sin(time * 10) * 4 : 0;
  ctx.strokeStyle = '#ffd5a8';
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-4, 12);
  ctx.lineTo(-4 - stride, 20);
  ctx.moveTo(4, 12);
  ctx.lineTo(4 + stride, 20);
  ctx.stroke();

  // Heavenly Robe
  const robeGrad = ctx.createLinearGradient(0, -6, 0, 16);
  robeGrad.addColorStop(0, '#ffffff');
  robeGrad.addColorStop(1, '#dce8ff');
  ctx.fillStyle = robeGrad;
  ctx.strokeStyle = '#b9c9e8';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(-7, -5);
  ctx.lineTo(7, -5);
  ctx.lineTo(10, 15);
  ctx.quadraticCurveTo(0, 18, -10, 15);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Golden sash
  ctx.fillStyle = '#ffca28';
  ctx.fillRect(-7, 2, 14, 3.2);

  // Head
  ctx.fillStyle = '#ffe1c4';
  ctx.beginPath();
  ctx.arc(0, -11, 8.8, 0, Math.PI * 2);
  ctx.fill();

  // Golden hair curl
  ctx.fillStyle = '#ffcf56';
  ctx.beginPath();
  ctx.arc(-1, -13.5, 8.6, Math.PI * 0.9, Math.PI * 2.08);
  ctx.fill();

  // Face expression
  ctx.fillStyle = '#2d1c2e';
  if (state === 'death') {
    // X eyes
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#2d1c2e';
    ctx.beginPath();
    ctx.moveTo(0, -12.5);
    ctx.lineTo(3.5, -9);
    ctx.moveTo(3.5, -12.5);
    ctx.lineTo(0, -9);
    ctx.stroke();
  } else {
    // Determined bright eye
    ctx.beginPath();
    ctx.arc(3.2, -10.6, 1.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(3.7, -11.1, 0.55, 0, Math.PI * 2);
    ctx.fill();

    // Smile or focused mouth
    ctx.strokeStyle = '#8b4a4a';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    if (state === 'victory') {
      ctx.arc(2.8, -8.2, 2.2, 0.1, Math.PI - 0.1);
    } else if (vy > 220) {
      ctx.arc(3.2, -7.6, 1.4, 0, Math.PI * 2);
    } else {
      ctx.moveTo(1.5, -8.2);
      ctx.lineTo(4.2, -8.2);
    }
    ctx.stroke();
  }

  // Floating Golden Halo
  const haloOffset = state === 'death' ? -27 - Math.abs(Math.sin(time * 10)) * 5 : -23.5 + Math.sin(time * 5) * 1.2;
  ctx.save();
  if (state === 'death') {
    ctx.rotate(0.42);
  }
  ctx.strokeStyle = '#ffe57f';
  ctx.shadowColor = '#ffd54f';
  ctx.shadowBlur = 8;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.ellipse(0, haloOffset, 9.5, 3.1, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  ctx.restore();
}

function drawDevilBaseHead(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  scale: number,
  opts: {
    browTilt: number;
    mouthMode: 'smirk' | 'open_laugh' | 'tongue' | 'ooh' | 'wry';
    lookX: number;
    lookY: number;
    squint?: boolean;
    blink?: boolean;
    time: number;
  }
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);

  // Pointed ears
  ctx.fillStyle = '#cf222e';
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(s * 24, -4);
    ctx.lineTo(s * 36, -14);
    ctx.lineTo(s * 26, 8);
    ctx.closePath();
    ctx.fill();
  }

  // Curved Devil horns
  for (const s of [-1, 1]) {
    const grad = ctx.createLinearGradient(0, -45, 0, -14);
    grad.addColorStop(0, '#ffe082');
    grad.addColorStop(0.55, '#d84315');
    grad.addColorStop(1, '#6a0f18');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(s * 11, -22);
    ctx.quadraticCurveTo(s * 26, -42, s * 18, -50);
    ctx.quadraticCurveTo(s * 31, -36, s * 23, -16);
    ctx.closePath();
    ctx.fill();
  }

  // Face silhouette
  const faceGrad = ctx.createRadialGradient(-6, -8, 4, 0, 0, 32);
  faceGrad.addColorStop(0, '#ff4d4d');
  faceGrad.addColorStop(0.7, '#c9182b');
  faceGrad.addColorStop(1, '#7a0a18');
  ctx.fillStyle = faceGrad;
  ctx.strokeStyle = '#3d040b';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, 27, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Goatee tuft
  ctx.fillStyle = '#29050b';
  ctx.beginPath();
  ctx.moveTo(-6, 23);
  ctx.lineTo(0, 35);
  ctx.lineTo(6, 23);
  ctx.closePath();
  ctx.fill();

  // Eyes
  for (const s of [-1, 1]) {
    const ex = s * 10;
    const ey = -4;
    if (opts.blink) {
      ctx.strokeStyle = '#29050b';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(ex - 6, ey);
      ctx.lineTo(ex + 6, ey);
      ctx.stroke();
    } else if (opts.squint) {
      ctx.strokeStyle = '#ffe57f';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(ex - 6, ey + 2);
      ctx.quadraticCurveTo(ex, ey - 5, ex + 6, ey + 2);
      ctx.stroke();
    } else {
      ctx.fillStyle = '#fff3b0';
      ctx.beginPath();
      ctx.ellipse(ex, ey, 6.2, 5.2, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#1b0308';
      ctx.beginPath();
      ctx.arc(ex + opts.lookX * 2.4, ey + opts.lookY * 2.0, 2.7, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(ex + opts.lookX * 2.4 + 1, ey + opts.lookY * 2.0 - 1, 0.9, 0, Math.PI * 2);
      ctx.fill();
    }

    // Expressive eyebrows
    ctx.save();
    ctx.translate(ex, ey - 8);
    ctx.rotate(s * opts.browTilt);
    ctx.strokeStyle = '#2b0208';
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-6.5, 0);
    ctx.lineTo(6.5, 0);
    ctx.stroke();
    ctx.restore();
  }

  // Mouth
  ctx.save();
  ctx.translate(0, 11);
  if (opts.mouthMode === 'open_laugh') {
    const jaw = Math.abs(Math.sin(opts.time * 18)) * 3.5;
    ctx.fillStyle = '#240207';
    ctx.beginPath();
    ctx.ellipse(0, 1 + jaw * 0.3, 13, 7.5 + jaw, 0, 0, Math.PI);
    ctx.closePath();
    ctx.fill();
    // Fangs
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(-9, 1);
    ctx.lineTo(-6, 6);
    ctx.lineTo(-3, 1);
    ctx.moveTo(3, 1);
    ctx.lineTo(6, 6);
    ctx.lineTo(9, 1);
    ctx.fill();
    // Tongue
    ctx.fillStyle = '#ff6f91';
    ctx.beginPath();
    ctx.ellipse(0, 7 + jaw * 0.4, 6, 3.2, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (opts.mouthMode === 'tongue') {
    ctx.strokeStyle = '#240207';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(0, -1, 11, 0.15, Math.PI - 0.15);
    ctx.stroke();
    const wag = Math.sin(opts.time * 14) * 2.5;
    ctx.fillStyle = '#ff6b95';
    ctx.strokeStyle = '#8e1b3b';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.ellipse(wag, 7, 5.5, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (opts.mouthMode === 'ooh') {
    ctx.fillStyle = '#240207';
    ctx.beginPath();
    ctx.ellipse(0, 3, 5.5, 6.5, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (opts.mouthMode === 'wry') {
    ctx.strokeStyle = '#240207';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(-10, 3);
    ctx.quadraticCurveTo(0, -2, 10, 2);
    ctx.stroke();
  } else {
    // Mischievous smirk with tiny fang
    ctx.strokeStyle = '#240207';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(0, -2, 11, 0.2, Math.PI - 0.1);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(6, 5);
    ctx.lineTo(8, 10);
    ctx.lineTo(10, 4);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  ctx.restore();
}

export function drawDevilCorner(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  reaction: DevilReaction,
  time: number,
  lookX: number,
  lookY: number,
  clear = true
): void {
  if (clear) {
    ctx.clearRect(0, 0, w, h);
  }
  const bounce =
    reaction === 'laugh'
      ? Math.sin(time * 18) * 4
      : reaction === 'glee' || reaction === 'hip_tap'
      ? Math.sin(time * 10) * 2.5
      : Math.sin(time * 3) * 1.5;

  const blink = reaction === 'idle' && Math.sin(time * 1.9) > 0.96;
  const mouthMode =
    reaction === 'laugh' || reaction === 'glee'
      ? 'open_laugh'
      : reaction === 'tongue_taunt'
      ? 'tongue'
      : reaction === 'suspicious'
      ? 'wry'
      : reaction === 'mock_cry'
      ? 'ooh'
      : 'smirk';

  const browTilt =
    reaction === 'suspicious'
      ? -0.45
      : reaction === 'laugh' || reaction === 'glee'
      ? 0.42
      : reaction === 'mock_cry'
      ? -0.32
      : 0.25;

  drawDevilBaseHead(ctx, w / 2, h / 2 + 8 + bounce, Math.min(w, h) / 96, {
    browTilt,
    mouthMode,
    lookX,
    lookY,
    squint: reaction === 'laugh' && Math.sin(time * 8) > 0,
    blink,
    time,
  });
}

/**
 * Exactly 4 distinct Devil laughing animations for the Death screen.
 */
export function drawDevilDeathPopup(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  variant: DevilLaughVariant,
  time: number
): void {
  ctx.clearRect(0, 0, w, h);
  const cx = w / 2;
  const cy = h / 2 + 8;

  // Radial hellfire glow behind Devil
  const glow = ctx.createRadialGradient(cx, cy, 10, cx, cy, 90);
  glow.addColorStop(0, 'rgba(255, 80, 40, 0.45)');
  glow.addColorStop(1, 'rgba(255, 40, 20, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);

  if (variant === 0) {
    // 1. Belly Laugh & Knee Slap
    const bounce = Math.abs(Math.sin(time * 14)) * -10;
    const tilt = Math.sin(time * 7) * 0.14 - 0.12;
    ctx.save();
    ctx.translate(cx, cy + bounce);
    ctx.rotate(tilt);
    // Torso
    ctx.fillStyle = '#a31121';
    ctx.beginPath();
    ctx.ellipse(0, 32, 28, 22, 0, 0, Math.PI * 2);
    ctx.fill();
    // Slapping hand
    const slap = Math.sin(time * 16) * 14;
    ctx.strokeStyle = '#d62839';
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-22, 24);
    ctx.lineTo(-34, 40 + slap * 0.4);
    ctx.moveTo(22, 24);
    ctx.lineTo(12, 36 + slap * 0.25);
    ctx.stroke();
    ctx.restore();

    drawDevilBaseHead(ctx, cx, cy - 12 + bounce, 1.15, {
      browTilt: 0.4,
      mouthMode: 'open_laugh',
      lookX: 0,
      lookY: 0,
      squint: true,
      time,
    });
    // Laugh tears
    ctx.fillStyle = '#80e5ff';
    for (const s of [-1, 1]) {
      const drop = (time * 45) % 18;
      ctx.beginPath();
      ctx.arc(cx + s * 22, cy - 12 + bounce + drop, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (variant === 1) {
    // 2. Point & Mocking Cackle
    const shakeX = Math.sin(time * 26) * 3;
    const jab = Math.sin(time * 14) * 6;
    drawDevilBaseHead(ctx, cx - 10 + shakeX, cy - 14, 1.18, {
      browTilt: 0.48,
      mouthMode: 'open_laugh',
      lookX: 0.5,
      lookY: 0.2,
      time,
    });
    // Pointing arm & finger toward viewer
    ctx.save();
    ctx.translate(cx + 36 + jab, cy + 20);
    ctx.fillStyle = '#e62e3d';
    ctx.strokeStyle = '#3d040b';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, 0, 18, 12, -0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Pointing finger
    ctx.beginPath();
    ctx.roundRect(-24, -6, 22, 9, 4);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  } else if (variant === 2) {
    // 3. Hip-Tap & Tongue-Out Taunt
    const hipSwing = Math.sin(time * 10) * 8;
    const tap = Math.abs(Math.sin(time * 12)) * 6;
    ctx.save();
    ctx.translate(cx + hipSwing * 0.4, cy + 28);
    ctx.fillStyle = '#9e1020';
    ctx.beginPath();
    ctx.ellipse(hipSwing * 0.6, 4, 24, 20, 0, 0, Math.PI * 2);
    ctx.fill();
    // Arm bent onto hip tapping rhythmically
    ctx.strokeStyle = '#e02438';
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(16, -8);
    ctx.lineTo(34, 4);
    ctx.lineTo(22 - tap * 0.5, 16);
    ctx.stroke();
    ctx.restore();

    drawDevilBaseHead(ctx, cx, cy - 16, 1.12, {
      browTilt: -0.35,
      mouthMode: 'tongue',
      lookX: Math.sin(time * 5) * 0.7,
      lookY: 0.1,
      time,
    });
  } else {
    // 4. Rolling Spin Laugh + Crooked Fake Halo Mockery
    const roll = Math.sin(time * 6) * 0.28;
    const floatY = Math.sin(time * 9) * 9;
    ctx.save();
    ctx.translate(cx, cy - 4 + floatY);
    ctx.rotate(roll);
    drawDevilBaseHead(ctx, 0, 0, 1.1, {
      browTilt: 0.45,
      mouthMode: 'open_laugh',
      lookX: 0,
      lookY: -0.4,
      squint: true,
      time,
    });
    // Crooked mocking cardboard halo!
    ctx.save();
    ctx.translate(10, -48);
    ctx.rotate(0.28 + Math.sin(time * 12) * 0.1);
    ctx.strokeStyle = '#ffe066';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(0, 0, 18, 6, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    ctx.restore();

    // Floating HA HA sparks
    ctx.fillStyle = '#ffca28';
    ctx.font = 'bold 14px Trebuchet MS, sans-serif';
    for (let i = 0; i < 3; i++) {
      const ang = time * 2.5 + i * 2.1;
      ctx.fillText('HA!', cx + Math.cos(ang) * 70 - 12, cy + Math.sin(ang) * 45);
    }
  }
}

/**
 * Devil's trolling / hip-tap / bullying reaction when Angel wins a level!
 */
export function drawDevilWinTaunt(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  variant: number,
  time: number
): void {
  ctx.clearRect(0, 0, w, h);
  const cx = w / 2;
  const cy = h / 2 + 12;
  const mode = variant % 3;

  // Body + hip-tap animation
  const hipSway = Math.sin(time * 8) * 6;
  const tap = Math.abs(Math.sin(time * 10)) * 5;
  ctx.save();
  ctx.translate(cx, cy + 20);
  ctx.fillStyle = '#991222';
  ctx.beginPath();
  ctx.ellipse(hipSway * 0.4, 8, 19, 17, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#df293a';
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-14, 0);
  ctx.lineTo(-28, 8);
  ctx.lineTo(-16 + tap * 0.5, 16);
  ctx.stroke();
  ctx.restore();

  drawDevilBaseHead(ctx, cx, cy - 14, 0.9, {
    browTilt: mode === 0 ? -0.35 : 0.3,
    mouthMode: mode === 0 ? 'tongue' : mode === 1 ? 'open_laugh' : 'wry',
    lookX: -0.6,
    lookY: 0,
    squint: mode === 1,
    time,
  });
}

/**
 * Angel Victory Dance for the Level Completed popup!
 */
export function drawAngelVictoryDance(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  time: number
): void {
  ctx.clearRect(0, 0, w, h);
  const cx = w / 2;
  const cy = h / 2 + 10;

  // Radiant golden spotlight
  const rad = ctx.createRadialGradient(cx, cy, 8, cx, cy, 88);
  rad.addColorStop(0, 'rgba(255, 232, 128, 0.5)');
  rad.addColorStop(1, 'rgba(255, 220, 100, 0)');
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, w, h);

  // Orbiting celebration sparkles
  for (let i = 0; i < 8; i++) {
    const a = time * 2.4 + (i * Math.PI * 2) / 8;
    const rx = cx + Math.cos(a) * 62;
    const ry = cy - 6 + Math.sin(a * 1.5) * 34;
    ctx.fillStyle = i % 2 === 0 ? '#ffe57f' : '#ffffff';
    ctx.beginPath();
    ctx.arc(rx, ry, 2.5 + Math.sin(time * 8 + i) * 1.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // Scaled Angel doing a cheerful victory dance
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(2.15, 2.15);
  const danceFacing: 1 | -1 = Math.sin(time * 3.5) >= 0 ? 1 : -1;
  drawAngel(ctx, -14, -21, 28, 42, 'victory', time, danceFacing, 0);
  ctx.restore();
}
