import type { StageTheme } from './types.ts';

interface AmbientParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  phase: number;
}

export class BackgroundRenderer {
  private particles: AmbientParticle[] = [];
  private activeThemeId = -1;

  private ensureParticles(theme: StageTheme): void {
    if (this.activeThemeId === theme.id && this.particles.length > 0) return;
    this.activeThemeId = theme.id;
    this.particles = [];
    for (let i = 0; i < 48; i++) {
      const rising =
        theme.atmosphere === 'embers' ||
        theme.atmosphere === 'lava_sparks' ||
        theme.atmosphere === 'poison_bubbles' ||
        theme.atmosphere === 'hell_runes' ||
        theme.atmosphere === 'apocalypse';
      const falling =
        theme.atmosphere === 'snow' ||
        theme.atmosphere === 'rain' ||
        theme.atmosphere === 'blood_rain' ||
        theme.atmosphere === 'feathers' ||
        theme.atmosphere === 'magma_ash';

      this.particles.push({
        x: (i * 73) % 1200,
        y: (i * 47) % 520,
        vx: falling && theme.atmosphere.includes('rain') ? -45 : ((i % 7) - 3) * 8,
        vy: rising ? -(22 + (i % 5) * 10) : falling ? 35 + (i % 5) * 14 : ((i % 3) - 1) * 7,
        size: theme.atmosphere.includes('rain') ? 2 : 2 + (i % 4) * 1.4,
        phase: i * 0.7,
      });
    }
  }

  update(dt: number, theme: StageTheme, viewW: number, viewH: number): void {
    this.ensureParticles(theme);
    for (const p of this.particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.x < -20) p.x = viewW + 15;
      if (p.x > viewW + 20) p.x = -15;
      if (p.y < -20) p.y = viewH + 15;
      if (p.y > viewH + 20) p.y = -15;
    }
  }

  render(
    ctx: CanvasRenderingContext2D,
    theme: StageTheme,
    camX: number,
    camY: number,
    viewW: number,
    viewH: number,
    time: number
  ): void {
    this.ensureParticles(theme);

    // 1. Sky Gradient
    const sky = ctx.createLinearGradient(0, 0, 0, viewH);
    sky.addColorStop(0, theme.skyTop);
    sky.addColorStop(0.55, theme.skyMid);
    sky.addColorStop(1, theme.skyBottom);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, viewW, viewH);

    // 2. Celestial Body (0.04x parallax)
    if (theme.celestialType !== 'none') {
      const cx = viewW * 0.76 - camX * 0.04;
      const cy = viewH * 0.2 - camY * 0.03;
      ctx.save();
      ctx.shadowColor = theme.celestialColor;
      ctx.shadowBlur = 28;
      if (theme.celestialType === 'broken_halo') {
        ctx.strokeStyle = theme.celestialColor;
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.arc(cx, cy, 40, 0.25, Math.PI * 1.55);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(cx + 8, cy - 6, 40, Math.PI * 1.72, Math.PI * 2.15);
        ctx.stroke();
      } else {
        ctx.fillStyle = theme.celestialColor;
        ctx.beginPath();
        ctx.arc(cx, cy, 38, 0, Math.PI * 2);
        ctx.fill();
        if (theme.celestialType === 'eclipse') {
          ctx.fillStyle = theme.skyTop;
          ctx.beginPath();
          ctx.arc(cx + 6, cy - 3, 31, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    // 3. Multi-Layer Parallax Silhouettes
    this.drawParallaxLayer(ctx, theme, theme.farLayerColor, camX * 0.14, viewW, viewH, 0.62, 170, 'far');
    this.drawParallaxLayer(ctx, theme, theme.midLayerColor, camX * 0.3, viewW, viewH, 0.76, 125, 'mid');
    this.drawParallaxLayer(ctx, theme, theme.nearLayerColor, camX * 0.5, viewW, viewH, 0.89, 88, 'near');

    // 4. Lightning flash for Stage 19 / 20
    if (theme.atmosphere === 'lightning' || theme.atmosphere === 'apocalypse') {
      const flash = Math.sin(time * 2.1) * Math.sin(time * 7.3);
      if (flash > 0.92) {
        ctx.fillStyle = 'rgba(255, 240, 230, 0.16)';
        ctx.fillRect(0, 0, viewW, viewH);
      }
    }

    // 5. Atmospheric Animated Particles
    ctx.save();
    for (const p of this.particles) {
      ctx.fillStyle = theme.particleColor;
      ctx.strokeStyle = theme.particleColor;
      if (theme.atmosphere === 'rain' || theme.atmosphere === 'blood_rain') {
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - 4, p.y + 12);
        ctx.stroke();
      } else if (theme.atmosphere === 'ghosts') {
        const wobble = Math.sin(time * 2 + p.phase) * 4;
        ctx.beginPath();
        ctx.arc(p.x + wobble, p.y, p.size * 2.2, Math.PI, 0);
        ctx.lineTo(p.x + wobble + p.size * 2.2, p.y + p.size * 3);
        ctx.lineTo(p.x + wobble - p.size * 2.2, p.y + p.size * 3);
        ctx.closePath();
        ctx.fill();
      } else if (theme.atmosphere === 'nightmare_eyes') {
        const pulse = 0.6 + 0.4 * Math.sin(time * 3 + p.phase);
        ctx.globalAlpha = pulse;
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, p.size * 2.2, p.size * 1.1, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (theme.atmosphere === 'fog') {
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, p.size * 14, p.size * 3.5, 0, 0, Math.PI * 2);
        ctx.fill();
      } else {
        const alpha = 0.45 + 0.5 * Math.sin(time * 4 + p.phase);
        ctx.globalAlpha = Math.max(0.15, alpha);
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  private drawParallaxLayer(
    ctx: CanvasRenderingContext2D,
    theme: StageTheme,
    color: string,
    offsetX: number,
    viewW: number,
    viewH: number,
    baseYRatio: number,
    stepW: number,
    depth: 'far' | 'mid' | 'near'
  ): void {
    ctx.fillStyle = color;
    const baseY = viewH * baseYRatio;
    const startIdx = Math.floor(offsetX / stepW) - 1;
    const count = Math.ceil(viewW / stepW) + 3;

    ctx.beginPath();
    ctx.moveTo(0, viewH);

    for (let i = 0; i <= count; i++) {
      const worldCell = startIdx + i;
      const sx = worldCell * stepW - offsetX;
      const hVar = Math.abs(Math.sin(worldCell * 1.93 + theme.id * 0.7 + (depth === 'mid' ? 2 : 0)));
      const height = 38 + hVar * (depth === 'far' ? 110 : depth === 'mid' ? 75 : 52);

      switch (theme.silhouetteStyle) {
        case 'tombstones':
        case 'mausoleums': {
          ctx.lineTo(sx, baseY);
          const tw = stepW * 0.36;
          ctx.lineTo(sx + stepW * 0.2, baseY);
          ctx.lineTo(sx + stepW * 0.2, baseY - height * 0.65);
          ctx.arc(sx + stepW * 0.2 + tw / 2, baseY - height * 0.65, tw / 2, Math.PI, 0);
          ctx.lineTo(sx + stepW * 0.2 + tw, baseY);
          break;
        }
        case 'dead_trees':
        case 'horns':
        case 'twisted_arches': {
          ctx.lineTo(sx, baseY - height * 0.3);
          ctx.lineTo(sx + stepW * 0.35, baseY - height);
          ctx.lineTo(sx + stepW * 0.52, baseY - height * 0.45);
          ctx.lineTo(sx + stepW * 0.72, baseY - height * 0.85);
          ctx.lineTo(sx + stepW, baseY - height * 0.25);
          break;
        }
        case 'castle_towers':
        case 'fortress':
        case 'broken_pillars':
        case 'obelisk': {
          ctx.lineTo(sx, baseY);
          ctx.lineTo(sx + stepW * 0.15, baseY - height);
          ctx.lineTo(sx + stepW * 0.45, baseY - height);
          ctx.lineTo(sx + stepW * 0.45, baseY - height * 0.45);
          ctx.lineTo(sx + stepW * 0.75, baseY - height * 0.72);
          ctx.lineTo(sx + stepW * 0.85, baseY);
          break;
        }
        default: {
          // Sharp peaks, spires, volcanoes, crystals, pyramids
          ctx.lineTo(sx, baseY);
          ctx.lineTo(sx + stepW * 0.5, baseY - height);
          ctx.lineTo(sx + stepW, baseY);
          break;
        }
      }
    }

    ctx.lineTo(viewW, viewH);
    ctx.closePath();
    ctx.fill();
  }
}
