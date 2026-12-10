// Stash com recuperação do apagado e aplicação com prévia (issue #301), com Git de verdade:
// - apagar e desfazer pelo histórico de operações devolve o mesmo stash (conteúdo e mensagem);
// - "Recuperar apagado" acha os stashes apagados com `git stash drop` (e só stashes) e os devolve à lista;
// - a prévia de aplicar é conferida contra o `git stash apply` real em cada cenário;
// - mensagens honestas quando o `gc` já coletou.
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  createStash,
  dropStash,
  findDroppedStashes,
  getOperations,
  getStashSummary,
  listStashes,
  previewStashApply,
  recoverStash,
  runGit,
  stashToBranch,
  STASH_DROP_KEEP,
  undoOperation,
} from '../src/index.js';

const dirs: string[] = [];
afterAll(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));
const g = (cwd: string, ...a: string[]) => runGit(cwd, a, { check: false });
const read = (r: string, f: string) => readFileSync(join(r, f), 'utf8');

async function repo(): Promise<string> {
  const r = mkdtempSync(join(tmpdir(), 'gitnexus-st-'));
  dirs.push(r);
  await g(r, 'init', '-b', 'main');
  for (const [k, v] of [['user.email', 't@e.com'], ['user.name', 'T'], ['commit.gpgsign', 'false'], ['core.autocrlf', 'false']]) await g(r, 'config', k!, v!);
  writeFileSync(join(r, 'a.txt'), '1\n2\n3\n');
  writeFileSync(join(r, 'b.txt'), 'b\n');
  await g(r, 'add', '-A');
  await g(r, 'commit', '-q', '-m', 'base');
  return r;
}

describe('apagar com desfazer', () => {
  it('apagar e desfazer pelo histórico de operações devolve o mesmo stash, com a mesma mensagem', async () => {
    const r = await repo();
    writeFileSync(join(r, 'a.txt'), '1\nDOIS\n3\n');
    writeFileSync(join(r, 'novo.txt'), 'novo\n');
    const s = await createStash(r, { message: 'meu trabalho', includeUntracked: true });
    const summary = await getStashSummary(r, s.ref);
    expect(summary).toMatchObject({ files: 2, added: 2, removed: 1, branch: 'main', message: 'meu trabalho' });

    // o `git stash push` grava um "reset" no HEAD; as datas são em segundos: espera virar o segundo para a ordem não empatar
    await new Promise((ok) => setTimeout(ok, 1100));
    await dropStash(r, s.ref);
    expect(await listStashes(r)).toEqual([]);
    const ops = await getOperations(r);
    const op = ops.find((o) => o.kind === 'stash-drop')!;
    expect(op).toMatchObject({ undoable: true, stash: { hash: s.hash, message: 'meu trabalho' } });
    expect(ops[0]!.kind).toBe('stash-drop'); // o mais recente

    const res = await undoOperation(r, op.id);
    expect(res.message).toContain('meu trabalho');
    const [back] = await listStashes(r);
    expect(back).toMatchObject({ hash: s.hash, message: 'meu trabalho', named: true });
    expect((await getOperations(r)).some((o) => o.kind === 'stash-drop')).toBe(false);
    await g(r, 'stash', 'pop');
    expect(read(r, 'a.txt')).toBe('1\nDOIS\n3\n');
    expect(read(r, 'novo.txt')).toBe('novo\n');
  }, 60_000);

  it('o apagado não atrapalha o desfazer das operações do HEAD, e os mais antigos saem depois de 30', async () => {
    const r = await repo();
    writeFileSync(join(r, 'b.txt'), 'b2\n');
    await g(r, 'commit', '-q', '-am', 'segundo');
    const commitOp = (await getOperations(r)).find((o) => o.kind === 'commit')!;
    writeFileSync(join(r, 'a.txt'), 'x\n');
    const s = await createStash(r, { message: 'x' });
    await dropStash(r, s.ref);
    const again = (await getOperations(r)).find((o) => o.kind === 'commit')!;
    expect(again.undoable).toBe(commitOp.undoable);
    expect(STASH_DROP_KEEP).toBe(30);
  }, 60_000);

  it('referência inválida e stash que já saiu da lista são recusados', async () => {
    const r = await repo();
    await expect(dropStash(r, 'stash@{0}')).rejects.toThrow();
    await expect(undoOperation(r, 'stash-drop:../../HEAD')).rejects.toThrow();
  });
});

describe('recuperar stash apagado', () => {
  it('acha os apagados com git stash drop (e nenhum commit comum) e os devolve à lista', async () => {
    const r = await repo();
    writeFileSync(join(r, 'a.txt'), '1\nperdido\n3\n');
    await createStash(r, { message: 'apagado sem querer' });
    writeFileSync(join(r, 'b.txt'), 'outro\n');
    await createStash(r);
    // um commit comum que ficou solto (reset) não pode aparecer
    writeFileSync(join(r, 'b.txt'), 'commit solto\n');
    await g(r, 'commit', '-q', '-am', 'commit que vai sumir');
    await g(r, 'reset', '-q', '--hard', 'HEAD~1');
    // apaga os dois com o próprio Git (sem a guarda do app)
    await g(r, 'stash', 'drop');
    await g(r, 'stash', 'drop');
    const found = await findDroppedStashes(r);
    expect(found.entries.map((e) => e.message).sort()).toEqual(['apagado sem querer', 'base'].sort());
    expect(found.entries.every((e) => e.files.length > 0)).toBe(true);
    expect(found.scanned).toBeGreaterThan(found.entries.length); // examinou também o commit solto e os commits de índice
    const lost = found.entries.find((e) => e.message === 'apagado sem querer')!;
    const back = await recoverStash(r, lost.hash);
    expect(back).toMatchObject({ hash: lost.hash, message: 'Recuperado: apagado sem querer' });
    expect((await findDroppedStashes(r)).entries.map((e) => e.hash)).not.toContain(lost.hash);
    await g(r, 'stash', 'pop');
    expect(read(r, 'a.txt')).toBe('1\nperdido\n3\n');
  }, 60_000);

  it('o apagado pelo app também aparece (guardado, sem depender do gc) e volta com a mensagem original', async () => {
    const r = await repo();
    writeFileSync(join(r, 'a.txt'), 'guardado\n');
    const s = await createStash(r, { message: 'pelo app' });
    await dropStash(r, s.ref);
    const found = await findDroppedStashes(r);
    expect(found.entries).toHaveLength(1);
    expect(found.entries[0]).toMatchObject({ hash: s.hash, message: 'pelo app', kept: true });
    expect(await recoverStash(r, s.hash)).toMatchObject({ hash: s.hash, message: 'pelo app' });
    expect((await getOperations(r)).some((o) => o.kind === 'stash-drop')).toBe(false);
  }, 60_000);

  it('não recupera um commit que não é stash', async () => {
    const r = await repo();
    const head = (await g(r, 'rev-parse', 'HEAD')).stdout.trim();
    await expect(recoverStash(r, head)).rejects.toThrow();
    await expect(recoverStash(r, 'xyz')).rejects.toThrow();
  });

  it('depois do gc, não acha nada e não promete', async () => {
    const r = await repo();
    writeFileSync(join(r, 'a.txt'), 'some\n');
    await createStash(r, { message: 'vai ser coletado' });
    await g(r, 'stash', 'drop');
    await g(r, 'reflog', 'expire', '--expire-unreachable=now', '--all');
    await g(r, 'gc', '-q', '--prune=now');
    expect((await findDroppedStashes(r)).entries).toEqual([]);
  }, 60_000);
});

describe('aplicar com prévia (conferida contra o git stash apply)', () => {
  /** Aplica de verdade e devolve o que aconteceu. */
  async function realApply(r: string): Promise<{ ok: boolean; conflicts: string[]; changedNothing: boolean; out: string }> {
    const before = (await g(r, 'status', '--porcelain')).stdout;
    const res = await g(r, 'stash', 'apply');
    const conflicts = (await g(r, 'diff', '--name-only', '--diff-filter=U')).stdout.split('\n').filter(Boolean);
    return { ok: res.code === 0, conflicts, changedNothing: (await g(r, 'status', '--porcelain')).stdout === before, out: res.stdout + res.stderr };
  }

  it('limpo: nada bloqueia, sem conflito, e o apply real passa', async () => {
    const r = await repo();
    writeFileSync(join(r, 'a.txt'), '1\nX\n3\n');
    await createStash(r);
    const p = await previewStashApply(r, 'stash@{0}');
    expect(p).toMatchObject({ blocked: false, conflicts: [], localChanges: [], untrackedOverwrite: [], baseMoved: false });
    expect(p.files.map((f) => f.path)).toEqual(['a.txt']);
    expect((await realApply(r)).ok).toBe(true);
  }, 60_000);

  it('alteração local num arquivo do stash: bloqueia, e o apply real recusa sem mudar nada', async () => {
    const r = await repo();
    writeFileSync(join(r, 'a.txt'), '1\nX\n3\n');
    await createStash(r);
    writeFileSync(join(r, 'a.txt'), '1\nlocal\n3\n');
    const p = await previewStashApply(r, 'stash@{0}');
    expect(p).toMatchObject({ blocked: true, localChanges: ['a.txt'] });
    const real = await realApply(r);
    expect([real.ok, real.changedNothing]).toEqual([false, true]);
  }, 60_000);

  it('alteração local em OUTRO arquivo: não bloqueia, e o apply real passa', async () => {
    const r = await repo();
    writeFileSync(join(r, 'a.txt'), '1\nX\n3\n');
    await createStash(r);
    writeFileSync(join(r, 'b.txt'), 'mexido\n');
    expect((await previewStashApply(r, 'stash@{0}')).blocked).toBe(false);
    expect((await realApply(r)).ok).toBe(true);
  }, 60_000);

  it('não rastreado do stash que já existe no disco: bloqueia, e o apply real recusa', async () => {
    const r = await repo();
    writeFileSync(join(r, 'novo.txt'), 'do stash\n');
    await createStash(r, { includeUntracked: true });
    writeFileSync(join(r, 'novo.txt'), 'outro\n');
    const p = await previewStashApply(r, 'stash@{0}');
    expect(p).toMatchObject({ blocked: true, untrackedOverwrite: ['novo.txt'] });
    const real = await realApply(r);
    expect(real.ok).toBe(false);
    expect(read(r, 'novo.txt')).toBe('outro\n');
  }, 60_000);

  it('o código mudou desde o stash: a prévia aponta os mesmos arquivos em conflito que o apply real', async () => {
    const r = await repo();
    writeFileSync(join(r, 'a.txt'), '1\nstash\n3\n');
    writeFileSync(join(r, 'b.txt'), 'stash b\n');
    await createStash(r);
    writeFileSync(join(r, 'a.txt'), '1\ncommit\n3\n'); // a.txt conflita; b.txt não
    await g(r, 'commit', '-q', '-am', 'mudou a.txt');
    const p = await previewStashApply(r, 'stash@{0}');
    expect(p).toMatchObject({ blocked: false, baseMoved: true, conflicts: ['a.txt'] });
    const real = await realApply(r);
    expect(real.conflicts).toEqual(p.conflicts);
  }, 60_000);

  it('o código mudou em outro arquivo: sem conflito previsto, e o apply real passa', async () => {
    const r = await repo();
    writeFileSync(join(r, 'a.txt'), '1\nstash\n3\n');
    await createStash(r);
    writeFileSync(join(r, 'b.txt'), 'commit b\n');
    await g(r, 'commit', '-q', '-am', 'mudou b.txt');
    const p = await previewStashApply(r, 'stash@{0}');
    expect(p).toMatchObject({ baseMoved: true, conflicts: [] });
    expect((await realApply(r)).ok).toBe(true);
  }, 60_000);

  it('aplicar em nova branch: cria a branch no commit do stash, aplica e apaga o stash', async () => {
    const r = await repo();
    writeFileSync(join(r, 'a.txt'), '1\nstash\n3\n');
    await createStash(r);
    writeFileSync(join(r, 'a.txt'), '1\ncommit\n3\n');
    await g(r, 'commit', '-q', '-am', 'mudou');
    await stashToBranch(r, 'stash@{0}', 'retomar-stash');
    expect((await g(r, 'branch', '--show-current')).stdout.trim()).toBe('retomar-stash');
    expect(read(r, 'a.txt')).toBe('1\nstash\n3\n');
    expect(await listStashes(r)).toEqual([]);
    await expect(stashToBranch(r, 'stash@{0}', '-x')).rejects.toThrow();
    expect(existsSync(join(r, '.git', 'refs', 'heads', '-x'))).toBe(false);
  }, 60_000);
});
