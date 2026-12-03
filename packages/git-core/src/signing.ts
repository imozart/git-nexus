// Assinatura de commits (GPG, SSH ou X.509): o que o git está configurado para fazer. Assinar mesmo é com o próprio git (`commit -S`); aqui só se
// lê a configuração para a interface mostrar e deixar escolher.
import { mkdtemp, rm } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { tm } from './messages.js';
import { runGit } from './runner.js';
import type { SigningFormat, SigningInfo } from './types/ipc.js';

const FORMATS: readonly SigningFormat[] = ['openpgp', 'ssh', 'x509'];

/** Valor efetivo (local, global ou do sistema) de uma chave do git, ou null se não está definida. */
async function cfg(repoPath: string, key: string, type?: 'bool'): Promise<string | null> {
  const r = await runGit(repoPath, ['config', ...(type ? ['--type=bool'] : []), '--get', key], { check: false });
  const v = r.code === 0 ? r.stdout.trim() : '';
  return v || null;
}

/**
 * Como os commits deste repositório são assinados: `enabled` = `commit.gpgsign` ligado (o git assina todo commit sozinho), o formato
 * (`gpg.format`, padrão openpgp) e a chave (`user.signingkey`, se houver).
 */
export async function getSigningInfo(repoPath: string): Promise<SigningInfo> {
  const [sign, format, key] = await Promise.all([cfg(repoPath, 'commit.gpgsign', 'bool'), cfg(repoPath, 'gpg.format'), cfg(repoPath, 'user.signingkey')]);
  const f = (format ?? 'openpgp').toLowerCase();
  return { enabled: sign === 'true', format: (FORMATS as readonly string[]).includes(f) ? (f as SigningFormat) : 'openpgp', key };
}

/** O gpg ou o ssh-agent pode pedir a frase-senha numa janela própria: dá tempo de a pessoa digitar. */
const TEST_TIMEOUT_MS = 90_000;

/**
 * Assina um commit de prova com a chave e o formato que valem no repositório (ou os globais, sem repositório). Roda num repositório temporário, apagado no fim: nada é
 * gravado no repositório da pessoa e nenhum hook roda (`commit-tree` não chama hooks, e o modelo de repositório fica de fora).
 */
export async function testSigning(repoPath: string | null): Promise<{ ok: boolean; message: string }> {
  const from = repoPath ?? homedir();
  const keys = ['user.name', 'user.email', 'user.signingkey', 'gpg.format'];
  const values = await Promise.all(keys.map((k) => cfg(from, k)));
  const dir = await mkdtemp(join(tmpdir(), 'gitnexus-sign-'));
  try {
    const set = keys.flatMap((k, i) => (values[i] ? ['-c', `${k}=${values[i]}`] : []));
    await runGit(dir, ['init', '-q', '--template=']);
    const tree = (await runGit(dir, ['write-tree'])).stdout.trim();
    const r = await runGit(dir, [...set, 'commit-tree', '-S', '-m', 'GitNexus', tree], { check: false, signal: AbortSignal.timeout(TEST_TIMEOUT_MS) });
    if (r.aborted) return { ok: false, message: tm('signing.test.timeout') };
    if (r.code !== 0) return { ok: false, message: r.stderr.trim() || tm('signing.test.failed') };
    const commit = (await runGit(dir, ['cat-file', 'commit', r.stdout.trim()])).stdout;
    return /^gpgsig/m.test(commit) ? { ok: true, message: tm('signing.test.ok') } : { ok: false, message: tm('signing.test.failed') };
  } finally {
    await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => undefined);
  }
}
