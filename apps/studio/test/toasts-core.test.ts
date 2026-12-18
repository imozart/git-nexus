import { describe, expect, it } from 'vitest';
import { MAX_TOASTS, pushToast, TOAST_MS, type Toast } from '../src/entrypoints/renderer/toasts-core';

// A fila única dos avisos que somem sozinhos (#421, parte 3).
const undo = { label: 'Desfazer', run: (): void => undefined };
const toast = (id: number, text: string, extra: Partial<Toast> = {}): Toast => ({ id, tone: 'success', text, ...extra });

describe('pushToast', () => {
  it('o mais novo fica no topo', () => {
    const list = pushToast(pushToast([], toast(1, 'a')), toast(2, 'b'));
    expect(list.map((n) => n.text)).toEqual(['b', 'a']);
  });

  it('no mesmo grupo, só o mais novo tem a ação, mesmo quando o novo não tem nenhuma', () => {
    const one = pushToast([], toast(1, 'linha descartada', { group: 'repo:1', action: undo }));
    expect(one[0]?.action).toBe(undo);
    const two = pushToast(one, toast(2, 'terminal aberto', { group: 'repo:1' }));
    expect(two.map((n) => n.action)).toEqual([undefined, undefined]);
    const three = pushToast(one, toast(3, 'bloco descartado', { group: 'repo:1', action: undo }));
    expect(three.map((n) => n.action)).toEqual([undo, undefined]);
  });

  it('de outro grupo (ou sem grupo), a ação do mais velho continua', () => {
    const one = pushToast([], toast(1, 'linha descartada', { group: 'repo:1', action: undo }));
    expect(pushToast(one, toast(2, 'hash copiado'))[1]?.action).toBe(undo);
    expect(pushToast(one, toast(3, 'grupo criado', { group: 'home-undo', action: undo }))[1]?.action).toBe(undo);
  });

  it('um texto repetido não empilha', () => {
    const list = pushToast(pushToast(pushToast([], toast(1, 'a')), toast(2, 'b')), toast(3, 'a'));
    expect(list.map((n) => n.id)).toEqual([3, 2]);
  });

  it('guarda no máximo MAX_TOASTS e não muda a lista recebida', () => {
    let list: Toast[] = [];
    for (let i = 1; i <= MAX_TOASTS + 2; i++) {
      const before = [...list];
      const next = pushToast(list, toast(i, `aviso ${i}`));
      expect(list).toEqual(before);
      list = next;
    }
    expect(list).toHaveLength(MAX_TOASTS);
    expect(list[0]?.id).toBe(MAX_TOASTS + 2);
  });

  it('o que pede atenção fica mais tempo', () => {
    expect(TOAST_MS.danger).toBeGreaterThan(TOAST_MS.warn);
    expect(TOAST_MS.warn).toBeGreaterThan(TOAST_MS.success);
  });
});
