// plane.js — the SkyCourier aircraft: a small single-prop island hopper
// built from Three.js primitives, plus the flight model that flies it.
// The physics are arcade-simple but honest: lift needs speed, a steep bank
// turns the plane, throttle fights drag, and below stall speed the nose drops.

import * as THREE from 'three';

const DEG = Math.PI / 180;

export function buildPlaneMesh() {
  const group = new THREE.Group();
  const yellow = new THREE.MeshStandardMaterial({ color: 0xffc93c, roughness: 0.55, metalness: 0.15 });
  const red = new THREE.MeshStandardMaterial({ color: 0xd43d2a, roughness: 0.6, metalness: 0.1 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x2b3440, roughness: 0.7, metalness: 0.2 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x9fd8ff, roughness: 0.15, metalness: 0.4 });
  const white = new THREE.MeshStandardMaterial({ color: 0xf2f5f7, roughness: 0.5, metalness: 0.1 });

  // Fuselage: a tapered cylinder pointing forward (-Z is forward here).
  const fuselage = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.28, 3.6, 12), yellow);
  fuselage.rotation.x = Math.PI / 2;
  fuselage.position.z = 0.2;
  group.add(fuselage);

  // Nose cone and cockpit canopy.
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.0, 12), red);
  nose.rotation.x = -Math.PI / 2;
  nose.position.z = -2.1;
  group.add(nose);
  const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.5, 16, 12), glass);
  canopy.scale.set(0.9, 0.75, 1.6);
  canopy.position.set(0, 0.45, -0.4);
  group.add(canopy);

  // Main wing and tailplane, with red tips.
  const wing = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.12, 1.5), white);
  wing.position.set(0, 0.05, -0.1);
  group.add(wing);
  const wingTipL = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.14, 1.5), red);
  wingTipL.position.set(-3.55, 0.05, -0.1);
  group.add(wingTipL);
  const wingTipR = wingTipL.clone();
  wingTipR.position.x = 3.55;
  group.add(wingTipR);
  const tailplane = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.1, 0.9), white);
  tailplane.position.set(0, 0.15, 1.75);
  group.add(tailplane);
  const fin = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.1, 1.0), red);
  fin.position.set(0, 0.6, 1.75);
  group.add(fin);

  // Spinning propeller: two blades on a hub at the nose.
  const propGroup = new THREE.Group();
  propGroup.position.set(0, 0, -2.65);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.3, 10), dark);
  hub.rotation.x = Math.PI / 2;
  propGroup.add(hub);
  const bladeGeo = new THREE.BoxGeometry(0.18, 1.7, 0.06);
  const blade1 = new THREE.Mesh(bladeGeo, dark);
  propGroup.add(blade1);
  const blade2 = new THREE.Mesh(bladeGeo, dark);
  blade2.rotation.z = Math.PI / 2;
  propGroup.add(blade2);
  group.add(propGroup);

  // Fixed landing gear: two wheels and a tail wheel.
  const wheelGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.18, 12);
  const strutGeo = new THREE.CylinderGeometry(0.05, 0.05, 0.7, 8);
  for (const side of [-1, 1]) {
    const strut = new THREE.Mesh(strutGeo, dark);
    strut.position.set(side * 0.7, -0.55, -0.5);
    group.add(strut);
    const wheel = new THREE.Mesh(wheelGeo, dark);
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(side * 0.7, -0.9, -0.5);
    group.add(wheel);
  }
  const tailWheel = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.12, 10), dark);
  tailWheel.rotation.z = Math.PI / 2;
  tailWheel.position.set(0, -0.55, 1.7);
  group.add(tailWheel);

  // Navigation lights: red on the left tip, green on the right.
  const navL = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 8), new THREE.MeshBasicMaterial({ color: 0xff2222 }));
  navL.position.set(-3.85, 0.05, -0.1);
  group.add(navL);
  const navR = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 8), new THREE.MeshBasicMaterial({ color: 0x22ff66 }));
  navR.position.set(3.85, 0.05, -0.1);
  group.add(navR);

  group.userData.prop = propGroup;
  return group;
}

// Flight state: position in metres, heading in degrees, speeds in m/s.
export function createFlightState(start) {
  return {
    pos: new THREE.Vector3(start.x, start.y, start.z),
    heading: start.heading,
    pitch: 0, // degrees, positive = nose up
    roll: 0, // degrees, positive = right bank
    speed: start.speed || 0, // m/s along the nose
    throttle: 0.6,
    verticalSpeed: 0,
    airborne: false,
    gearDown: true,
    fuel: 100,
    damage: 0,
  };
}

const STALL_SPEED = 22; // m/s — below this the wing stops flying
const MAX_SPEED = 95; // m/s at full throttle, level flight
const CLIMB_RATE = 14; // m/s of vertical speed per unit of pitch authority

// One physics step. `control` is { pitch: -1..1, roll: -1..1, brake: bool }.
// Returns an object describing what happened this step (stall, touchdown…).
export function stepFlight(state, control, dt, groundHeightAt) {
  const events = { stalled: false, touchedDown: false, hardLanding: false };

  // Throttle: 0..1, eased toward its target so the engine spools up.
  state.throttle = Math.max(0, Math.min(1, state.throttle));
  // Quadratic drag: the plane settles near 72 m/s at full throttle and
  // near 55 m/s at 60% throttle, so the rings arrive a few seconds apart.
  const thrust = state.throttle * 42;
  const drag = 0.008 * state.speed * state.speed + (state.airborne ? 0.5 : 3.5);
  state.speed += (thrust - drag) * dt;
  if (control.brake) state.speed = Math.max(0, state.speed - 26 * dt);
  state.speed = Math.max(0, Math.min(MAX_SPEED, state.speed));

  // Pitch authority grows with speed; at a standstill the stick does nothing.
  const authority = Math.min(1, state.speed / 45);
  const targetPitch = control.pitch * 18 * authority;
  state.pitch += (targetPitch - state.pitch) * Math.min(1, dt * 2.2);
  const targetRoll = control.roll * 55 * authority;
  state.roll += (targetRoll - state.roll) * Math.min(1, dt * 2.6);

  // Banking turns the plane: heading rate follows the bank angle.
  const turnRate = Math.tan(state.roll * DEG) * 9.81 / Math.max(12, state.speed);
  state.heading += turnRate * dt * (180 / Math.PI);
  state.heading = ((state.heading % 360) + 360) % 360;

  // Vertical speed: pitch converts speed into climb, gravity pulls back.
  const stalled = state.airborne && state.speed < STALL_SPEED;
  if (stalled) {
    events.stalled = true;
    state.verticalSpeed -= 22 * dt; // the nose drops
    state.pitch = Math.max(-25, state.pitch - 14 * dt);
  } else if (state.airborne) {
    const climbTarget = Math.sin(state.pitch * DEG) * state.speed * 0.9 + (state.throttle - 0.45) * CLIMB_RATE * 0.35;
    state.verticalSpeed += (climbTarget - state.verticalSpeed) * Math.min(1, dt * 1.6);
  } else {
    state.verticalSpeed = 0;
  }

  // Move along the nose, then apply the vertical speed.
  const headingRad = state.heading * DEG;
  const forward = new THREE.Vector3(-Math.sin(headingRad), 0, -Math.cos(headingRad));
  const climb = state.airborne ? state.verticalSpeed : 0;
  state.pos.addScaledVector(forward, state.speed * dt);
  state.pos.y += climb * dt;

  // Takeoff: fast enough and pitched up, the wing lifts the plane off.
  if (!state.airborne && state.speed > 26 && state.pitch > 4) {
    state.airborne = true;
    state.verticalSpeed = 3;
  }

  // Ground contact.
  const ground = groundHeightAt(state.pos.x, state.pos.z);
  if (state.pos.y <= ground + 0.95) {
    state.pos.y = ground + 0.95;
    if (state.airborne) {
      events.touchedDown = true;
      const vs = Math.abs(state.verticalSpeed);
      if (vs > 7 || Math.abs(state.roll) > 25 || state.speed > 55) {
        events.hardLanding = true;
      }
      state.airborne = false;
      state.verticalSpeed = 0;
      state.pitch = 0;
      state.roll *= 0.3;
    }
  }

  // Fuel: throttle burns it, faster at high throttle; empty means glide.
  if (state.airborne || state.speed > 5) {
    state.fuel = Math.max(0, state.fuel - (0.22 + state.throttle * 0.55) * dt);
    if (state.fuel <= 0) state.throttle = 0;
  }
  return events;
}

export function planeSpeedKmh(state) {
  return state.speed * 3.6;
}

export function planeAltitudeM(state) {
  return Math.max(0, state.pos.y);
}
