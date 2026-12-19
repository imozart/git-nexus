// #483: o atalho do Inspecionar (o processo principal só o atende com a opção ligada).
import { describe, expect, it } from 'vitest';
import { isDevToolsKey } from '../src/shared/devtools';

const k = (key: string, m: Partial<{ control: boolean; meta: boolean; alt: boolean; shift: boolean }> = {}) => ({ key, control: false, meta: false, alt: false, shift: false, ...m });

describe('isDevToolsKey', () => {
  it('Windows e Linux: Ctrl+Shift+I e F12', () => {
    for (const p of ['win32', 'linux']) {
      expect(isDevToolsKey(k('I', { control: true, shift: true }), p)).toBe(true);
      expect(isDevToolsKey(k('i', { control: true, shift: true }), p)).toBe(true);
      expect(isDevToolsKey(k('F12'), p)).toBe(true);
      expect(isDevToolsKey(k('i', { control: true }), p)).toBe(false); // Ctrl+I é do app
      expect(isDevToolsKey(k('I', { control: true, shift: true, alt: true }), p)).toBe(false);
      expect(isDevToolsKey(k('F12', { shift: true }), p)).toBe(false);
      expect(isDevToolsKey(k('I', { meta: true, alt: true }), p)).toBe(false);
    }
  });
  it('macOS: ⌥⌘I e F12', () => {
    expect(isDevToolsKey(k('i', { meta: true, alt: true }), 'darwin')).toBe(true);
    expect(isDevToolsKey(k('F12'), 'darwin')).toBe(true);
    expect(isDevToolsKey(k('I', { control: true, shift: true }), 'darwin')).toBe(false);
  });
});
