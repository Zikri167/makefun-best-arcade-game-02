// player.js — the player's ship: movement, dash, lives and respawn.
//
// The ship flies with acceleration + damping. Dash is a short
// invulnerable burst leaving afterimage ghosts; its cooldown feeds
// the HUD. A hit costs the shield first, then a life and the
// weapon, and respawns the ship blinking at arena centre.

import { ARENA_W, ARENA_H, clamp, angleTo, clampToArena } from './vec.js';
import { drawPlayerShip } from './render.js';
import { dashCooldownFor, dashSpeedMul, shipSpeedMul } from './upgrades.js';
import { inVortexBand, VORTEX_DASH_MUL } from './vortex.js';

export const PLAYER_RADIUS = 13;
export const DASH_COOLDOWN = 1.15;
export const DASH_TIME = 0.17;
export const RESPAWN_INVULN = 2.0;

export function createPlayer() {
  return {
    x: ARENA_W / 2,
    y: ARENA_H / 2 + 120,
    vx: 0,
    vy: 0,
    angle: -Math.PI / 2,
    radius: PLAYER_RADIUS,
    alive: true,
    lives: 3,
    shield: false,
    invuln: 0,          // seconds of post-respawn invulnerability left
    dashTime: 0,        // remaining dash burst
    dashCooldown: 0,    // remaining cooldown before next dash
    dashDirX: 0,
    dashDirY: -1,
    fireTimer: 0,
    trailTimer: 0,
    respawnTimer: 0,
  };
}

// Reset the ship to centre after a death (or at run start).
export function respawnPlayer(p, withInvuln = true) {
  p.x = ARENA_W / 2;
  p.y = ARENA_H / 2 + 120;
  p.vx = 0;
  p.vy = 0;
  p.angle = -Math.PI / 2;
  p.alive = true;
  p.invuln = withInvuln ? RESPAWN_INVULN : 0;
  p.dashTime = 0;
  p.dashCooldown = 0;
  p.respawnTimer = 0;
}

// True while the ship cannot be harmed (respawn blink or mid-dash).
export function playerInvulnerable(p) {
  return p.invuln > 0 || p.dashTime > 0;
}

// Advance the ship one step. `control` carries move axis, aim
// angle and dash request (input or screenshot autopilot).
export function updatePlayer(G, dt, control) {
  const p = G.player;
  if (!p.alive) {
    p.respawnTimer -= dt;
    if (p.respawnTimer <= 0 && p.lives > 0) respawnPlayer(p);
    return;
  }

  p.invuln = Math.max(0, p.invuln - dt);
  const wasCooling = p.dashCooldown > 0;
  // Riding the Vortex Eye's current recharges the dash faster:
  // the arena's centre is exposed on every side, so holding the
  // band pays rent in escape options. The HUD chip and the
  // brightened ring segments announce the state; the cooldown
  // itself simply runs VORTEX_DASH_MUL times as fast here.
  G.vortexRiding = inVortexBand(p.x, p.y);
  const rechargeRate = G.vortexRiding ? VORTEX_DASH_MUL : 1;
  p.dashCooldown = Math.max(0, p.dashCooldown - dt * rechargeRate);
  if (wasCooling && p.dashCooldown <= 0) G.audio.dashReady();

  // Aim: the ship nose always tracks the aim direction.
  p.angle = control.aimAngle;

  // Dash trigger: burst along the move axis if held, else along aim.
  // PHASE THRUSTERS shorten the recharge and lengthen the burst.
  if (control.dash && p.dashCooldown <= 0 && p.dashTime <= 0) {
    p.dashTime = DASH_TIME * dashSpeedMul(G);
    p.dashCooldown = dashCooldownFor(G);
    if (control.moveX !== 0 || control.moveY !== 0) {
      p.dashDirX = control.moveX;
      p.dashDirY = control.moveY;
    } else {
      p.dashDirX = Math.cos(p.angle);
      p.dashDirY = Math.sin(p.angle);
    }
    G.audio.dash();
    G.particles.shockwave(p.x, p.y, '#37e6ff', 40, 0.22, 2);
  }

  const ACCEL = 2400 * shipSpeedMul(G);
  const MAX_SPEED = 340 * shipSpeedMul(G);
  if (p.dashTime > 0) {
    p.dashTime -= dt;
    const dashSpeed = 1050 * dashSpeedMul(G);
    p.vx = p.dashDirX * dashSpeed;
    p.vy = p.dashDirY * dashSpeed;
    // Dense afterimages make the dash read clearly in still frames.
    G.particles.trailGhost(p.x, p.y, p.angle, 15, '#37e6ff');
    G.particles.exhaust(p.x, p.y, p.angle, '#7df3ff');
  } else {
    p.vx += control.moveX * ACCEL * dt;
    p.vy += control.moveY * ACCEL * dt;
    const damp = Math.exp(-4.6 * dt);
    p.vx *= damp;
    p.vy *= damp;
    const speed = Math.hypot(p.vx, p.vy);
    if (speed > MAX_SPEED) {
      p.vx = (p.vx / speed) * MAX_SPEED;
      p.vy = (p.vy / speed) * MAX_SPEED;
    }
  }

  // Gravity mines drag the ship (applied by the mine system into G).
  p.vx += G.gravityX * dt;
  p.vy += G.gravityY * dt;

  p.x += p.vx * dt;
  p.y += p.vy * dt;
  clampToArena(p, 18);

  // Thruster particles + light trail while moving.
  const speed = Math.hypot(p.vx, p.vy);
  if (speed > 40) {
    const backX = p.x - Math.cos(p.angle) * 12;
    const backY = p.y - Math.sin(p.angle) * 12;
    G.particles.exhaust(backX, backY, Math.atan2(p.vy, p.vx), '#ffb347');
    p.trailTimer -= dt;
    if (p.trailTimer <= 0) {
      p.trailTimer = 0.03;
      G.particles.trailGhost(p.x, p.y, p.angle, 13, '#1d7ea8');
    }
  }
}

// Apply a hit to the player. Returns 'shield', 'death' or 'gameover'.
export function hitPlayer(G) {
  const p = G.player;
  if (!p.alive || playerInvulnerable(p)) return null;
  if (p.shield) {
    p.shield = false;
    p.invuln = 1.2;
    G.audio.shieldBreak();
    G.particles.explode(p.x, p.y, '#57ffb0', 0.7);
    G.particles.shockwave(p.x, p.y, '#57ffb0', 90, 0.35, 3);
    G.grid.applyImpulse(p.x, p.y, 130, 170);
    G.shake = Math.max(G.shake, 7);
    G.hitFlash = 0.35;
    return 'shield';
  }
  p.lives -= 1;
  p.alive = false;
  p.respawnTimer = 1.1;
  G.audio.playerHit();
  G.audio.explosion(1.6);
  G.particles.explode(p.x, p.y, '#37e6ff', 1.7);
  G.particles.explode(p.x, p.y, '#ff4fd8', 1.1);
  G.grid.applyImpulse(p.x, p.y, 260, 260);
  G.shake = Math.max(G.shake, 16);
  G.hitStop = Math.max(G.hitStop, 0.05);
  G.hitFlash = 1;
  // Death breaks the geom chain and drops the weapon back to twin cannon.
  G.chain = 0;
  G.chainTimer = 0;
  G.weapon = 'twin';
  if (p.lives <= 0) return 'gameover';
  return 'death';
}

export function drawPlayer(G, ctx) {
  const p = G.player;
  if (!p.alive) return;
  // Respawn blink: flicker while invulnerable (but never fully invisible
  // for long — screenshots should still show the ship).
  if (p.invuln > 0 && p.dashTime <= 0) {
    const blink = Math.floor(G.time * 14) % 2 === 0;
    ctx.save();
    ctx.globalAlpha = blink ? 0.35 : 0.95;
    drawPlayerShip(ctx, p, G.time, G.grazeHeat || 0);
    ctx.restore();
  } else {
    drawPlayerShip(ctx, p, G.time, G.grazeHeat || 0);
  }
}

// Angle from the ship to a world point (aim helper for input/autopilot).
export function aimAngleFromPlayer(G, x, y) {
  return angleTo(G.player.x, G.player.y, x, y);
}

export function dashReadyFraction(G) {
  const p = G.player || G;
  const total = G.player ? dashCooldownFor(G) : DASH_COOLDOWN;
  return clamp(1 - p.dashCooldown / total, 0, 1);
}
