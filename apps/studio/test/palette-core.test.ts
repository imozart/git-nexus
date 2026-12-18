// Paleta de comandos no estilo novo (#419): ícones, seções e o texto à direita de um repositório.
import { describe, expect, it } from 'vitest';
import { ICONS } from '../../ui-kit/src/components/icons';
import { commandIcon, paletteOrder, paletteSections, repoHint } from '../src/entrypoints/renderer/palette-core';

describe('commandIcon', () => {
  it('o ícone pedido vence; repositório é pasta; o id escolhe o resto; sem regra, uma seta', () => {
    expect(commandIcon({ id: 'go.search', icon: 'star' })).toBe('star');
    expect(commandIcon({ id: 'x', kind: 'repo' })).toBe('folder');
    expect(commandIcon({ id: 'open.abc' })).toBe('folder');
    expect(commandIcon({ id: 'go.prs' })).toBe('pull-request');
    expect(commandIcon({ id: 'search.replace' })).toBe('search');
    expect(commandIcon({ id: 'go.alerts' })).toBe('bell');
    expect(commandIcon({ id: 'rv.push' })).toBe('push');
    expect(commandIcon({ id: 'rv.pull' })).toBe('pull');
    expect(commandIcon({ id: 'repo.pullSafe' })).toBe('pull');
    expect(commandIcon({ id: 'rv.unstageAll' })).toBe('minus');
    expect(commandIcon({ id: 'rv.stageAll' })).toBe('check');
    expect(commandIcon({ id: 'tools.stash' })).toBe('stash');
    expect(commandIcon({ id: 'rv.view.split' })).toBe('diff-split');
    expect(commandIcon({ id: 'nada.disso' })).toBe('arrow-right');
  });

  it('todo ícone que as regras dão existe no conjunto de ícones', () => {
    const ids = ['go.home', 'go.prs', 'go.search', 'go.alerts', 'go.teams', 'go.help', 'app.palette', 'app.shortcuts', 'tab.next', 'app.zoomIn', 'app.settings', 'app.ligatures', 'app.update', 'app.taskbarToggle', 'repo.clone', 'repo.new', 'repo.add', 'repo.scan', 'repo.cleanupGroup', 'repo.status', 'repo.fetchAll', 'repo.batch', 'history.search', 'view.staging', 'view.graph', 'view.tools', 'view.merge', 'ops.abort', 'tools.version', 'tools.rebase', 'tools.rerere', 'tools.worktrees', 'tools.bisect', 'tools.file', 'rv.terminal', 'rv.copyPath', 'rv.editor', 'rv.focusCommit', 'rv.nextDiff', 'rv.prevDiff', 'rv.view.unified', 'rv.blame', 'rv.lfs', 'rv.collapse', 'branch.switch', 'tag.new', 'cherry', 'revert', 'compare'];
    for (const id of ids) expect(ICONS, id).toHaveProperty(commandIcon({ id }));
  });
});

describe('paletteSections', () => {
  const list = [
    { id: 'go.prs' },
    { id: 'open.a', kind: 'repo' as const },
    { id: 'open.b', kind: 'repo' as const },
    { id: 'rv.push' },
  ];
  it('Ações antes de Repositórios, cada uma na ordem da busca, com a posição de início', () => {
    const s = paletteSections(list);
    expect(s.map((x) => [x.id, x.items.map((c) => c.id), x.start])).toEqual([
      ['actions', ['go.prs', 'rv.push'], 0],
      ['repos', ['open.a', 'open.b'], 2],
    ]);
    expect(paletteOrder(list).map((c) => c.id)).toEqual(['go.prs', 'rv.push', 'open.a', 'open.b']);
  });
  it('quando o melhor resultado é um repositório, Repositórios vem antes', () => {
    const found = [{ id: 'open.a', kind: 'repo' as const }, { id: 'go.prs' }, { id: 'open.b', kind: 'repo' as const }];
    const s = paletteSections(found, true);
    expect(s.map((x) => [x.id, x.items.map((c) => c.id), x.start])).toEqual([
      ['repos', ['open.a', 'open.b'], 0],
      ['actions', ['go.prs'], 2],
    ]);
    // sem busca (a lista vem pelos usados há pouco), Ações continua antes
    expect(paletteSections(found).map((x) => x.id)).toEqual(['actions', 'repos']);
  });
  it('seção vazia não aparece', () => {
    expect(paletteSections([{ id: 'go.prs' }]).map((x) => x.id)).toEqual(['actions']);
    expect(paletteSections([{ id: 'open.a', kind: 'repo' }]).map((x) => [x.id, x.start])).toEqual([['repos', 0]]);
    expect(paletteSections([])).toEqual([]);
  });
});

describe('repoHint', () => {
  const groups = {
    groups: [
      { id: '1', name: 'Checkout', repoIds: ['a', 'b'] },
      { id: '2', name: 'Antifraude', repoIds: ['a'] },
      { id: '3', name: 'Plataforma', repoIds: ['a'] },
    ],
  };
  it('os grupos do repositório, no máximo 2 e "+N"; fora de grupo, nada', () => {
    expect(repoHint('b', groups)).toBe('Checkout');
    expect(repoHint('a', groups)).toBe('Checkout, Antifraude +1');
    expect(repoHint('z', groups)).toBe('');
  });
});
