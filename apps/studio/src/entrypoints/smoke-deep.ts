// Teste de fumaça completo (GITNEXUS_SMOKE=1 e GITNEXUS_SMOKE_DEEP=1; usado pelo flatpak.yml, #319): depois de a interface responder, confere o que
// um pacote com sandbox costuma quebrar. São três coisas: o `git` que o app usa existe e roda, faz um commit num repositório temporário, e um token
// guardado no cofre do app (o mesmo SecureTokenStore das contas) volta igual, cifrado de verdade (no Linux, nunca o `basic_text`).
// As dependências vêm de fora: o teste de unidade roda sem Electron, sem git e sem cofre.
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const smokeDeepEnabled = (env: NodeJS.ProcessEnv = process.env): boolean => env.GITNEXUS_SMOKE_DEEP === '1';

/** O cofre como o app o usa (SecureTokenStore). */
export interface SmokeTokenStore {
  setToken(host: string, token: string): Promise<void>;
  getToken(host: string): Promise<string | undefined>;
  removeToken(host: string): Promise<void>;
}

export interface SmokeDeepDeps {
  /** Roda o git que o app usa (`stdout`; rejeita se sair com erro). */
  git: (cwd: string, args: string[]) => Promise<string>;
  /** Um cofre que grava em `file` (dois cofres no mesmo arquivo: o segundo prova que o token foi gravado, e não só lembrado). */
  store: (file: string) => SmokeTokenStore;
  /** Há criptografia do sistema (safeStorage.isEncryptionAvailable). */
  encrypted: () => boolean;
  /** O cofre do sistema em uso (Linux: `gnome_libsecret`, `kwallet`…; `basic_text` = sem criptografia de verdade). */
  backend: () => string;
}

const reason = (e: unknown) => (e instanceof Error ? e.message : String(e)).split('\n')[0];

/** `''` se tudo passou; senão, o motivo. Imprime a versão do git e o cofre em uso. */
export async function smokeDeep(d: SmokeDeepDeps, log: (m: string) => void = console.log): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'gitnexus-smoke-'));
  try {
    let version: string;
    try {
      version = (await d.git(dir, ['--version'])).trim();
    } catch (e) {
      return `o git não roda: ${reason(e)}`;
    }
    try {
      const who = ['-c', 'user.name=GitNexus', '-c', 'user.email=smoke@example.com', '-c', 'commit.gpgsign=false'];
      const repo = join(dir, 'repo');
      await d.git(dir, ['init', '-q', '-b', 'main', repo]);
      await writeFile(join(repo, 'a.txt'), 'ok\n');
      await d.git(repo, ['add', 'a.txt']);
      await d.git(repo, [...who, 'commit', '-q', '-m', 'smoke']);
      const count = (await d.git(repo, ['rev-list', '--count', 'HEAD'])).trim();
      if (count !== '1') return `o commit não apareceu (rev-list deu ${count || 'nada'})`;
    } catch (e) {
      return `o git falhou no repositório temporário: ${reason(e)}`;
    }
    if (!d.encrypted()) return 'o cofre do sistema não está disponível (safeStorage sem criptografia)';
    const backend = d.backend();
    if (backend === 'basic_text') return 'o cofre do sistema caiu no basic_text (sem criptografia de verdade)';
    const file = join(dir, 'hosting.json');
    const secret = `gn-smoke-${Date.now().toString(36)}`;
    const host = 'smoke.invalid';
    await d.store(file).setToken(host, secret);
    const raw = await readFile(file, 'utf8').catch(() => '');
    if (!raw) return 'o token não foi gravado no arquivo do cofre';
    if (raw.includes(secret)) return 'o token foi gravado sem criptografia';
    const back = await d.store(file).getToken(host);
    if (back !== secret) return 'o token gravado não voltou igual';
    await d.store(file).removeToken(host);
    log(`[smoke] ${version}; cofre: ${backend}`);
    return '';
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}
