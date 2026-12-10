// Confiança por repositório para regenerar lockfiles (issue #304): na primeira vez em cada repositório (e para cada gerenciador), o app pergunta antes de
// rodar o comando. Fica no localStorage deste computador; não é preferência (não entra na exportação).
const KEY = 'gitnexus.lockfileTrust';
const MAX = 200;

const read = (): string[] => {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
};

const entry = (repoId: string, bin: string) => `${repoId}\n${bin}`;

/** A pessoa já confirmou rodar este gerenciador neste repositório? */
export const isTrusted = (repoId: string, bin: string): boolean => read().includes(entry(repoId, bin));

/** Lembra a confirmação (os mais recentes ficam). */
export function trust(repoId: string, bin: string): void {
  const list = read().filter((x) => x !== entry(repoId, bin));
  list.push(entry(repoId, bin));
  localStorage.setItem(KEY, JSON.stringify(list.slice(-MAX)));
}
