// Verificação de atualização (processo principal). Uma única consulta GET à API pública do GitHub, sem enviar
// nenhum dado do usuário nem identificador: só o User-Agent genérico exigido pela API.
import type { UpdateInfo } from '@git-nexus/git-core/pure';
import { SUMS_ASSET, UPDATE_REPO, compareReleases, editionOf, installPlan, pickAsset, type ReleaseAsset, type UpdateChannel } from '../shared/update';

interface GithubRelease {
  tag_name: string;
  html_url: string;
  body?: string | null;
  published_at?: string | null;
  draft?: boolean;
  prerelease?: boolean;
  assets?: ReleaseAsset[];
}

export interface CheckContext {
  current: string;
  platform: string;
  arch: string;
  portable: boolean;
  /** Linux: iniciado a partir de um AppImage (define se dá para atualizar sem sair do app). */
  appImage?: boolean;
  /** A pasta do app é gravável (define se o ZIP portátil pode se atualizar sozinho). */
  writable?: boolean;
  /** Canal, que é a edição em uso (#479): `stable` (padrão) só oferece versões estáveis; `beta`, só betas. */
  channel?: UpdateChannel;
  /** Para testes. */
  fetchImpl?: typeof fetch;
  repo?: string;
}

export async function checkForUpdate(ctx: CheckContext): Promise<UpdateInfo> {
  const repo = ctx.repo ?? process.env.GITNEXUS_UPDATE_REPO ?? UPDATE_REPO;
  const f = ctx.fetchImpl ?? fetch;
  let res: Response;
  try {
    res = await f(`https://api.github.com/repos/${repo}/releases${ctx.channel === 'beta' ? '?per_page=30' : '/latest'}`, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'GitNexus-update-check', 'X-GitHub-Api-Version': '2022-11-28' },
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    return { status: 'unavailable', current: ctx.current, message: 'Sem conexão com o GitHub.' };
  }
  if (res.status === 404) return { status: 'unavailable', current: ctx.current, message: 'Nenhuma release pública encontrada (o repositório pode ser privado).' };
  if (!res.ok) return { status: 'unavailable', current: ctx.current, message: `O GitHub respondeu ${res.status}.` };

  const body = (await res.json()) as GithubRelease | GithubRelease[];
  // Na beta vem a lista: vale a beta mais alta que não é rascunho. Só beta: a estável é outro app, instalado à parte (#479),
  // e o pacote dela não atualiza a beta (instalaria a estável ao lado).
  const rel = Array.isArray(body)
    ? body.filter((r) => !r.draft && r.prerelease && editionOf(r.tag_name) === 'beta' && compareReleases(r.tag_name, r.tag_name) === 0).reduce<GithubRelease | null>((best, r) => (best && (compareReleases(best.tag_name, r.tag_name) ?? 0) >= 0 ? best : r), null)
    : body;
  if (!rel || rel.draft || (rel.prerelease && ctx.channel !== 'beta')) return { status: 'up-to-date', current: ctx.current };
  const cmp = compareReleases(rel.tag_name, ctx.current);
  if (cmp === null) return { status: 'unavailable', current: ctx.current, message: `Versão fora do padrão: ${rel.tag_name}` };
  if (cmp <= 0) return { status: 'up-to-date', current: ctx.current, latest: rel.tag_name.replace(/^v/, '') };

  const asset = pickAsset(rel.assets ?? [], { platform: ctx.platform, arch: ctx.arch, portable: ctx.portable });
  const sums = (rel.assets ?? []).find((a) => a.name === SUMS_ASSET);
  // Só oferece instalar dentro do app quando há hash para conferir; sem o SHA256SUMS.txt cai no download manual.
  const install = sums ? installPlan(asset?.name, { platform: ctx.platform, portable: ctx.portable, appImage: ctx.appImage ?? false, writable: ctx.writable }) : 'manual';
  return {
    status: 'available',
    current: ctx.current,
    latest: rel.tag_name.replace(/^v/, ''),
    url: rel.html_url,
    downloadUrl: asset?.browser_download_url,
    assetName: asset?.name,
    notes: (rel.body ?? '').slice(0, 6000),
    publishedAt: rel.published_at ?? undefined,
    sumsUrl: sums?.browser_download_url,
    install,
  };
}
