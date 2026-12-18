// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { lowPower, reveal } from '../src/effects.js';

describe('lowPower', () => {
  it('a powerful device runs the full version', () => {
    expect(lowPower({ hardwareConcurrency: 8, deviceMemory: 8 })).toBe(false);
    expect(lowPower({})).toBe(false);
  });
  it('few cores, little RAM or data saver runs the light version', () => {
    expect(lowPower({ hardwareConcurrency: 4, deviceMemory: 8 })).toBe(true);
    expect(lowPower({ hardwareConcurrency: 8, deviceMemory: 2 })).toBe(true);
    expect(lowPower({ hardwareConcurrency: 8, connection: { saveData: true } })).toBe(true);
  });
});

describe('reveal', () => {
  it('hides nothing without IntersectionObserver or matchMedia', () => {
    const root = document.createElement('div');
    root.innerHTML = '<main class="screen"><section class="card"></section></main>';
    reveal(root);
    expect(root.querySelector('.reveal')).toBeNull();
  });
});
