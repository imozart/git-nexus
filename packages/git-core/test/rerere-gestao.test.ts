// Gestão do rerere (issue #305), com Git de verdade: a lista bate com o rr-cache, a prévia com a resolução gravada, esquecer faz o conflito voltar
// pendente num merge repetido, reaplicar e podar.
import { mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { forgetRerereEntries, getMergeConflicts, getRerereOverview, pruneRerere, reapplyRerere, recordResolutions, resolveConflictFile, runGit, setRerereAutoupdate, setRerereEnabled } from '../src/index.js';

const dirs: string[] = [];
afterAll(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));
const g = (cwd: string, ...a: string[]) => runGit(cwd, a, { check: false });
const lines = (...l: string[]) => l.join('\n') + '\n';

/** Dois arquivos em conflito (a.txt e b.txt) entre main e outro, com o rerere ligado. */
async function setup(): Promise<string> {
  const r = mkdtempSync(join(tmpdir(), 'gitnexus-rrg-'));
  dirs.push(r);
  await g(r, 'init', '-b', 'main');
  for (const [k, v] of [['user.email', 't@e.com'], ['user.name', 'T'], ['commit.gpgsign', 'false'], ['core.autocrlf', 'false']]) await g(r, 'config', k!, v!);
  const save = async (msg: string, a: string, b: string) => {
    writeFileSync(join(r, 'a.txt'), lines('1', a, '3'));
    writeFileSync(join(r, 'b.txt'), lines('x', b, 'z'));
    await g(r, 'add', '-A');
    await g(r, 'commit', '-m', msg);
  };
  await save('base', 'dois', 'y');
  await g(r, 'checkout', '-b', 'outro');
  await save('origin', 'DOIS-origin', 'Y-origin');
  await g(r, 'checkout', 'main');
  await save('main', 'dois-main', 'y-main');
  await setRerereEnabled(r, true);
  return r;
}

/** Resolve os dois arquivos e grava no rerere. */
async function resolveBoth(r: string): Promise<void> {
  await g(r, 'merge', 'outro');
  expect(await resolveConflictFile(r, 'a.txt', lines('1', 'decidido-a', '3'))).toBe(true);
  expect(await resolveConflictFile(r, 'b.txt', lines('x', 'decidido-b', 'z'))).toBe(true);
  expect((await recordResolutions(r)).sort()).toEqual(['a.txt', 'b.txt']);
}

/** Recomeça o merge do zero (o que um rebase repetido faz). */
async function again(r: string): Promise<void> {
  await g(r, 'merge', '--abort');
  await g(r, 'reset', '--hard');
  await g(r, 'merge', 'outro');
}

const rrCache = (r: string) => join(r, '.git', 'rr-cache');

describe('gestão do rerere', () => {
  it('a lista bate com o rr-cache e a prévia mostra o conflito virando a resolução', async () => {
    const r = await setup();
    await resolveBoth(r);
    const ov = await getRerereOverview(r);
    expect(ov.enabled).toBe(true);
    expect(ov.entries.map((e) => e.id).sort()).toEqual(readdirSync(rrCache(r)).sort());
    expect(ov.entries.every((e) => e.state === 'resolved' && e.size > 0 && e.variants === 1)).toBe(true);
    const a = ov.entries.find((e) => /decidido-a/.test(e.preview))!;
    expect(a.preview).toMatch(/^-<<<<<<</m);
    expect(a.preview).toMatch(/^\+decidido-a$/m);
    // a prévia bate com o que está gravado no rr-cache
    expect(readFileSync(join(rrCache(r), a.id, 'postimage'), 'utf8')).toContain('decidido-a');
    expect(ov.resolvedDays).toBe(60);
    expect(ov.unresolvedDays).toBe(15);
    expect(ov.prunable).toBe(0);
  });

  it('um conflito visto e ainda não resolvido aparece como pendente, com o arquivo (MERGE_RR)', async () => {
    const r = await setup();
    await g(r, 'merge', 'outro');
    const ov = await getRerereOverview(r);
    expect(ov.entries).toHaveLength(2);
    expect(ov.entries.every((e) => e.state === 'pending')).toBe(true);
    expect(ov.entries.flatMap((e) => e.paths).sort()).toEqual(['a.txt', 'b.txt']);
  });

  it('esquecer faz o mesmo conflito voltar pendente num merge repetido; o outro continua sendo reaplicado', async () => {
    const r = await setup();
    await resolveBoth(r);
    await again(r);
    let blocks = await getMergeConflicts(r);
    expect(blocks.map((b) => b.hasUnresolvedMarkers)).toEqual([false, false]); // os dois voltaram resolvidos pelo rerere
    const a = (await getRerereOverview(r)).entries.find((e) => /decidido-a/.test(e.preview))!;
    expect(await forgetRerereEntries(r, [a.id])).toBe(1);
    await again(r);
    blocks = await getMergeConflicts(r);
    expect(blocks.find((b) => b.filePath === 'a.txt')!.hasUnresolvedMarkers).toBe(true);
    expect(blocks.find((b) => b.filePath === 'b.txt')!.hasUnresolvedMarkers).toBe(false);
  });

  it('esquecer todas apaga tudo e devolve a contagem; id inválido ou de fora é ignorado', async () => {
    const r = await setup();
    await resolveBoth(r);
    expect(await forgetRerereEntries(r, ['../../x', 'abc', '0'.repeat(40)])).toBe(0);
    expect(await forgetRerereEntries(r, null)).toBe(2);
    expect((await getRerereOverview(r)).entries).toEqual([]);
  });

  it('reaplicar agora resolve com a resolução gravada o conflito que voltou', async () => {
    const r = await setup();
    await resolveBoth(r);
    await g(r, 'merge', '--abort');
    await g(r, 'reset', '--hard');
    // sem o rerere automático do merge: o conflito volta com marcadores e o "Reaplicar" resolve
    await g(r, '-c', 'rerere.enabled=false', 'merge', 'outro');
    expect(readFileSync(join(r, 'a.txt'), 'utf8')).toContain('<<<<<<<');
    expect((await reapplyRerere(r)).sort()).toEqual(['a.txt', 'b.txt']);
    expect(readFileSync(join(r, 'a.txt'), 'utf8')).toBe(lines('1', 'decidido-a', '3'));
  });

  it('podar apaga só as velhas, nos prazos do Git, e a contagem prevista bate com a real', async () => {
    const r = await setup();
    await resolveBoth(r);
    const [old] = (await getRerereOverview(r)).entries;
    const past = new Date(Date.now() - 90 * 86_400_000);
    for (const f of readdirSync(join(rrCache(r), old!.id))) utimesSync(join(rrCache(r), old!.id, f), past, past);
    const ov = await getRerereOverview(r);
    expect(ov.prunable).toBe(1);
    expect(await pruneRerere(r)).toBe(1);
    expect((await getRerereOverview(r)).entries.map((e) => e.id)).not.toContain(old!.id);
  });

  it('autoupdate liga e desliga só no repositório', async () => {
    const r = await setup();
    expect((await setRerereAutoupdate(r, true)).autoupdate).toBe(true);
    expect((await g(r, 'config', '--local', 'rerere.autoupdate')).stdout.trim()).toBe('true');
    expect((await setRerereAutoupdate(r, false)).autoupdate).toBe(false);
  });
});
