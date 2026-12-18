// Termos e textos (#423): nenhuma palavra com dois sentidos na tela. As áreas do repositório são Alterações e Histórico; "Buscar" é só
// pesquisa (o fetch se chama Fetch); "Atualizar" é só instalar uma versão nova (do app ou do Git), o pull se chama Pull e reler a tela é
// "Recarregar". Uma chave nova que use a palavra no outro sentido falha aqui.
import { describe, expect, it } from 'vitest';
import en from '../src/entrypoints/renderer/i18n/en';
import ptBR from '../src/entrypoints/renderer/i18n/pt-BR';

const PT = Object.entries(ptBR as Record<string, string>);
const EN = Object.entries(en as Record<string, string>);
const where = (list: [string, string][], re: RegExp, allowed: string[] = []) => list.filter(([k, v]) => re.test(v) && !allowed.includes(k)).map(([k, v]) => `${k}: ${v}`);

describe('as áreas do repositório', () => {
  it('Alterações e Histórico, nos dois idiomas', () => {
    expect([ptBR['tab.staging'], ptBR['tab.graph'], ptBR['rv.graph']]).toEqual(['Alterações', 'Histórico', 'Histórico']);
    expect([en['tab.staging'], en['tab.graph'], en['rv.graph']]).toEqual(['Changes', 'History', 'History']);
  });
  it('"Staging" não aparece mais, e "Grafo"/"Graph" (maiúsculo) só no nome da coluna do desenho', () => {
    expect(where(PT, /\bStaging\b/)).toEqual([]);
    expect(where(EN, /\bStaging\b/)).toEqual([]);
    expect(where(PT, /\bGrafo\b/, ['gv.col.graph'])).toEqual([]);
    expect(where(EN, /\bGraph\b/, ['gv.col.graph'])).toEqual([]);
  });
  it('"Histórico" quer dizer os commits: as pesquisas passadas e as operações têm outro nome', () => {
    expect(ptBR['sw.history']).toBe('Pesquisas recentes');
    expect(ptBR['ops.title']).toBe('Operações recentes');
  });
});

describe('Buscar é só pesquisar', () => {
  it('nenhum texto sobre o fetch usa "buscar" (nem busca, buscando, buscou)', () => {
    const fetchKeys = PT.filter(([k, v]) => /fetch|Fetch/.test(k) || /\bfetch\b/i.test(v));
    expect(fetchKeys.length).toBeGreaterThan(15);
    // "índice de busca" é pesquisa (o texto pode falar dos dois)
    expect(fetchKeys.filter(([, v]) => /\bbusc/i.test(v.replace(/índices? de busca/g, ''))).map(([k, v]) => `${k}: ${v}`)).toEqual([]);
  });
  it('o fetch se chama Fetch, com a dica do que ele faz', () => {
    expect(ptBR['home.fetch']).toBe('Fetch');
    expect(ptBR['ss.fetch']).toBe('Fetch {remote}');
    expect(ptBR['rv.fetchTip']).toMatch(/^Traz as novidades do remoto/);
  });
});

describe('Atualizar é só instalar uma versão nova', () => {
  it('o verbo só aparece no app e no Git (o pull é Pull; reler é Recarregar)', () => {
    expect(where(PT, /\b[Aa]tualiz(ar|e)\b/, ['update.install', 'fc.updateGit', 'settings.adv.errNewer'])).toEqual([]);
    expect(where(EN, /\bUpdate\b/, ['update.install', 'fc.updateGit', 'settings.adv.errNewer', 'settings.updateChannel', 'notif.updateReadyTitle'])).toEqual([]);
  });
  it('o pull e o recarregar, cada um com o seu verbo', () => {
    expect([ptBR['ss.updateFf'], ptBR['home.pullSafe'], ptBR['bp.update']]).toEqual(['Pull (fast-forward)', 'Pull nos seguros', 'Pull na branch atual']);
    expect([ptBR['rv.refresh'], ptBR['teams.refresh'], ptBR['prb.d.refresh'], ptBR['home.refreshStatus']]).toEqual(['Recarregar', 'Recarregar', 'Recarregar', 'Recarregar status']);
    expect(where(EN, /\bRefresh\b/)).toEqual([]);
  });
  it('o submódulo tem o seu verbo (Alinhar), que não se confunde com sincronizar com o remoto', () => {
    expect([ptBR['sub.update'], ptBR['sub.updateAll'], en['sub.update']]).toEqual(['Alinhar', 'Alinhar todos', 'Align']);
  });
});

describe('rebase interativo', () => {
  it('a dica de cada ação diz o nome dela no Git', () => {
    expect(ptBR['rb.gitHint']).toContain('{cmd}');
    expect(en['rb.gitHint']).toContain('{cmd}');
  });
});
