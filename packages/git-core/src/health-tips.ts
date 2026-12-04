// Saúde do repositório (#310): boas práticas. Olhar só lê; mudar é sempre um clique da pessoa, e nada aqui reescreve a história nem apaga arquivos.
import { access } from 'node:fs/promises';
import { join } from 'node:path';
import type { HealthOption, HealthTip } from './health-pure.js';
import { checkStopped } from './health.js';
import { tm } from './messages.js';
import { runGit } from './runner.js';
import { parseWslPath } from './wsl.js';

/** Pastas e arquivos que são sempre gerados (nomes como `dist` e `target` ficam de fora: às vezes são código). */
const BUILT = ['node_modules', 'bower_components', '__pycache__', '.gradle'];
const BUILT_FILES = ['*.pyc', '*.class', '.DS_Store', 'Thumbs.db'];
const BUILT_SPECS = [...BUILT.map((d) => `:(glob)**/${d}/**`), ...BUILT_FILES.map((f) => `:(glob)**/${f}`)];

const exists = (p: string): Promise<boolean> => access(p).then(() => true, () => false);
const samePath = (a: string, b: string): boolean => {
  const norm = (p: string): string => p.replace(/\\/g, '/').replace(/\/$/, '');
  return process.platform === 'win32' ? norm(a).toLowerCase() === norm(b).toLowerCase() : norm(a) === norm(b);
};

/** O vigia de arquivos que vem com o Git só existe no Windows e no macOS (e não dentro do WSL). */
export const hasFsmonitor = (repoPath: string, platform: string = process.platform): boolean => (platform === 'win32' || platform === 'darwin') && !parseWslPath(repoPath);

export async function checkHealthTips(repoPath: string, signal: AbortSignal): Promise<HealthTip[]> {
  const git = async (...args: string[]): Promise<string> => {
    const r = await runGit(repoPath, args, { check: false, signal });
    checkStopped(signal);
    return r.code === 0 ? r.stdout.trim() : '';
  };
  const tips: HealthTip[] = [];

  const built = (await git('ls-files', '-z', '--', ...BUILT_SPECS)).split('\0').filter(Boolean);
  if (built.length) tips.push({ id: 'built', n: built.length, sample: built[0]! });
  else if (!(await exists(join(repoPath, '.gitignore')))) {
    for (const d of BUILT) {
      if (!(await exists(join(repoPath, d)))) continue;
      tips.push({ id: 'ignore', sample: d });
      break;
    }
  }

  if ((await git('rev-parse', '--is-shallow-repository')) === 'true') tips.push({ id: 'shallow' });
  if ((await git('config', '--local', '--get-regexp', '^remote\\..*\\.promisor$')).split('\n').some((l) => l.endsWith(' true'))) tips.push({ id: 'partial' });

  if (hasFsmonitor(repoPath)) {
    const v = await git('config', '--get', 'core.fsmonitor');
    // um caminho é um programa escolhido pela pessoa: está ligado, e o app não mexe
    tips.push({ id: 'fsmonitor', on: !!v && v !== 'false', ...(v && v !== 'true' && v !== 'false' ? { custom: true } : {}) });
  }
  tips.push({ id: 'untrackedCache', on: (await git('config', '--get', 'core.untrackedCache')) === 'true' });
  const top = await git('rev-parse', '--show-toplevel');
  if (top) tips.push({ id: 'maintenance', on: (await git('config', '--global', '--get-all', 'maintenance.repo')).split('\n').some((p) => !!p && samePath(p, top)) });
  return tips;
}

/** Liga ou desliga uma opção neste repositório. A manutenção também agenda tarefas no computador (é o próprio Git que faz). */
export async function setHealthOption(repoPath: string, option: HealthOption, on: boolean): Promise<void> {
  const git = async (...args: string[]): Promise<void> => {
    const r = await runGit(repoPath, args, { check: false });
    if (r.code !== 0) throw new Error(r.stderr.trim().split('\n').at(-1) || tm('health.err.option'));
  };
  switch (option) {
    case 'fsmonitor':
      if (on && !hasFsmonitor(repoPath)) throw new Error(tm('health.err.option'));
      await git('config', '--local', 'core.fsmonitor', String(on));
      if (!on) await runGit(repoPath, ['fsmonitor--daemon', 'stop'], { check: false });
      return;
    case 'untrackedCache':
      return git('config', '--local', 'core.untrackedCache', String(on));
    case 'maintenance':
      // desligar vale só para este repositório: `maintenance stop` pararia a de todos
      return on ? git('maintenance', 'start') : git('maintenance', 'unregister');
    default:
      throw new Error(tm('health.err.option'));
  }
}
