// ============================================================================
// Impulse Circuit — Impulse Surge
// A spendable gauge filled by landed hits, takedowns, and hookshot latches.
// At full charge the player can ignite a short overdrive: faster movement,
// heavier hits, a brief invulnerability window, and a visible energy wake.
// Inactive by default, so existing sequences that never press the button
// keep their original movement and damage.
// ============================================================================

import type { InputFrame, SimState } from '../contracts/index';

export const IMPULSE_MAX = 100;
export const IMPULSE_DURATION_TICKS = 210;
export const IMPULSE_COOLDOWN_TICKS = 36;
export const IMPULSE_SPEED_MULT = 1.16;
export const IMPULSE_DAMAGE_MULT = 1.3;
export const IMPULSE_HIT_GAIN = 12;
export const IMPULSE_KILL_GAIN = 16;
export const IMPULSE_LATCH_GAIN = 14;

export function addImpulse(state: SimState, amount: number): void {
  const player = state.player;
  if (player.impulseTimer > 0 || amount <= 0) return;
  const before = player.impulseGauge;
  player.impulseGauge = Math.min(IMPULSE_MAX, before + amount);
  if (before < IMPULSE_MAX && player.impulseGauge >= IMPULSE_MAX) {
    state.events.push({ type: 'sfx', key: 'pickup_burst', gain: 0.5 });
    state.events.push({
      type: 'toast',
      text: 'IMPULSE READY',
      tone: 'unlock',
    });
  }
}

export function tickImpulse(state: SimState, input: InputFrame): void {
  const player = state.player;
  if (player.action === 'dead' || player.action === 'victory') return;

  if (player.impulseTimer > 0) {
    player.impulseTimer -= 1;
    if (player.impulseTimer === 0) {
      player.impulseCooldown = IMPULSE_COOLDOWN_TICKS;
    }
    return;
  }

  if (player.impulseCooldown > 0) {
    player.impulseCooldown -= 1;
  }

  if (!input.impulsePressed) return;
  if (player.impulseGauge < IMPULSE_MAX || player.impulseCooldown > 0) return;

  player.impulseGauge = 0;
  player.impulseTimer = IMPULSE_DURATION_TICKS;
  player.invulnTimer = Math.max(player.invulnTimer, 16);
  player.vx += player.facing * 2.2;
  if (player.grounded) {
    player.vy = Math.min(player.vy, -1.1);
  }

  const cx = player.x + player.w * 0.5;
  const cy = player.y + player.h * 0.5;
  state.hitstopTicks = Math.max(state.hitstopTicks, 3);
  state.camera.shakeTimer = Math.max(state.camera.shakeTimer, 8);
  state.camera.shakeIntensity = Math.max(state.camera.shakeIntensity, 2.4);
  state.events.push({ type: 'sfx', key: 'burst', gain: 0.9, pitchJitter: 0.04 });
  state.events.push({ type: 'rumble', weak: 0.35, strong: 0.72, durationMs: 160 });
  state.events.push({
    type: 'particle',
    kind: 'shockring',
    x: cx,
    y: cy,
    color: '#ffb020',
    count: 1,
  });
  state.events.push({
    type: 'particle',
    kind: 'burst',
    x: cx,
    y: cy,
    color: '#c4b5fd',
    count: 14,
  });
  state.events.push({ type: 'toast', text: 'IMPULSE SURGE', tone: 'unlock' });
}
