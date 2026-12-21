import { describe, expect, it } from 'vitest';
import { DirtyCache, WATCH_SETTLE_MS, type WatchFn } from '../src/dirty-watch';

/** Observador falso: o teste dispara os eventos e a perda da observação. */
function fakeWatch() {
  const ctl = { event: (_f: string | null) => undefined as void, lose: () => undefined as void, starts: 0, stops: 0 };
  const fn: WatchFn = (_dir, onEvent, onLost) => {
    ctl.starts++;
    ctl.event = onEvent;
    ctl.lose = onLost;
    return () => void ctl.stops++;
  };
  return { ctl, fn };
}

function setup(ttl = 10_000) {
  let t = 1_000_000;
  const clock = { now: () => t, advance: (ms: number) => void (t += ms) };
  const { ctl, fn } = fakeWatch();
  const c = new DirtyCache<string>('/repo', fn, ttl, clock.now);
  return { c, ctl, clock };
}

/** Liga, espera a observação valer e guarda `v`. */
function stored(v = 'a') {
  const s = setup();
  expect(s.c.ensure()).toBe(true);
  s.clock.advance(WATCH_SETTLE_MS);
  s.c.put(s.c.ticket('k'), v);
  return s;
}

describe('cache do status sob observação (#321)', () => {
  it('sem observador, nunca guarda', () => {
    const c = new DirtyCache<string>('/repo', null, 10_000);
    expect(c.ensure()).toBe(false);
    c.put(c.ticket('k'), 'a');
    expect(c.get('k')).toBeNull();
  });

  it('o observador que não liga deixa o cache desligado', () => {
    const c = new DirtyCache<string>('/repo', () => null, 10_000);
    expect(c.ensure()).toBe(false);
    expect(c.active).toBe(false);
  });

  it('guarda e devolve para a mesma chave, só dentro da validade', () => {
    const { c, clock } = stored();
    expect(c.get('k')).toEqual({ value: 'a', age: 0 });
    expect(c.get('outra')).toBeNull(); // o `index` do Git mudou
    clock.advance(10_000);
    expect(c.get('k')?.value).toBe('a');
    clock.advance(1);
    expect(c.get('k')).toBeNull();
  });

  it('não guarda um status que começou logo depois de ligar a observação', () => {
    const { c, clock } = setup();
    c.ensure();
    clock.advance(WATCH_SETTLE_MS - 1);
    c.put(c.ticket('k'), 'a');
    expect(c.get('k')).toBeNull();
  });

  it('diz quanto falta para poder guardar, contando de quando a observação ligou: esperar isso basta', () => {
    const { c, clock } = setup();
    expect(c.settleLeft()).toBe(0); // sem observação, nada a esperar (nem a guardar)
    c.ensure();
    expect(c.settleLeft()).toBe(WATCH_SETTLE_MS);
    clock.advance(WATCH_SETTLE_MS - 1);
    expect(c.settleLeft()).toBe(1); // o temporizador que disparou um milissegundo antes: falta 1
    clock.advance(1);
    expect(c.settleLeft()).toBe(0);
    c.put(c.ticket('k'), 'a');
    expect(c.get('k')?.value).toBe('a');
  });

  it('qualquer evento apaga o guardado, inclusive sem nome de arquivo (estouro) e dentro do .git', () => {
    for (const f of ['src/a.ts', null, '.git/index', '.git\\HEAD', '.git/info/exclude', '.gitignore', '.github/x', '.git/objectsX']) {
      const { c, ctl } = stored();
      ctl.event(f);
      expect(c.get('k'), String(f)).toBeNull();
    }
  });

  it('os objetos do Git não apagam o guardado', () => {
    for (const f of ['.git/objects/ab/cdef', '.git\\objects\\pack\\x.pack', '.git/objects']) {
      const { c, ctl } = stored();
      ctl.event(f);
      expect(c.get('k')?.value, f).toBe('a');
    }
  });

  it('um evento enquanto o status corria impede guardar o resultado', () => {
    const { c, ctl, clock } = setup();
    c.ensure();
    clock.advance(WATCH_SETTLE_MS);
    const t = c.ticket('k');
    ctl.event('a.txt');
    c.put(t, 'a');
    expect(c.get('k')).toBeNull();
  });

  it('a observação que cai apaga o guardado e a próxima consulta liga de novo', () => {
    const { c, ctl, clock } = stored();
    ctl.lose();
    expect(c.get('k')).toBeNull();
    expect(c.active).toBe(false);
    expect(c.ensure()).toBe(true);
    expect(ctl.starts).toBe(2);
    // e o status que começa logo depois de religar ainda não vale
    c.put(c.ticket('k'), 'b');
    expect(c.get('k')).toBeNull();
    clock.advance(WATCH_SETTLE_MS);
    c.put(c.ticket('k'), 'b');
    expect(c.get('k')?.value).toBe('b');
  });

  it('a conferência igual renova a idade', () => {
    const { c, clock } = stored();
    clock.advance(6000);
    const t = c.ticket('k');
    expect(c.check(t, 'a', (x, y) => x === y)).toBe(false);
    expect(c.get('k')).toEqual({ value: 'a', age: 0 });
  });

  it('a conferência diferente sem evento no meio (evento perdido) desliga o cache de vez', () => {
    const { c, ctl, clock } = stored();
    const t = c.ticket('k');
    expect(c.check(t, 'b', (x, y) => x === y)).toBe(true);
    expect(c.get('k')).toBeNull();
    expect(ctl.stops).toBe(1);
    expect(c.ensure()).toBe(false);
    clock.advance(WATCH_SETTLE_MS);
    c.put(c.ticket('k'), 'b');
    expect(c.get('k')).toBeNull();
  });

  it('a conferência diferente com evento no meio não desliga nada', () => {
    const { c, ctl } = stored();
    const t = c.ticket('k');
    ctl.event('a.txt');
    expect(c.check(t, 'b', (x, y) => x === y)).toBe(false);
    expect(c.ensure()).toBe(true);
  });

  it('fechar para a observação e apaga o guardado', () => {
    const { c, ctl } = stored();
    c.close();
    expect(ctl.stops).toBe(1);
    expect(c.get('k')).toBeNull();
  });
});
