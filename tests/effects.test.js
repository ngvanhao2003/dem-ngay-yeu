// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { lowPower, reveal } from '../src/effects.js';

describe('lowPower', () => {
  it('máy mạnh chạy bản đầy đủ', () => {
    expect(lowPower({ hardwareConcurrency: 8, deviceMemory: 8 })).toBe(false);
    expect(lowPower({})).toBe(false);
  });
  it('ít nhân, ít RAM hoặc tiết kiệm dữ liệu thì chạy bản nhẹ', () => {
    expect(lowPower({ hardwareConcurrency: 4, deviceMemory: 8 })).toBe(true);
    expect(lowPower({ hardwareConcurrency: 8, deviceMemory: 2 })).toBe(true);
    expect(lowPower({ hardwareConcurrency: 8, connection: { saveData: true } })).toBe(true);
  });
});

describe('reveal', () => {
  it('không có IntersectionObserver hoặc matchMedia thì không ẩn gì', () => {
    const root = document.createElement('div');
    root.innerHTML = '<main class="screen"><section class="card"></section></main>';
    reveal(root);
    expect(root.querySelector('.reveal')).toBeNull();
  });
});
