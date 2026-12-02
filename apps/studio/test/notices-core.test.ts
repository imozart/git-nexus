import { describe, expect, it } from 'vitest';
import { MAX_NOTICES, pushNotice, type Notice } from '../src/entrypoints/renderer/notices-core';

const undo = (): Promise<void> => Promise.resolve();

describe('pushNotice', () => {
  it('o mais novo fica no topo', () => {
    const list = pushNotice(pushNotice([], { id: 1, text: 'a' }), { id: 2, text: 'b' });
    expect(list.map((n) => n.text)).toEqual(['b', 'a']);
  });

  it('só o mais novo tem Desfazer, mesmo quando o novo aviso não tem nenhum', () => {
    const one = pushNotice([], { id: 1, text: 'linha descartada', undo });
    expect(one[0]?.undo).toBe(undo);
    const two = pushNotice(one, { id: 2, text: 'terminal aberto' });
    expect(two.map((n) => n.undo)).toEqual([undefined, undefined]);
    const three = pushNotice(one, { id: 3, text: 'bloco descartado', undo });
    expect(three.map((n) => n.undo)).toEqual([undo, undefined]);
  });

  it('um texto repetido não empilha', () => {
    const list = pushNotice(pushNotice(pushNotice([], { id: 1, text: 'a' }), { id: 2, text: 'b' }), { id: 3, text: 'a' });
    expect(list.map((n) => n.id)).toEqual([3, 2]);
  });

  it('guarda no máximo MAX_NOTICES e não muda a lista recebida', () => {
    let list: Notice[] = [];
    for (let i = 1; i <= MAX_NOTICES + 2; i++) {
      const before = [...list];
      const next = pushNotice(list, { id: i, text: `aviso ${i}` });
      expect(list).toEqual(before);
      list = next;
    }
    expect(list).toHaveLength(MAX_NOTICES);
    expect(list[0]?.id).toBe(MAX_NOTICES + 2);
  });
});
