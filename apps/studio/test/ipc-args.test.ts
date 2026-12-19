// #477: o IPC do Electron copia os argumentos pelo structured clone, que recusa proxy reativo do Vue ("An object could not be cloned.").
import { describe, expect, it, vi } from 'vitest';
import { reactive, ref } from 'vue';
import { plainArg, plainBridge } from '../src/entrypoints/renderer/ipc-args';

describe('argumentos do IPC sem proxy reativo', () => {
  it('o caso do Limpar branches: um ref de lista dentro de um objeto novo', () => {
    const protect = ref<string[]>([]);
    const opts = { scope: 'local', protected: protect.value };
    expect(() => structuredClone(opts)).toThrow();
    const out = plainArg(opts);
    expect(() => structuredClone(out)).not.toThrow();
    expect(out).toEqual({ scope: 'local', protected: [] });
  });

  it('desembrulha em qualquer nível, sem mexer no original', () => {
    const state = reactive({ list: [{ name: 'a', tags: ['x'] }], meta: { n: 1 } });
    const arg = { items: state.list, meta: state.meta, plain: [1, 2] };
    const out = plainArg(arg);
    expect(() => structuredClone(out)).not.toThrow();
    expect(out).toEqual({ items: [{ name: 'a', tags: ['x'] }], meta: { n: 1 }, plain: [1, 2] });
    expect(arg.items).toBe(state.list);
  });

  it('o que já está limpo passa sem cópia; valores simples, datas e funções passam como vieram', () => {
    const clean = { a: [1, { b: 2 }] };
    expect(plainArg(clean)).toBe(clean);
    const d = new Date(0);
    expect(plainArg(d)).toBe(d);
    const fn = () => 1;
    expect(plainArg(fn)).toBe(fn);
    expect(plainArg('x')).toBe('x');
    expect(plainArg(null)).toBe(null);
    expect(plainArg(undefined)).toBe(undefined);
  });

  it('referência circular não trava', () => {
    const a: Record<string, unknown> = { n: 1 };
    a.self = a;
    expect(plainArg(a)).toBe(a);
    const r = reactive({ n: 1 }) as Record<string, unknown>;
    const b: Record<string, unknown> = { r };
    b.self = b;
    const out = plainArg(b) as Record<string, unknown>;
    expect(out.self).toBe(out);
    expect(out.r).toEqual({ n: 1 });
  });

  it('a ponte passa os argumentos limpos, e trocar um método vale na hora', async () => {
    const seen: unknown[] = [];
    const bridge: Record<string, unknown> = { ver: '1', go: vi.fn((...a: unknown[]) => { seen.push(structuredClone(a)); return Promise.resolve(a.length); }) };
    const api = plainBridge(bridge) as { ver: string; go: (...a: unknown[]) => Promise<number> };
    expect(api.ver).toBe('1');
    await expect(api.go('/repo', { protected: ref(['main']).value })).resolves.toBe(2);
    expect(seen).toEqual([['/repo', { protected: ['main'] }]]);
    expect(api.go).toBe(api.go);
    bridge.go = () => Promise.resolve(42);
    await expect(api.go()).resolves.toBe(42);
  });

  it('funciona com a ponte congelada do Electron (contextBridge), sem quebrar a regra do Proxy', async () => {
    const frozen = Object.freeze({ titleBar: 'native', go: (x: unknown) => Promise.resolve(structuredClone(x)) });
    const api = plainBridge(frozen);
    expect(api.titleBar).toBe('native');
    expect('go' in api).toBe(true);
    await expect(api.go({ l: ref(['a']).value })).resolves.toEqual({ l: ['a'] });
  });

  it('sem ponte (fora do app), devolve o que veio', () => {
    expect(plainBridge(undefined as unknown as object)).toBeUndefined();
  });
});
