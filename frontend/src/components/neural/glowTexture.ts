import * as THREE from 'three';

let cachedGlowTexture: THREE.CanvasTexture | null = null;
let cachedParticleTexture: THREE.CanvasTexture | null = null;

/**
 * Shared soft radial glow sprite texture for holographic halos and light pulses.
 * Cached once to avoid allocating duplicate GPU textures.
 */
export function getSharedGlowTexture(): THREE.CanvasTexture {
  if (cachedGlowTexture) return cachedGlowTexture;

  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const center = size / 2;
    const grad = ctx.createRadialGradient(center, center, 0, center, center, center);
    grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
    grad.addColorStop(0.18, 'rgba(220, 250, 255, 0.72)');
    grad.addColorStop(0.45, 'rgba(100, 210, 255, 0.24)');
    grad.addColorStop(0.75, 'rgba(30, 120, 255, 0.06)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }

  cachedGlowTexture = new THREE.CanvasTexture(canvas);
  cachedGlowTexture.needsUpdate = true;
  return cachedGlowTexture;
}

/**
 * Crisp luminous dot texture for neural cortex particles and synaptic vertices.
 */
export function getSharedParticleTexture(): THREE.CanvasTexture {
  if (cachedParticleTexture) return cachedParticleTexture;

  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const center = size / 2;
    const grad = ctx.createRadialGradient(center, center, 0, center, center, center);
    grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
    grad.addColorStop(0.32, 'rgba(205, 248, 255, 0.85)');
    grad.addColorStop(0.7, 'rgba(56, 189, 248, 0.22)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }

  cachedParticleTexture = new THREE.CanvasTexture(canvas);
  cachedParticleTexture.needsUpdate = true;
  return cachedParticleTexture;
}
