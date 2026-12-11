// Times (#409): os times importados, o time em uso e o que vem deles. Guarda em `teams.json`, na pasta de dados, o texto do arquivo de cada time
// (não só o caminho): o time continua valendo com o arquivo fora do ar, e "atualizar" compara o texto novo com o guardado. Os grupos de Pessoal
// (repo-groups.json) nunca são tocados aqui: trocar de time e voltar não perde nada. Cada time guarda os próprios favoritos.
import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tm, type RepoGroups, type RepositoryMeta, type RepoPolicyInfo, type TeamInfo, type TeamsState } from '@git-nexus/git-core/pure';
import { MAX_TEAM_FILE, TEAM_FILE, matchTeamRepos, parseTeamFile, serializeTeamFile, teamId, teamNameFits, teamRepos, urlFromKey, type ParsedTeam } from '@git-nexus/governance-policy';

interface StoredTeam {
  id: string;
  source: { kind: 'file' | 'folder'; path: string };
  /** O texto do arquivo na última leitura boa. */
  text: string;
  updatedAt: string;
  favorites: string[];
  stale: string | null;
}
interface TeamsData {
  version: 1;
  active: string | null;
  teams: StoredTeam[];
}

export interface TeamDeps {
  dataDir: string;
  loadRepos(): Promise<RepositoryMeta[]>;
  /** Os remotos do repositório como chave `host/dono/projeto`, com o origin primeiro. */
  remotesOf(path: string): Promise<string[]>;
  /** Os grupos de Pessoal, para "Novo time" a partir deles. */
  personalGroups(): Promise<RepoGroups>;
}

const empty = (): TeamsData => ({ version: 1, active: null, teams: [] });
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
/** Um id do catálogo de grupo do time: não colide com os de Pessoal (UUID). */
export const teamGroupId = (team: string, i: number): string => `team:${team}:${i}`;
/** Quanto a lista de remotos de um repositório vale sem perguntar de novo ao Git. */
const REMOTES_TTL = 20_000;

export function createTeams(deps: TeamDeps) {
  const file = join(deps.dataDir, 'teams.json');
  let cache: { data: TeamsData; newer: boolean } | null = null;
  const parsedCache = new Map<string, ParsedTeam>();
  const remotesCache = new Map<string, { at: number; remotes: string[] }>();

  let queue: Promise<unknown> = Promise.resolve();
  function serial<T>(fn: () => Promise<T>): Promise<T> {
    const next = queue.then(fn, fn);
    queue = next.catch(() => undefined);
    return next;
  }

  function parsed(text: string): ParsedTeam {
    let p = parsedCache.get(text);
    if (!p) {
      if (parsedCache.size > 50) parsedCache.clear();
      p = parseTeamFile(text);
      parsedCache.set(text, p);
    }
    return p;
  }

  async function load(): Promise<{ data: TeamsData; newer: boolean }> {
    if (cache) return cache;
    let raw: unknown = null;
    try {
      raw = JSON.parse(await readFile(file, 'utf8'));
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') await rename(file, `${file}.bad`).catch(() => undefined); // estragado: guarda a cópia e recomeça
    }
    if (isObj(raw) && typeof raw.version === 'number' && raw.version > 1) return (cache = { data: empty(), newer: true });
    const data = empty();
    if (isObj(raw) && Array.isArray(raw.teams)) {
      for (const t of raw.teams as Partial<StoredTeam>[]) {
        if (!isObj(t) || typeof t.id !== 'string' || typeof t.text !== 'string' || !isObj(t.source) || typeof t.source.path !== 'string') continue;
        if (!parsed(t.text).team || data.teams.some((x) => x.id === t.id)) continue;
        data.teams.push({
          id: t.id,
          source: { kind: t.source.kind === 'folder' ? 'folder' : 'file', path: t.source.path },
          text: t.text,
          updatedAt: typeof t.updatedAt === 'string' ? t.updatedAt : new Date(0).toISOString(),
          favorites: Array.isArray(t.favorites) ? t.favorites.filter((x): x is string => typeof x === 'string').slice(0, 2000) : [],
          stale: typeof t.stale === 'string' ? t.stale : null,
        });
      }
      data.active = typeof raw.active === 'string' && data.teams.some((t) => t.id === raw.active) ? raw.active : null;
    }
    return (cache = { data, newer: false });
  }

  async function save(data: TeamsData): Promise<void> {
    await mkdir(deps.dataDir, { recursive: true });
    const tmp = `${file}.tmp`;
    await writeFile(tmp, JSON.stringify(data, null, 2), 'utf8');
    await rename(tmp, file);
    cache = { data, newer: false };
  }

  /** Muda e grava; recusa se os times foram gravados por uma versão mais nova (gravar por cima perderia o que ela guardou). */
  const change = <T>(fn: (d: TeamsData) => Promise<T> | T): Promise<T> =>
    serial(async () => {
      const { data, newer } = await load();
      if (newer) throw new Error(tm('team.err.newerStore'));
      const copy: TeamsData = structuredClone(data);
      const out = await fn(copy);
      await save(copy);
      return out;
    });

  /** Onde está o arquivo: o próprio caminho, ou a pasta com o arquivo na raiz. */
  const fileOf = (src: StoredTeam['source']): string => (src.kind === 'folder' ? join(src.path, TEAM_FILE) : src.path);

  async function readSource(src: StoredTeam['source']): Promise<string> {
    const path = fileOf(src);
    try {
      const st = await stat(path);
      if (st.size > MAX_TEAM_FILE) throw new Error(tm('team.err.tooBig', { max: '1 MB' }));
      return await readFile(path, 'utf8');
    } catch (e) {
      const code = (e as NodeJS.ErrnoException).code;
      if (code === 'ENOENT' || code === 'ENOTDIR') throw new Error(tm('team.err.noFile', { file: TEAM_FILE, path: src.kind === 'folder' ? src.path : path }));
      if (code) throw new Error(tm('team.err.read', { path, error: (e as Error).message }));
      throw e;
    }
  }

  async function remotes(path: string): Promise<string[]> {
    const hit = remotesCache.get(path);
    if (hit && Date.now() - hit.at < REMOTES_TTL) return hit.remotes;
    const list = await deps.remotesOf(path).catch(() => []);
    remotesCache.set(path, { at: Date.now(), remotes: list });
    return list;
  }

  /** O catálogo com os remotos de cada um, o mais usado primeiro (vários clones do mesmo remoto: vale o que a pessoa abre). */
  async function locals(): Promise<{ id: string; path: string; remotes: string[] }[]> {
    const repos = [...(await deps.loadRepos())].sort((a, b) => (b.lastOpenedAt ?? 0) - (a.lastOpenedAt ?? 0));
    const out: { id: string; path: string; remotes: string[] }[] = new Array(repos.length);
    let i = 0;
    await Promise.all(
      Array.from({ length: Math.min(6, repos.length) }, async () => {
        while (i < repos.length) {
          const at = i++;
          const r = repos[at]!;
          out[at] = { id: r.id, path: r.path, remotes: await remotes(r.path) };
        }
      }),
    );
    return out;
  }

  function info(t: StoredTeam, here: readonly { id: string; remotes: readonly string[] }[]): TeamInfo {
    const p = parsed(t.text);
    const team = p.team!;
    const match = matchTeamRepos(team, here);
    return {
      id: t.id,
      name: team.name,
      description: team.description,
      source: t.source,
      updatedAt: t.updatedAt,
      groups: team.groups.map((g) => ({ name: g.name, repos: g.repos.map((r) => ({ name: r.name, url: r.url, key: r.key, repoId: match.get(r.key) ?? null })) })),
      policy: { commit: p.policy.commit, secrets: p.policy.secrets, branches: p.policy.branches, lockfiles: p.policy.lockfiles },
      accounts: team.accounts,
      people: team.people,
      problems: p.problems,
      stale: t.stale,
    };
  }

  async function state(): Promise<TeamsState> {
    const { data } = await load();
    if (!data.teams.length) return { active: null, teams: [] };
    const here = await locals();
    return { active: data.active, teams: data.teams.map((t) => info(t, here)) };
  }

  return {
    state: () => serial(state),

    /** Entra no time: importa (ou relê, se já estava na lista) e passa a usá-lo. */
    importTeam: async (input: string) => {
      const path = resolve(String(input ?? '').trim());
      const isDir = await stat(path).then((s) => s.isDirectory(), () => false);
      const source: StoredTeam['source'] = { kind: isDir ? 'folder' : 'file', path };
      const text = await readSource(source);
      const p = parsed(text);
      if (!p.team) throw new Error(p.fatal.join('\n'));
      const id = await change((d) => {
        const same = d.teams.find((t) => t.source.path.toLowerCase() === path.toLowerCase());
        let id = same?.id ?? teamId(p.team!.name);
        for (let n = 2; !same && d.teams.some((t) => t.id === id); n++) id = `${teamId(p.team!.name)}-${n}`;
        const entry: StoredTeam = { id, source, text, updatedAt: new Date().toISOString(), favorites: same?.favorites ?? [], stale: null };
        if (same) d.teams[d.teams.indexOf(same)] = entry;
        else d.teams.push(entry);
        d.active = id;
        return id;
      });
      return { ...(await serial(state)), imported: id };
    },

    refreshTeams: async () => {
      const { data } = await serial(load);
      const reads = await Promise.all(data.teams.map((t) => readSource(t.source).then((text) => ({ text }), (e: Error) => ({ error: e.message }))));
      const changed = await change((d) => {
        const names: string[] = [];
        d.teams.forEach((t) => {
          const r = reads[data.teams.findIndex((x) => x.id === t.id)];
          if (!r) return;
          if ('error' in r) return void (t.stale = r.error);
          const p = parsed(r.text);
          if (!p.team) return void (t.stale = p.fatal.join('\n'));
          t.stale = null;
          if (r.text === t.text) return;
          t.text = r.text;
          t.updatedAt = new Date().toISOString();
          names.push(p.team.name);
        });
        return names;
      });
      return { ...(await serial(state)), changed };
    },

    setActive: async (id: string | null) => {
      await change((d) => {
        if (id !== null && !d.teams.some((t) => t.id === id)) throw new Error(tm('team.err.unknown'));
        d.active = id;
      });
      return serial(state);
    },

    remove: async (id: string) => {
      await change((d) => {
        d.teams = d.teams.filter((t) => t.id !== id);
        if (d.active === id) d.active = null;
      });
      return serial(state);
    },

    /** Grava o arquivo do time na pasta (nunca por cima de um que existe). */
    exportTeam: async (id: string | null, dir: string, name?: string): Promise<{ path: string }> => {
      const target = join(resolve(String(dir ?? '')), TEAM_FILE);
      if (await stat(target).then(() => true, () => false)) throw new Error(tm('team.err.exists', { file: TEAM_FILE, path: resolve(String(dir)) }));
      let text: string;
      if (id !== null) {
        const t = (await serial(load)).data.teams.find((x) => x.id === id);
        if (!t) throw new Error(tm('team.err.unknown'));
        text = t.text; // o texto como veio: nada do que o time escreveu se perde
      } else {
        const n = String(name ?? '').trim();
        if (!teamNameFits(n)) throw new Error(n ? tm('team.err.nameLong', { max: 60 }) : tm('team.err.name'));
        const groups = await deps.personalGroups();
        const here = new Map((await locals()).map((l) => [l.id, l]));
        const repos = new Map((await deps.loadRepos()).map((r) => [r.id, r]));
        text = serializeTeamFile({
          name: n,
          description: '',
          groups: groups.groups.map((g) => ({
            name: g.name,
            // sem remoto não há como outra pessoa clonar: fica de fora
            repos: g.repoIds.flatMap((rid) => {
              const key = here.get(rid)?.remotes[0];
              return key ? [{ name: repos.get(rid)?.name ?? key.split('/').pop()!, url: urlFromKey(key), key }] : [];
            }),
          })),
          policy: {},
          accounts: [],
          people: [],
        });
      }
      const p = parsed(text);
      if (!p.team) throw new Error(p.fatal.join('\n')); // nunca grava um arquivo que o próprio app recusaria
      await mkdir(resolve(String(dir)), { recursive: true });
      await writeFile(target, text, { encoding: 'utf8', flag: 'wx' });
      return { path: target };
    },

    /** Os grupos do time em uso, no formato dos grupos de Pessoal; null: Pessoal. */
    activeGroups: async (): Promise<(RepoGroups & { team: string }) | null> => {
      const { data } = await serial(load);
      const t = data.teams.find((x) => x.id === data.active);
      if (!t) return null;
      const here = await locals();
      const i = info(t, here);
      const ids = new Set(here.map((l) => l.id));
      return {
        version: 1,
        team: i.name,
        favorites: t.favorites.filter((f) => ids.has(f)),
        groups: i.groups.map((g, gi) => ({ id: teamGroupId(t.id, gi), name: g.name, repoIds: [...new Set(g.repos.flatMap((r) => (r.repoId ? [r.repoId] : [])))] })),
      };
    },

    /** Favorito no time em uso. Devolve false se o time em uso é Pessoal (quem chama grava nos grupos de Pessoal). */
    favorite: async (repoId: string, on: boolean): Promise<boolean> => {
      if (!(await serial(load)).data.active) return false;
      return change((d) => {
        const t = d.teams.find((x) => x.id === d.active);
        if (!t) return false;
        t.favorites = on ? [...new Set([...t.favorites, repoId])] : t.favorites.filter((f) => f !== repoId);
        return true;
      });
    },

    /**
     * A política do time para um repositório sem `.gitnexus.json`: a do time em uso, se o repositório é dele; senão a do primeiro time que o tem.
     * Null: o repositório não é de nenhum time.
     */
    policyFor: async (repoPath: string): Promise<Pick<RepoPolicyInfo, 'commit' | 'secrets' | 'branches' | 'lockfiles' | 'team'> | null> => {
      const { data } = await load();
      if (!data.teams.length) return null;
      const mine = await remotes(repoPath);
      if (!mine.length) return null;
      const order = [...data.teams].sort((a, b) => Number(b.id === data.active) - Number(a.id === data.active));
      for (const t of order) {
        const p = parsed(t.text);
        if (!p.team || !teamRepos(p.team).some((r) => mine.includes(r.key))) continue;
        return { commit: p.policy.commit, secrets: p.policy.secrets, branches: p.policy.branches, lockfiles: p.policy.lockfiles, team: p.team.name };
      }
      return null;
    },
  };
}
export type Teams = ReturnType<typeof createTeams>;
