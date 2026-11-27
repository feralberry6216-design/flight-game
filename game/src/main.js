// main.js — SkyCourier's bootstrap, game loop and state machine.
// Menu -> flying -> (ring run / landing / delivery) -> crashed or complete.
// The renderer, the chase camera and the crash burst live here; the flight
// model, the world, the missions, the HUD and the sound each live in their
// own module, so this file only wires them together and runs the loop.

import * as THREE from 'three';
import { buildWorld, groundHeightAt, updateWorld, RUNWAY } from './world.js';
import { buildPlaneMesh, createFlightState, stepFlight } from './plane.js';
import { MISSIONS, createMissionState, disposeMissionState, checkRingPass, allRingsDone, checkLanding, missionCompleteScore, nextRing, ringDirectionHint } from './missions.js';
import { showHud, setObjective, setRingTotal, updateHud, showMessage, hideMessage, showToast, buildMissionMenu } from './hud.js';
import { installInput, installPointer, isDown, pointerSteer } from './input.js';
import { ensureAudio, updateEngine, playChime, playThud, playCrash, playFanfare, toggleMute } from './audio.js';

const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.1, 9000);
const world = buildWorld(scene);
const planeMesh = buildPlaneMesh();
planeMesh.castShadow = true;
scene.add(planeMesh);

// A soft sun shadow so the plane reads against the terrain.
const sunShadow = new THREE.DirectionalLight(0xfff2d8, 1.6);
sunShadow.castShadow = true;
sunShadow.shadow.mapSize.set(1024, 1024);
sunShadow.shadow.camera.left = -60;
sunShadow.shadow.camera.right = 60;
sunShadow.shadow.camera.top = 60;
sunShadow.shadow.camera.bottom = -60;
sunShadow.shadow.camera.far = 800;
scene.add(sunShadow);

const params = new URLSearchParams(window.location.search);
const shotMode = params.get('shot') || '';

let mission = MISSIONS[0];
let missionState = null;
let flight = null;
let gameState = 'menu'; // menu | flying | paused | crashed | complete
let elapsed = 0;
let crashBurst = null;
let cameraShake = 0;

const getMission = buildMissionMenu(MISSIONS, (id) => {
  mission = MISSIONS.find((m) => m.id === id) || MISSIONS[0];
});

function startMission(preset) {
  if (missionState) disposeMissionState(missionState, scene);
  missionState = createMissionState(mission, scene);
  const start = mission.start;
  flight = createFlightState({ x: start.x, y: start.y, z: start.z, heading: start.heading, speed: start.speed });
  flight.pos.y = groundHeightAt(flight.pos.x, flight.pos.z) + 0.95;
  flight.fuel = mission.fuel;
  flight.gearDown = true;
  if (preset) Object.assign(flight, preset);
  setObjective(mission.objective, mission.name);
  setRingTotal(mission.rings.length);
  document.getElementById('menu').classList.add('hidden');
  showHud(true);
  hideMessage();
  gameState = 'flying';
  elapsed = 0;
  ensureAudio();
  // Snap the chase camera into place behind the plane at once: starting
  // from the menu's orbit position would leave the plane a speck for the
  // first seconds while the camera catches up.
  snapCamera();
}

function endCrash(reason) {
  gameState = 'crashed';
  playCrash();
  cameraShake = 1.2;
  spawnCrashBurst();
  showMessage('CRASHED', `${reason} — press R to fly again`, true);
  updateEngine(0, 0, false);
}

function endComplete() {
  gameState = 'complete';
  const bonus = missionCompleteScore(missionState, flight, true);
  playFanfare();
  showMessage('MISSION COMPLETE', `Score ${missionState.score} (incl. ${bonus} bonus) — press R to fly again`, true);
  updateEngine(0, 0, false);
}

function spawnCrashBurst() {
  if (crashBurst) scene.remove(crashBurst);
  crashBurst = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color: 0xff7a1a, transparent: true, opacity: 0.9 });
  for (let i = 0; i < 14; i++) {
    const s = new THREE.Mesh(new THREE.SphereGeometry(0.8 + Math.random() * 1.6, 8, 8), mat);
    s.position.copy(flight.pos);
    s.userData.vel = new THREE.Vector3((Math.random() - 0.5) * 22, Math.random() * 16 + 4, (Math.random() - 0.5) * 22);
    crashBurst.add(s);
  }
  crashBurst.userData.born = elapsed;
  scene.add(crashBurst);
}

function updateCrashBurst(dt) {
  if (!crashBurst) return;
  const age = elapsed - crashBurst.userData.born;
  for (const s of crashBurst.children) {
    s.position.addScaledVector(s.userData.vel, dt);
    s.userData.vel.y -= 12 * dt;
    s.scale.setScalar(1 + age * 1.4);
  }
  crashBurst.children[0].material.opacity = Math.max(0, 0.9 - age * 0.55);
  if (age > 1.8) {
    scene.remove(crashBurst);
    crashBurst = null;
  }
}

function onAction(action) {
  if (action === 'mute') {
    toggleMute();
    return;
  }
  if (action === 'restart' && gameState !== 'menu') {
    startMission();
    return;
  }
  if (action === 'pause' && (gameState === 'flying' || gameState === 'paused')) {
    gameState = gameState === 'flying' ? 'paused' : 'flying';
    if (gameState === 'paused') showMessage('PAUSED', 'Press P to resume', true);
    else hideMessage();
    return;
  }
  if (action === 'gear' && gameState === 'flying' && flight) {
    flight.gearDown = !flight.gearDown;
    showToast(flight.gearDown ? 'Gear down' : 'Gear up');
  }
}

installInput(onAction);
installPointer(canvas);

document.getElementById('start-btn').addEventListener('click', () => {
  mission = MISSIONS.find((m) => m.id === getMission()) || MISSIONS[0];
  startMission();
});

// The chase camera: behind and above the plane, smoothed so it never snaps.
const camTarget = new THREE.Vector3();
const camPos = new THREE.Vector3(0, 60, 160);
function chaseDesired() {
  const headingRad = (flight.heading * Math.PI) / 180;
  const back = new THREE.Vector3(Math.sin(headingRad), 0, Math.cos(headingRad));
  return flight.pos.clone().addScaledVector(back, 12).add(new THREE.Vector3(0, 4.2, 0));
}
function snapCamera() {
  camPos.copy(chaseDesired());
  camera.position.copy(camPos);
}
function updateCamera(dt) {
  const headingRad = (flight.heading * Math.PI) / 180;
  const desired = chaseDesired();
  const k = 1 - Math.exp(-dt * 5.5);
  camPos.lerp(desired, k);
  if (cameraShake > 0) {
    camPos.x += (Math.random() - 0.5) * cameraShake;
    camPos.y += (Math.random() - 0.5) * cameraShake;
    cameraShake = Math.max(0, cameraShake - dt * 1.4);
  }
  camera.position.copy(camPos);
  camTarget.copy(flight.pos).addScaledVector(new THREE.Vector3(-Math.sin(headingRad), 0, -Math.cos(headingRad)), 24);
  camTarget.y += 1.5;
  camera.lookAt(camTarget);
  // The shadow light follows the plane so the shadow stays close.
  sunShadow.position.copy(flight.pos).add(new THREE.Vector3(120, 180, -60));
  sunShadow.target.position.copy(flight.pos);
  sunShadow.target.updateMatrixWorld();
}

function updateMenuCamera(t, dt) {
  // Slow orbit around the parked plane on the runway, sea and islands behind it.
  // High and wide, so the plane sits below the menu panel instead of behind it.
  const a = t * 0.1;
  const cx = Math.cos(a) * 26;
  const cz = 60 + Math.sin(a) * 26;
  camera.position.set(cx, 17 + Math.sin(t * 0.3) * 1.5, cz);
  camera.lookAt(0, 5, 60);
}

let last = performance.now();
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  const t = now / 1000;
  updateWorld(world, t, dt);

  if (gameState === 'menu') {
    updateMenuCamera(t, dt);
    planeMesh.position.set(0, groundHeightAt(0, 60) + 0.95, 60);
    planeMesh.rotation.set(0, 0, 0);
    planeMesh.userData.prop.rotation.z += dt * 2;
    renderer.render(scene, camera);
    return;
  }
  if (gameState === 'paused') {
    renderer.render(scene, camera);
    return;
  }

  // Steering: keyboard plus pointer drag, blended.
  const steer = pointerSteer();
  const pitchIn = (isDown('pitchUp') ? 1 : 0) - (isDown('pitchDown') ? 1 : 0) + steer.pitch;
  const rollIn = (isDown('rollRight') ? 1 : 0) - (isDown('rollLeft') ? 1 : 0) + steer.roll;
  if (isDown('throttleUp')) flight.throttle = Math.min(1, flight.throttle + dt * 0.5);
  if (isDown('throttleDown')) flight.throttle = Math.max(0, flight.throttle - dt * 0.5);

  const control = {
    pitch: Math.max(-1, Math.min(1, pitchIn)),
    roll: Math.max(-1, Math.min(1, rollIn)),
    brake: isDown('brake'),
  };
  const events = stepFlight(flight, control, dt, groundHeightAt);
  elapsed += dt;
  if (missionState) missionState.elapsed = elapsed;

  // Propeller spins faster with throttle.
  planeMesh.userData.prop.rotation.z -= dt * (6 + flight.throttle * 42);
  planeMesh.position.copy(flight.pos);
  planeMesh.rotation.set(
    (-flight.pitch * Math.PI) / 180,
    (flight.heading * Math.PI) / 180,
    (flight.roll * Math.PI) / 180,
    'YXZ',
  );

  // Ring passes.
  if (gameState === 'flying' && missionState) {
    const earned = checkRingPass(missionState, flight.pos);
    if (earned > 0) {
      playChime();
      showToast(`Ring! +${earned}`);
      if (allRingsDone(missionState)) {
        if (mission.id === 'rings') {
          endComplete();
        } else {
          setObjective('Land on the home runway', `${mission.name} — all checkpoints done`);
          showToast('All checkpoints done — land on the runway!');
        }
      }
    }
  }

  // Touchdown: on the runway it can be a landing, anywhere else a crash.
  if (events.touchedDown && gameState === 'flying') {
    const onStrip = Math.abs(flight.pos.x - RUNWAY.x) < RUNWAY.width / 2 + 4
      && Math.abs(flight.pos.z - RUNWAY.z) < RUNWAY.length / 2 + 4;
    if (!onStrip) {
      endCrash(flight.pos.y <= 1.5 ? 'Ditched in the sea' : 'Hit the terrain');
    } else if (events.hardLanding) {
      endCrash('Hard landing — too fast or not level');
    } else {
      const landing = checkLanding(missionState, flight);
      if (landing && landing.ok) {
        playThud();
        showToast('Smooth touchdown — refuelling');
        flight.fuel = Math.min(100, flight.fuel + dt * 30);
        if (mission.id !== 'rings' && allRingsDone(missionState) && flight.speed < 8) {
          endComplete();
        }
      } else if (landing) {
        endCrash(`Bad landing: ${landing.reason}`);
      }
    }
  }

  // Refuel while parked on the runway.
  if (gameState === 'flying' && !flight.airborne && flight.speed < 8) {
    const onStrip = Math.abs(flight.pos.x - RUNWAY.x) < RUNWAY.width / 2 + 4
      && Math.abs(flight.pos.z - RUNWAY.z) < RUNWAY.length / 2 + 4;
    if (onStrip && flight.fuel < 100) flight.fuel = Math.min(100, flight.fuel + dt * 25);
  }

  // Out of fuel over the sea or hills: a glide that ends on the ground.
  if (flight.fuel <= 0 && flight.airborne) {
    setObjective(mission.objective, 'OUT OF FUEL — glide to the runway!');
  }

  // Mission clock.
  if (mission.timeLimit > 0 && elapsed > mission.timeLimit && gameState === 'flying') {
    endCrash('Out of time');
  }

  // Ring direction hint in the objective line.
  if (gameState === 'flying' && missionState && !allRingsDone(missionState)) {
    const hint = ringDirectionHint(missionState, flight.pos, flight.heading);
    if (hint) {
      setObjective(mission.objective, `Next ring ${hint.dist} m ${hint.arrow} — ${mission.name}`);
    }
  }

  updateEngine(flight.throttle, flight.speed * 3.6, flight.airborne);
  updateHud(flight, missionState);
  updateCamera(dt);
  updateCrashBurst(dt);
  renderer.render(scene, camera);
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// Screenshot modes (?shot=menu|fly|land|win): preset states so the game's
// own code renders a title shot, a chase shot, a landing shot or a win shot.
function applyShotMode() {
  if (shotMode === 'menu') {
    return; // the menu is already showing over the parked plane
  }
  if (shotMode === 'fly') {
    mission = MISSIONS[0];
    startMission();
    // Parked in the air on a line toward the first ring, so the ring,
    // the islands and the sea are all in frame ahead of the plane.
    flight.pos.set(100, 95, -200);
    flight.heading = 34;
    flight.speed = 55;
    flight.throttle = 0.75;
    flight.airborne = true;
    flight.verticalSpeed = 1;
    snapCamera();
    return;
  }
  if (shotMode === 'land') {
    mission = MISSIONS[1];
    startMission();
    // On final approach from the south, gear down, heading north up the runway.
    flight.pos.set(0, 42, 260);
    flight.heading = 0;
    flight.speed = 42;
    flight.throttle = 0.35;
    flight.airborne = true;
    flight.gearDown = true;
    snapCamera();
    return;
  }
  if (shotMode === 'win') {
    mission = MISSIONS[0];
    startMission();
    flight.pos.set(0, groundHeightAt(0, -40) + 0.95, -40);
    flight.speed = 0;
    flight.airborne = false;
    missionState.ringsPassed = 8;
    missionState.ringIndex = 8;
    missionState.score = 480;
    snapCamera();
    endComplete();
  }
}

applyShotMode();
requestAnimationFrame(loop);
