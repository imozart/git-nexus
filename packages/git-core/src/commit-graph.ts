// O commit-graph do Git (#290): sem ele, `git log --topo-order` precisa percorrer TODOS os commits antes de devolver o primeiro, e em 100 mil commits a
// primeira página do Grafo leva ~700 ms; com ele, ~110 ms. O próprio Git o escreve no `git gc` e no `git maintenance`, mas um clone novo ainda não tem.
// Aqui o app o escreve uma vez, em repositório grande que ainda não o tem, respeitando quem o desligou.
import { existsSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { runGit } from './runner.js';
import { COMMIT_GRAPH_MIN, type CommitGraphResult } from './commit-graph-rule.js';

/** Repositórios já tratados nesta sessão do worker: o pedido se repete a cada abertura do Grafo, o trabalho não. */
const done = new Map<string, CommitGraphResult>();

const gitPath = async (repoPath: string, path: string): Promise<string> => {
  const r = await runGit(repoPath, ['rev-parse', '--git-path', path], { check: false });
  const p = r.stdout.trim();
  return isAbsolute(p) ? p : join(repoPath, p);
};

/**
 * Escreve o commit-graph (`git commit-graph write --reachable`) se o repositório tem pelo menos `COMMIT_GRAPH_MIN` commits (`total`, que o Grafo já
 * contou) e ainda não tem o arquivo. Não escreve se `core.commitGraph` ou `gc.writeCommitGraph` estão desligados nem em clone raso (o Git não usa o
 * commit-graph nele). Uma vez por repositório por sessão; uma falha (outro processo com a trava, disco cheio) não é erro para quem chamou.
 */
export async function ensureCommitGraph(repoPath: string, total: number): Promise<CommitGraphResult> {
  if (!(total >= COMMIT_GRAPH_MIN)) return 'small';
  const known = done.get(repoPath);
  if (known) return known === 'failed' ? 'failed' : known === 'written' ? 'present' : known;
  const result = await decide(repoPath);
  done.set(repoPath, result);
  return result;
}

async function decide(repoPath: string): Promise<CommitGraphResult> {
  const [single, chain] = await Promise.all([gitPath(repoPath, 'objects/info/commit-graph'), gitPath(repoPath, 'objects/info/commit-graphs/commit-graph-chain')]);
  if (existsSync(single) || existsSync(chain)) return 'present';
  const off = async (key: string) => (await runGit(repoPath, ['config', '--type=bool', '--get', key], { check: false })).stdout.trim() === 'false';
  if ((await off('core.commitGraph')) || (await off('gc.writeCommitGraph'))) return 'disabled';
  if ((await runGit(repoPath, ['rev-parse', '--is-shallow-repository'], { check: false })).stdout.trim() === 'true') return 'shallow';
  const r = await runGit(repoPath, ['commit-graph', 'write', '--reachable', '--no-progress'], { check: false });
  return r.code === 0 ? 'written' : 'failed';
}

/** Só para os testes: esquece os repositórios já tratados. */
export function resetCommitGraphMemo(): void {
  done.clear();
}
