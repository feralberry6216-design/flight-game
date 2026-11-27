// hud.js — the cockpit readouts: airspeed, altitude, heading, score,
// throttle and fuel bars, the artificial horizon, and the message toasts.
// The HUD is plain DOM over the canvas so it stays crisp at any size.

import { formatTime } from './missions.js';

const el = (id) => document.getElementById(id);

let toastTimer = null;

export function showHud(show) {
  for (const id of ['hud-top-left', 'hud-top-right', 'hud-bottom-left', 'hud-bottom-right', 'objective']) {
    el(id).classList.toggle('hidden', !show);
  }
}

export function setObjective(text, sub) {
  el('objective-text').textContent = text;
  el('objective-sub').textContent = sub || '';
}

export function setRingTotal(total) {
  el('hud-rings-total').textContent = String(total);
}

export function updateHud(flight, missionState) {
  el('hud-speed').textContent = String(Math.round(flight.speed * 3.6));
  el('hud-alt').textContent = String(Math.round(Math.max(0, flight.pos.y)));
  el('hud-heading').textContent = String(Math.round(flight.heading)).padStart(3, '0');
  el('hud-score').textContent = String(missionState.score);
  el('hud-time').textContent = formatTime(missionState.elapsed);
  el('hud-rings').textContent = String(missionState.ringsPassed);
  el('hud-throttle-pct').textContent = String(Math.round(flight.throttle * 100));
  el('throttle-fill').style.width = `${Math.round(flight.throttle * 100)}%`;
  const fuelFill = el('fuel-fill');
  fuelFill.style.width = `${Math.round(flight.fuel)}%`;
  fuelFill.classList.toggle('low', flight.fuel < 25);
  drawHorizon(flight);
}

function drawHorizon(flight) {
  const canvas = el('horizon');
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  const cx = w / 2;
  const cy = h / 2;
  const r = w / 2 - 3;
  ctx.clearRect(0, 0, w, h);
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  // Sky above the horizon line, ground below, rotated by the bank angle.
  ctx.translate(cx, cy);
  ctx.rotate((-flight.roll * Math.PI) / 180);
  const pitchPx = (flight.pitch * Math.PI) / 180 * 90;
  ctx.fillStyle = '#5aa9dd';
  ctx.fillRect(-r, -r + pitchPx, r * 2, r);
  ctx.fillStyle = '#7a5a34';
  ctx.fillRect(-r, pitchPx, r * 2, r);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(-r, pitchPx - 1, r * 2, 2);
  ctx.restore();
  // Fixed aircraft symbol: a small wings-and-dot marker in the centre.
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cx - 34, cy);
  ctx.lineTo(cx - 10, cy);
  ctx.moveTo(cx + 10, cy);
  ctx.lineTo(cx + 34, cy);
  ctx.moveTo(cx, cy - 4);
  ctx.lineTo(cx, cy + 4);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 2;
  ctx.stroke();
}

export function showMessage(title, sub, sticky) {
  const box = el('message');
  el('message-title').textContent = title;
  el('message-sub').textContent = sub || '';
  box.style.display = 'block';
  if (!sticky) {
    setTimeout(() => { box.style.display = 'none'; }, 2600);
  }
}

export function hideMessage() {
  el('message').style.display = 'none';
}

export function showToast(text, ms = 1800) {
  const toast = el('toast');
  toast.textContent = text;
  toast.style.display = 'block';
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.style.display = 'none'; }, ms);
}

// The mission cards on the title menu. Returns the chosen mission id.
export function buildMissionMenu(missions, onPick) {
  const list = el('mission-list');
  list.innerHTML = '';
  let selected = missions[0].id;
  missions.forEach((mission, i) => {
    const card = document.createElement('div');
    card.className = 'mission-card' + (i === 0 ? ' selected' : '');
    card.innerHTML = `<h3>${mission.name}</h3><p>${mission.blurb}</p>`;
    card.addEventListener('click', () => {
      selected = mission.id;
      list.querySelectorAll('.mission-card').forEach((c) => c.classList.remove('selected'));
      card.classList.add('selected');
      if (onPick) onPick(selected);
    });
    list.appendChild(card);
  });
  return () => selected;
}
