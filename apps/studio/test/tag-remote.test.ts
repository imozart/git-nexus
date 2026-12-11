import { describe, expect, it } from 'vitest';
import type { TagInfo } from '@git-nexus/git-core/pure';
import { countUnpushed, setUnpushed, unpushedTags } from '../src/entrypoints/renderer/tag-remote';
import { DETAIL_LIMITS, bandOf } from '../src/entrypoints/renderer/width-core';

const tag = (name: string): TagInfo => ({ name, hash: 'a'.repeat(40), date: 0, subject: '', annotated: false });

describe('tags que não estão no servidor', () => {
  it('conta só as que o servidor não tem', () => {
    const tags = [tag('v1'), tag('v2'), tag('v3')];
    expect(countUnpushed(tags, { ok: true, remote: 'origin', names: ['v2', 'outra'] })).toBe(2);
    expect(countUnpushed(tags, { ok: true, remote: 'origin', names: ['v1', 'v2', 'v3'] })).toBe(0);
  });
  it('sem resposta do servidor não há número', () => {
    expect(countUnpushed([tag('v1')], null)).toBeNull();
    expect(countUnpushed([tag('v1')], { ok: false, remote: 'origin', names: [] })).toBeNull();
  });
  it('é por repositório, e "sem número" apaga', () => {
    setUnpushed('a', 2);
    setUnpushed('b', 0);
    expect(unpushedTags.get('a')).toBe(2);
    expect(unpushedTags.get('b')).toBe(0);
    setUnpushed('a', null);
    expect(unpushedTags.has('a')).toBe(false);
  });
});

describe('lista e detalhe', () => {
  it('lado a lado só com espaço', () => {
    expect(bandOf(1200, DETAIL_LIMITS)).toBe('wide');
    expect(bandOf(860, DETAIL_LIMITS)).toBe('wide'); // 860: com a barra lateral do repositório (#411), a 1500 px
    expect(bandOf(859, DETAIL_LIMITS)).toBe('compact');
    expect(bandOf(300, DETAIL_LIMITS)).toBe('compact');
  });
});
