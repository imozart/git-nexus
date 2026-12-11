// Arquivo do time (#409): `.gitnexus-time.json`. Diz o nome do time, os grupos de repositórios (com o endereço para clonar), a política (o mesmo
// formato do `.gitnexus.json`, padrão para os repositórios do time que não têm arquivo próprio), as contas esperadas (só o servidor) e as pessoas.
// Aqui só a leitura, a validação e a montagem, sem disco nem Git. Nunca lança: o que é grave vai em `fatal` (o arquivo é recusado), o que dá para
// ignorar vai em `problems` (o resto do arquivo vale). Token, senha ou endereço com usuário e senha é sempre grave: o arquivo é feito para ser
// versionado e passado adiante.
import { cutName, nameLength, remoteKey, tm } from '@git-nexus/git-core/pure';
import { parseRepoConfig, type ParsedRepoConfig } from './index.js';

export const TEAM_FILE = '.gitnexus-time.json';
export const TEAM_FILE_VERSION = 1;
/** 1 MB: um time com 2000 repositórios ainda cabe com folga. */
export const MAX_TEAM_FILE = 1_000_000;
export const MAX_TEAM_NAME = 60;
export const MAX_TEAM_DESCRIPTION = 300;
export const MAX_TEAM_GROUPS = 50;
export const MAX_TEAM_GROUP_REPOS = 500;
export const MAX_TEAM_REPOS = 2000;
export const MAX_TEAM_ACCOUNTS = 20;
export const MAX_TEAM_PEOPLE = 200;
const MAX_URL = 500;
const MAX_PERSON = 80;
const MAX_ROLE = 40;
const MAX_ORG = 100;

export type TeamProvider = 'github' | 'gitlab';

export interface TeamRepo {
  name: string;
  /** O endereço como está no arquivo (https, ssh ou scp), para clonar. */
  url: string;
  /** `host/dono/projeto`: o mesmo para https e ssh; é por ele que o repositório daqui casa com o do time. */
  key: string;
}
export interface TeamGroup {
  name: string;
  repos: TeamRepo[];
}
export interface TeamAccount {
  /** Só o servidor (`github.com`, `gitlab.empresa.com.br`): o token fica no app de cada pessoa, nunca no arquivo. */
  host: string;
  provider: TeamProvider | null;
  /** Organização ou grupo no servidor, só para mostrar. */
  org: string;
}
export interface TeamPerson {
  name: string;
  role: string;
}
export interface TeamFile {
  app: 'gitnexus';
  kind: 'team';
  version: number;
  name: string;
  description: string;
  groups: TeamGroup[];
  /** A política como está no arquivo (só os campos que o `.gitnexus.json` aceita, já conferidos). */
  policy: Record<string, unknown>;
  accounts: TeamAccount[];
  people: TeamPerson[];
}
export interface ParsedTeam {
  /** `null` quando há algo grave (`fatal` não vazio). */
  team: TeamFile | null;
  /** A política lida, pronta para usar nos commits. */
  policy: ParsedRepoConfig;
  /** Partes ignoradas, com o motivo: o resto do arquivo vale. */
  problems: string[];
  /** Motivos para recusar o arquivo inteiro. */
  fatal: string[];
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : '');

/** Nomes de campo que só servem para guardar credencial. `secrets` (a configuração da verificação de segredos) não está aqui. */
const SECRET_KEY = /^(?:token|access[_-]?token|auth[_-]?token|private[_-]?token|password|passwd|pass|senha|secret|client[_-]?secret|api[_-]?key|private[_-]?key|credentials?|pat)$/i;
/** Formatos de token conhecidos (GitHub, GitLab, Bitbucket, Azure e chave privada), em qualquer texto do arquivo. */
const SECRET_VALUE = /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|glpat-[A-Za-z0-9_-]{16,}|ATBB[A-Za-z0-9]{20,})|-----BEGIN [A-Z ]*PRIVATE KEY-----/;

/** Procura credencial no arquivo inteiro: um campo com nome de credencial ou um texto com cara de token. */
function findSecrets(v: unknown, path: string, out: string[], depth = 0): void {
  if (depth > 12 || out.length >= 5) return;
  if (typeof v === 'string') {
    if (SECRET_VALUE.test(v)) out.push(tm('team.err.tokenValue', { where: path || '/' }));
    return;
  }
  if (Array.isArray(v)) {
    v.forEach((x, i) => findSecrets(x, `${path}[${i}]`, out, depth + 1));
    return;
  }
  if (!isObj(v)) return;
  for (const [k, x] of Object.entries(v)) {
    const at = path ? `${path}.${k}` : k;
    if (SECRET_KEY.test(k)) out.push(tm('team.err.secretField', { where: at }));
    else findSecrets(x, at, out, depth + 1);
  }
}

/**
 * Confere o endereço de um repositório. https com usuário ou senha é grave (o token iria junto); o usuário do ssh (`git@`) é normal.
 * Pasta local e endereço que não leva a um repositório são ignorados.
 */
function checkUrl(raw: string): { url: string; key: string } | { fatal: string } | { problem: string } {
  const url = raw.trim();
  if (!url) return { problem: tm('team.err.urlMissing') };
  if (url.length > MAX_URL) return { problem: tm('team.err.urlLong', { max: MAX_URL }) };
  if (/^https?:\/\/[^/@\s]*@/i.test(url)) return { fatal: tm('team.err.urlCredentials', { url: url.replace(/\/\/[^/@\s]*@/, '//***@') }) };
  const key = remoteKey(url);
  if (!key) return { problem: tm('team.err.urlInvalid', { url }) };
  return { url, key };
}

const HOST = /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*(?::\d{1,5})?$/i;

/** Um id curto e estável a partir do nome: minúsculas, sem acento, só letras, números e hífen. */
export function teamId(name: string): string {
  const id = name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-') // cada sequência vira um hífen só: as pontas abaixo têm no máximo um (regex linear)
    .replace(/^-|-$/g, '')
    .slice(0, 40)
    .replace(/-$/, '');
  return id || 'time';
}

/** Lê e confere o texto de um `.gitnexus-time.json`. */
export function parseTeamFile(text: string): ParsedTeam {
  const out: ParsedTeam = { team: null, policy: parseRepoConfig('{}'), problems: [], fatal: [] };
  if (text.length > MAX_TEAM_FILE) {
    out.fatal.push(tm('team.err.tooBig', { max: '1 MB' }));
    return out;
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text.replace(/^﻿/, ''));
  } catch (e) {
    out.fatal.push(tm('team.err.json', { error: (e as Error).message }));
    return out;
  }
  if (!isObj(raw) || raw.app !== 'gitnexus' || raw.kind !== 'team') {
    out.fatal.push(tm('team.err.notTeamFile', { file: TEAM_FILE }));
    return out;
  }
  if (typeof raw.version !== 'number' || !Number.isInteger(raw.version) || raw.version < 1) out.fatal.push(tm('team.err.version'));
  else if (raw.version > TEAM_FILE_VERSION) out.fatal.push(tm('team.err.newer'));
  findSecrets(raw, '', out.fatal);

  const name = str(raw.name);
  if (!name) out.fatal.push(tm('team.err.name'));
  else if (nameLength(name) > MAX_TEAM_NAME) out.problems.push(tm('team.err.nameLong', { max: MAX_TEAM_NAME }));
  const description = str(raw.description);
  if (description.length > MAX_TEAM_DESCRIPTION) out.problems.push(tm('team.err.descriptionLong', { max: MAX_TEAM_DESCRIPTION }));

  // grupos e repositórios
  const groups: TeamGroup[] = [];
  let total = 0;
  if (raw.groups !== undefined && !Array.isArray(raw.groups)) out.problems.push(tm('team.err.groupsList'));
  const rawGroups = Array.isArray(raw.groups) ? raw.groups : [];
  if (rawGroups.length > MAX_TEAM_GROUPS) out.problems.push(tm('team.err.groupsMany', { max: MAX_TEAM_GROUPS }));
  const seenGroups = new Set<string>();
  rawGroups.slice(0, MAX_TEAM_GROUPS).forEach((g, gi) => {
    const where = tm('team.where.group', { n: gi + 1 });
    if (!isObj(g)) return void out.problems.push(`${where}: ${tm('team.err.groupObject')}`);
    const gname = cutName(str(g.name)).trim();
    if (!gname) return void out.problems.push(`${where}: ${tm('team.err.groupName')}`);
    if (seenGroups.has(gname.toLowerCase())) return void out.problems.push(tm('team.err.groupRepeated', { name: gname }));
    seenGroups.add(gname.toLowerCase());
    const repos: TeamRepo[] = [];
    const rawRepos = Array.isArray(g.repos) ? g.repos : [];
    if (g.repos !== undefined && !Array.isArray(g.repos)) out.problems.push(tm('team.err.reposList', { group: gname }));
    if (rawRepos.length > MAX_TEAM_GROUP_REPOS) out.problems.push(tm('team.err.reposMany', { group: gname, max: MAX_TEAM_GROUP_REPOS }));
    const seen = new Set<string>();
    rawRepos.slice(0, MAX_TEAM_GROUP_REPOS).forEach((r, ri) => {
      const at = tm('team.where.repo', { group: gname, n: ri + 1 });
      // um endereço sozinho também vale: "repos": ["git@github.com:org/api.git"]
      const rawUrl = typeof r === 'string' ? r : isObj(r) ? r.url : undefined;
      if (typeof rawUrl !== 'string') return void out.problems.push(`${at}: ${tm('team.err.urlMissing')}`);
      const u = checkUrl(rawUrl);
      if ('fatal' in u) return void out.fatal.push(`${at}: ${u.fatal}`);
      if ('problem' in u) return void out.problems.push(`${at}: ${u.problem}`);
      if (seen.has(u.key)) return;
      seen.add(u.key);
      if (total >= MAX_TEAM_REPOS) return void (total === MAX_TEAM_REPOS && (total++, out.problems.push(tm('team.err.reposTotal', { max: MAX_TEAM_REPOS }))));
      total++;
      const rname = cutName(str(isObj(r) ? r.name : '') || u.key.split('/').pop() || '?', 100).trim();
      repos.push({ name: rname, url: u.url, key: u.key });
    });
    groups.push({ name: gname, repos });
  });

  // política: o mesmo formato do .gitnexus.json
  let policy: Record<string, unknown> = {};
  if (raw.policy !== undefined) {
    if (!isObj(raw.policy)) out.problems.push(tm('team.err.policyObject'));
    else {
      out.policy = parseRepoConfig(JSON.stringify(raw.policy));
      for (const e of out.policy.errors) out.problems.push(`${tm('team.where.policy')}: ${e}`);
      policy = Object.fromEntries(Object.entries(raw.policy).filter(([k]) => ['commit', 'secrets', 'branches', 'lockfiles'].includes(k)));
    }
  }

  // contas esperadas: só o servidor
  const accounts: TeamAccount[] = [];
  if (raw.accounts !== undefined && !Array.isArray(raw.accounts)) out.problems.push(tm('team.err.accountsList'));
  const rawAccounts = Array.isArray(raw.accounts) ? raw.accounts : [];
  if (rawAccounts.length > MAX_TEAM_ACCOUNTS) out.problems.push(tm('team.err.accountsMany', { max: MAX_TEAM_ACCOUNTS }));
  const seenHosts = new Set<string>();
  rawAccounts.slice(0, MAX_TEAM_ACCOUNTS).forEach((a, ai) => {
    const where = tm('team.where.account', { n: ai + 1 });
    const host = str(typeof a === 'string' ? a : isObj(a) ? a.host : '').toLowerCase();
    if (!HOST.test(host)) return void out.problems.push(`${where}: ${tm('team.err.host', { host: host || '""' })}`);
    const prov = isObj(a) ? a.provider : undefined;
    if (prov !== undefined && prov !== 'github' && prov !== 'gitlab') out.problems.push(`${where}: ${tm('team.err.provider')}`);
    if (seenHosts.has(host)) return;
    seenHosts.add(host);
    const provider: TeamProvider | null = prov === 'github' || prov === 'gitlab' ? prov : /(^|\.)github\./.test(host) ? 'github' : /(^|\.)gitlab\./.test(host) ? 'gitlab' : null;
    accounts.push({ host, provider, org: str(isObj(a) ? a.org : '').slice(0, MAX_ORG) });
  });

  // pessoas: nome e papel, sem e-mail
  const people: TeamPerson[] = [];
  if (raw.people !== undefined && !Array.isArray(raw.people)) out.problems.push(tm('team.err.peopleList'));
  const rawPeople = Array.isArray(raw.people) ? raw.people : [];
  if (rawPeople.length > MAX_TEAM_PEOPLE) out.problems.push(tm('team.err.peopleMany', { max: MAX_TEAM_PEOPLE }));
  rawPeople.slice(0, MAX_TEAM_PEOPLE).forEach((p, pi) => {
    const pname = cutName(str(typeof p === 'string' ? p : isObj(p) ? p.name : ''), MAX_PERSON).trim();
    if (!pname) return void out.problems.push(`${tm('team.where.person', { n: pi + 1 })}: ${tm('team.err.personName')}`);
    people.push({ name: pname, role: cutName(str(isObj(p) ? p.role : ''), MAX_ROLE).trim() });
  });

  for (const k of Object.keys(raw)) if (!['app', 'kind', 'version', 'name', 'description', 'groups', 'policy', 'accounts', 'people', '$schema'].includes(k)) out.problems.push(tm('team.err.unknownField', { field: k }));

  if (!out.fatal.length)
    out.team = { app: 'gitnexus', kind: 'team', version: TEAM_FILE_VERSION, name: cutName(name, MAX_TEAM_NAME).trim(), description: description.slice(0, MAX_TEAM_DESCRIPTION), groups, policy, accounts, people };
  return out;
}

/** Monta o arquivo do time (para "Novo time" e "Exportar configuração"), na ordem em que é bom de ler e de revisar num PR. */
export function serializeTeamFile(team: Omit<TeamFile, 'app' | 'kind' | 'version'>): string {
  const body = {
    app: 'gitnexus',
    kind: 'team',
    version: TEAM_FILE_VERSION,
    name: team.name,
    ...(team.description ? { description: team.description } : {}),
    groups: team.groups.map((g) => ({ name: g.name, repos: g.repos.map((r) => ({ name: r.name, url: r.url })) })),
    ...(Object.keys(team.policy).length ? { policy: team.policy } : {}),
    ...(team.accounts.length ? { accounts: team.accounts.map((a) => ({ host: a.host, ...(a.provider ? { provider: a.provider } : {}), ...(a.org ? { org: a.org } : {}) })) } : {}),
    ...(team.people.length ? { people: team.people.map((p) => ({ name: p.name, ...(p.role ? { role: p.role } : {}) })) } : {}),
  };
  return JSON.stringify(body, null, 2) + '\n';
}

/** Os repositórios do time, sem repetir (um repositório pode estar em mais de um grupo). */
export function teamRepos(team: Pick<TeamFile, 'groups'>): TeamRepo[] {
  const seen = new Map<string, TeamRepo>();
  for (const g of team.groups) for (const r of g.repos) if (!seen.has(r.key)) seen.set(r.key, r);
  return [...seen.values()];
}

/**
 * Qual repositório daqui é cada um do time: o que tem o endereço como `origin` e, se não houver, o que tem o endereço em outro remoto.
 * Vários clones do mesmo remoto: vale o primeiro da lista (quem chama põe o mais usado primeiro). `locals[].remotes` vem com o origin primeiro.
 */
export function matchTeamRepos(team: Pick<TeamFile, 'groups'>, locals: readonly { id: string; remotes: readonly string[] }[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const r of teamRepos(team)) {
    const hit = locals.find((l) => l.remotes[0] === r.key) ?? locals.find((l) => l.remotes.includes(r.key));
    if (hit) out.set(r.key, hit.id);
  }
  return out;
}

/** O endereço para clonar a partir da chave `host/dono/projeto` (quando a pessoa exporta os próprios grupos e só há a chave). */
export const urlFromKey = (key: string): string => `https://${key}.git`;

/** O nome do time cabe no limite (o que a tela usa para avisar antes de criar). */
export const teamNameFits = (name: string): boolean => !!name.trim() && nameLength(name.trim()) <= MAX_TEAM_NAME;
