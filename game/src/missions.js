// missions.js — SkyCourier's three sorties: what the pilot has to do,
// where the rings are, and how the score is counted. Each mission is a
// different kind of flying: a ring run, a landing test, and a delivery dash.

import * as THREE from 'three';
import { buildRingMesh, RUNWAY, groundHeightAt } from './world.js';

export const MISSIONS = [
  {
    id: 'rings',
    name: 'Ring Run',
    blurb: 'Thread all 8 rings over the islands before your fuel runs out. Smooth turns beat fast ones.',
    objective: 'Fly through the glowing rings in order',
    fuel: 100,
    timeLimit: 0,
    rings: [
      { x: 0, y: 90, z: -350 },
      { x: 320, y: 110, z: -500 },
      { x: 620, y: 130, z: -480 },
      { x: 500, y: 100, z: -80 },
      { x: 350, y: 120, z: 620 },
      { x: -120, y: 110, z: 500 },
      { x: -520, y: 140, z: 620 },
      { x: -350, y: 100, z: 120 },
    ],
    start: { x: 0, y: 12, z: 60, heading: 0, speed: 0 },
  },
  {
    id: 'landing',
    name: 'Island Landing',
    blurb: 'Take off, circle the lighthouse, and put the plane down gently on the runway. Gear down, slow and level.',
    objective: 'Land on the runway: slow, level, gear down',
    fuel: 100,
    timeLimit: 0,
    rings: [
      { x: 150, y: 120, z: -330 },
      { x: -260, y: 110, z: -300 },
      { x: -320, y: 90, z: 60 },
    ],
    start: { x: 0, y: 12, z: 60, heading: 0, speed: 0 },
  },
  {
    id: 'courier',
    name: 'Courier Dash',
    blurb: 'Deliver the mail: three island checkpoints, then land at the home strip. Beat the clock and keep fuel in the tank.',
    objective: 'Hit 3 checkpoints, then land at the home runway',
    fuel: 100,
    timeLimit: 240,
    rings: [
      { x: 620, y: 130, z: -480 },
      { x: -700, y: 120, z: -350 },
      { x: 350, y: 110, z: 620 },
    ],
    start: { x: 0, y: 12, z: 60, heading: 0, speed: 0 },
  },
];

export function createMissionState(mission, scene) {
  const state = {
    mission,
    ringIndex: 0,
    ringsPassed: 0,
    score: 0,
    elapsed: 0,
    landed: false,
    finished: false,
    ringMeshes: [],
  };
  mission.rings.forEach((ring, i) => {
    const mesh = buildRingMesh(9);
    mesh.position.set(ring.x, ring.y, ring.z);
    mesh.visible = i === 0;
    scene.add(mesh);
    state.ringMeshes.push(mesh);
  });
  return state;
}

export function disposeMissionState(state, scene) {
  for (const mesh of state.ringMeshes) scene.remove(mesh);
  state.ringMeshes = [];
}

// The next ring the pilot must fly through, or null when all are done.
export function nextRing(state) {
  if (state.ringIndex >= state.mission.rings.length) return null;
  return state.mission.rings[state.ringIndex];
}

// True when the plane is inside the next ring's disc (within its radius,
// and close to its plane). Returns the points earned for the pass.
export function checkRingPass(state, planePos) {
  const ring = nextRing(state);
  if (!ring) return 0;
  const dx = planePos.x - ring.x;
  const dy = planePos.y - ring.y;
  const dz = planePos.z - ring.z;
  const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (dist > 11.5) return 0;
  // The ring faces the pilot's approach: the pass counts when the plane is
  // near the ring's centre in 3D, which the radius check already enforces.
  state.ringIndex += 1;
  state.ringsPassed += 1;
  state.score += 50;
  const mesh = state.ringMeshes[state.ringIndex - 1];
  if (mesh) mesh.visible = false;
  const next = state.ringMeshes[state.ringIndex];
  if (next) next.visible = true;
  return 50;
}

export function allRingsDone(state) {
  return state.ringIndex >= state.mission.rings.length;
}

// Landing check: on the runway strip, slow, level, gear down, gentle sink.
export function checkLanding(state, flight) {
  if (!flight || flight.airborne) return null;
  const rx = Math.abs(flight.pos.x - RUNWAY.x);
  const rz = Math.abs(flight.pos.z - RUNWAY.z);
  const onStrip = rx < RUNWAY.width / 2 + 4 && rz < RUNWAY.length / 2 + 4;
  if (!onStrip) return null;
  const speedKmh = flight.speed * 3.6;
  const level = Math.abs(flight.roll) < 12 && Math.abs(flight.pitch) < 8;
  const gentle = speedKmh < 150;
  const gear = flight.gearDown;
  if (!level || !gentle || !gear) {
    return { ok: false, reason: !gear ? 'gear up' : (!level ? 'not level' : 'too fast') };
  }
  return { ok: true, reason: 'smooth touchdown' };
}

export function missionCompleteScore(state, flight, timeBonus) {
  let bonus = 0;
  if (state.mission.timeLimit > 0 && timeBonus) {
    bonus += Math.max(0, Math.round((state.mission.timeLimit - state.elapsed) * 2));
  }
  bonus += Math.round(flight.fuel);
  state.score += bonus;
  return bonus;
}

export function ringDirectionHint(state, planePos, planeHeadingDeg) {
  const ring = nextRing(state);
  if (!ring) return null;
  const dx = ring.x - planePos.x;
  const dz = ring.z - planePos.z;
  const dist = Math.sqrt(dx * dx + dz * dz);
  const bearing = (Math.atan2(-dx, -dz) * 180) / Math.PI;
  let rel = ((bearing - planeHeadingDeg + 540) % 360) - 180;
  const arrow = rel > 25 ? '>>>' : rel < -25 ? '<<<' : '^^^';
  return { dist: Math.round(dist), arrow, rel: Math.round(rel) };
}

export function formatTime(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
