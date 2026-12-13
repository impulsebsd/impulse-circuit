import { describe, expect, it } from 'vitest';
import {
  ENGINE_CONSTANTS,
  PLAYER_PHYSICS,
  TileType,
  createNeutralInput,
  type EnemyEntity,
  type InputFrame,
  type StageDefinition,
} from '../src/contracts/index';
import { damageEnemy } from '../src/sim/combat';
import { hashSimState } from '../src/sim/hash';
import { IMPULSE_MAX } from '../src/sim/impulse';
import { getMaxHorizontalSpeed } from '../src/sim/physics';
import { createSimState, stepSim } from '../src/sim/step';

const TS = ENGINE_CONSTANTS.TILE_SIZE;

function makeInput(overrides: Partial<InputFrame> = {}): InputFrame {
  return { ...createNeutralInput('keyboard'), ...overrides };
}

function makeFloorStage(): StageDefinition {
  const tilesW = 32;
  const tilesH = 16;
  const tiles = new Array<number>(tilesW * tilesH).fill(TileType.EMPTY);
  for (let tx = 0; tx < tilesW; tx++) {
    tiles[13 * tilesW + tx] = TileType.SOLID;
    tiles[0 * tilesW + tx] = TileType.SOLID;
  }
  for (let ty = 0; ty < tilesH; ty++) {
    tiles[ty * tilesW] = TileType.SOLID;
    tiles[ty * tilesW + tilesW - 1] = TileType.SOLID;
  }
  return {
    id: 'tutorial',
    name: 'Impulse Sandbox',
    subtitle: 'Test Chamber',
    remix: false,
    biomeGimmick: 'tutorial_course',
    bgmKey: 'bgm_tutorial',
    bossBgmKey: 'bgm_boss_master',
    cellsW: 1,
    cellsH: 1,
    tilesW,
    tilesH,
    tiles,
    spawnX: 4 * TS,
    spawnY: 13 * TS - PLAYER_PHYSICS.STAND_H,
    bossCellX: 0,
    bossCellY: 0,
    spawns: [],
    palette: {
      skyTop: '#100c22',
      skyBottom: '#1b1633',
      farBg: '#1b1633',
      midBg: '#2a2348',
      tilePrimary: '#3d3568',
      tileHighlight: '#b49bff',
      tileShadow: '#07060f',
      accent: '#ffb020',
    },
  };
}

function makeEnemy(id: number, hp: number): EnemyEntity {
  return {
    id,
    archetypeId: 'trooper_basic',
    x: 80,
    y: 40,
    vx: 0,
    vy: 0,
    w: 16,
    h: 24,
    facing: -1,
    hp,
    maxHp: hp,
    shielded: false,
    stunTimer: 0,
    hurtFlash: 0,
    aiTimer: 0,
    aiPhase: 0,
    homeX: 80,
    homeY: 40,
    grounded: true,
    grabbed: false,
    dead: false,
    isMiniboss: false,
    spawnId: `e${id}`,
  };
}

describe('Impulse Surge', () => {
  it('stays dormant until the meter is full and the button is pressed', () => {
    const idle = createSimState(makeFloorStage());
    const moved = createSimState(makeFloorStage());
    for (let i = 0; i < 30; i++) {
      stepSim(idle, makeInput());
      stepSim(moved, makeInput({ moveX: 1 }));
    }
    expect(idle.player.impulseTimer).toBe(0);
    expect(idle.player.impulseGauge).toBe(0);
    expect(moved.player.x).toBeGreaterThan(idle.player.x);

    const dry = createSimState(makeFloorStage());
    dry.player.impulseGauge = 40;
    stepSim(dry, makeInput({ impulse: true, impulsePressed: true }));
    expect(dry.player.impulseTimer).toBe(0);
    expect(dry.player.impulseGauge).toBe(40);
  });

  it('ignites a faster, harder surge and fills from landed hits', () => {
    const stage = makeFloorStage();
    const quiet = createSimState(stage);
    const surge = createSimState(stage);
    surge.player.impulseGauge = IMPULSE_MAX;
    stepSim(surge, makeInput({ impulse: true, impulsePressed: true }));
    expect(surge.player.impulseTimer).toBeGreaterThan(180);
    expect(surge.player.impulseGauge).toBe(0);
    expect(surge.events.some((event) => event.type === 'toast' && event.text === 'IMPULSE SURGE')).toBe(
      true,
    );

    const walk = getMaxHorizontalSpeed(quiet, false);
    const sprint = getMaxHorizontalSpeed(quiet, true);
    expect(getMaxHorizontalSpeed(surge, false)).toBeGreaterThan(walk);
    expect(getMaxHorizontalSpeed(surge, true)).toBeGreaterThan(sprint);

    const baseHit = createSimState(stage);
    const surgeHit = createSimState(stage);
    surgeHit.player.impulseTimer = 120;
    baseHit.enemies.push(makeEnemy(1, 40));
    surgeHit.enemies.push(makeEnemy(1, 40));
    damageEnemy(baseHit, baseHit.enemies[0], 8);
    damageEnemy(surgeHit, surgeHit.enemies[0], 8);
    expect(surgeHit.enemies[0].hp).toBeLessThan(baseHit.enemies[0].hp);

    const charging = createSimState(stage);
    charging.enemies.push(makeEnemy(2, 30));
    const before = charging.player.impulseGauge;
    damageEnemy(charging, charging.enemies[0], 4);
    expect(charging.player.impulseGauge).toBeGreaterThan(before);
  });

  it('keeps two untouched runs on the same hash', () => {
    const run = (press: boolean): string => {
      const state = createSimState(makeFloorStage());
      for (let i = 0; i < 45; i++) {
        stepSim(
          state,
          makeInput({
            moveX: 1,
            jump: i === 8,
            jumpPressed: i === 8,
            impulsePressed: press && i === 20,
          }),
        );
      }
      return hashSimState(state);
    };
    expect(run(false)).toBe(run(false));
    expect(run(true)).toBe(run(false));
  });
});
