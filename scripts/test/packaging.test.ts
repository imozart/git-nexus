import { describe, expect, it } from 'vitest';
// @ts-expect-error módulo .mjs sem tipos
import { buildPackaging, parseSums } from '../lib/packaging.mjs';
// @ts-expect-error módulo .mjs sem tipos
import { FLATPAK, flatpakFiles } from '../lib/flatpak.mjs';

const V = '1.3.0';
const sha = (c: string) => c.repeat(64);
const SUMS = [
  [`GitNexus-${V}-win-x64-setup.exe`, sha('a')],
  [`GitNexus-${V}-win-arm64-setup.exe`, sha('b')],
  [`GitNexus-${V}-win-x64-portable.zip`, sha('c')],
  [`GitNexus-${V}-win-arm64-portable.zip`, sha('d')],
  [`GitNexus-${V}-mac-x64.dmg`, sha('e')],
  [`GitNexus-${V}-mac-arm64.dmg`, sha('f')],
  [`GitNexus-${V}-linux-x64.tar.gz`, sha('1')],
  [`GitNexus-${V}-linux-arm64.tar.gz`, sha('2')],
]
  .map(([n, h]) => `${h}  ${n}`)
  .join('\n');

const gen = () => buildPackaging({ version: V, repo: 'imozart/git-nexus', sumsText: SUMS, date: '2026-11-14', iconSha256: sha('9') }) as Record<string, string>;

describe('parseSums', () => {
  it('lê "<sha>  <arquivo>", com asterisco de modo binário e CRLF', () => {
    const m = parseSums(`${sha('A')} *a.zip\r\n${sha('b')}  b dois.zip\r\nlixo\r\n`);
    expect(m.get('a.zip')).toBe(sha('a')); // minúsculas
    expect(m.get('b dois.zip')).toBe(sha('b'));
    expect(m.size).toBe(2);
  });
});

describe('manifestos', () => {
  it('gera os arquivos esperados', () => {
    expect(Object.keys(gen()).sort()).toEqual([
      'flatpak/flathub.json',
      'flatpak/io.github.imozart.git-nexus.desktop',
      'flatpak/io.github.imozart.git-nexus.metainfo.xml',
      'flatpak/io.github.imozart.git-nexus.yml',
      'homebrew/Casks/gitnexus.rb',
      'scoop/gitnexus.json',
      `winget/manifests/i/Imozart/GitNexus/${V}/Imozart.GitNexus.installer.yaml`,
      `winget/manifests/i/Imozart/GitNexus/${V}/Imozart.GitNexus.locale.pt-BR.yaml`,
      `winget/manifests/i/Imozart/GitNexus/${V}/Imozart.GitNexus.yaml`,
    ]);
  });

  it('winget: instalador por arquitetura com URL e SHA-256 em maiúsculas', () => {
    const f = gen();
    const inst = f[`winget/manifests/i/Imozart/GitNexus/${V}/Imozart.GitNexus.installer.yaml`]!;
    expect(inst).toContain('PackageIdentifier: Imozart.GitNexus');
    expect(inst).toContain(`PackageVersion: ${V}`);
    expect(inst).toContain('InstallerType: nullsoft');
    expect(inst).toContain('Scope: user'); // o instalador é por usuário (sem administrador)
    expect(inst).toContain('ReleaseDate: 2026-11-14');
    expect(inst).toContain(`InstallerUrl: https://github.com/imozart/git-nexus/releases/download/v${V}/GitNexus-${V}-win-x64-setup.exe`);
    expect(inst).toContain(`InstallerSha256: ${sha('A')}`);
    expect(inst).toContain(`InstallerSha256: ${sha('B')}`);
    expect(inst).toContain('ManifestType: installer');
    expect(f[`winget/manifests/i/Imozart/GitNexus/${V}/Imozart.GitNexus.locale.pt-BR.yaml`]).toContain('License: GPL-3.0-only');
  });

  it('scoop: JSON válido com hash por arquitetura, persistência dos dados e autoupdate', () => {
    const j = JSON.parse(gen()['scoop/gitnexus.json']!);
    expect(j.version).toBe(V);
    expect(j.license).toBe('GPL-3.0-only');
    expect(j.architecture['64bit']).toEqual({ url: `https://github.com/imozart/git-nexus/releases/download/v${V}/GitNexus-${V}-win-x64-portable.zip`, hash: sha('c') });
    expect(j.architecture.arm64.hash).toBe(sha('d'));
    expect(j.persist).toBe('GitNexusData');
    expect(j.shortcuts).toEqual([['GitNexus.exe', 'GitNexus']]);
    expect(j.autoupdate.architecture['64bit'].url).toContain('v$version/GitNexus-$version-win-x64-portable.zip');
    expect(j.autoupdate.hash.url).toContain('SHA256SUMS.txt');
  });

  it('homebrew: cask com sha por arquitetura e livecheck', () => {
    const c = gen()['homebrew/Casks/gitnexus.rb']!;
    expect(c).toContain(`version "${V}"`);
    expect(c).toContain(`arm:   "${sha('f')}"`);
    expect(c).toContain(`intel: "${sha('e')}"`);
    expect(c).toContain('GitNexus-#{version}-mac-#{arch}.dmg');
    expect(c).toContain('strategy :github_latest');
    expect(c).toContain('app "GitNexus.app"');
  });

  it('flatpak: git compilado no sandbox, pacotes por arquitetura e metainfo da versão', () => {
    const f = gen();
    const m = f['flatpak/io.github.imozart.git-nexus.yml']!;
    expect(m).toContain('app-id: io.github.imozart.git-nexus');
    expect(m).toContain('base: org.electronjs.Electron2.BaseApp');
    expect(m).toContain('name: git'); // o app chama "git" pelo PATH: sem ele o sandbox não funciona
    expect(m).toMatch(/git-\d+\.\d+\.\d+\.tar\.xz\n\s+sha256: [0-9a-f]{64}/);
    expect(m).toContain(`url: https://github.com/imozart/git-nexus/releases/download/v${V}/GitNexus-${V}-linux-x64.tar.gz`);
    expect(m).toContain(`sha256: ${sha('1')}`);
    expect(m).toContain(`sha256: ${sha('2')}`);
    expect(m).toContain('only-arches: [aarch64]');
    expect(m).toContain('zypak-wrapper');
    expect(m).toContain('--talk-name=org.freedesktop.secrets');
    const x = f['flatpak/io.github.imozart.git-nexus.metainfo.xml']!;
    expect(x).toContain('<id>io.github.imozart.git-nexus</id>');
    expect(x).toContain(`<release version="${V}" date="2026-11-14">`);
    expect(x).toContain('<project_license>GPL-3.0-only</project_license>');
    expect(f['flatpak/io.github.imozart.git-nexus.desktop']).toContain('Exec=gitnexus %U');
    // o que o flatpak-builder-lint exige (#319): <developer> com id, nada de x11 junto do wayland
    expect(x).toMatch(/<developer id="io\.github\.imozart">\s*<name>/);
    expect(x).not.toContain('<developer_name>');
    expect(m).toContain('--socket=fallback-x11');
    expect(m).not.toContain('--socket=x11');
    // ícone vetorial da tag da release, com hash (o PNG do pacote tem 1024 px, acima do máximo do Flatpak)
    expect(m).toContain(`url: https://raw.githubusercontent.com/imozart/git-nexus/v${V}/apps/studio/build/icon.svg\n        sha256: ${sha('9')}`);
    expect(m).toContain('/app/share/icons/hicolor/scalable/apps/');
    expect(() => buildPackaging({ version: V, repo: 'imozart/git-nexus', sumsText: SUMS })).toThrow('ícone');
    // o robô do Flathub atualiza sozinho a cada release (x-checker-data), e o flathub.json liga o merge automático dos PRs dele
    expect(m.match(/x-checker-data:/g)).toHaveLength(4); // git, x64, arm64, ícone
    expect(m).toContain('url: https://api.github.com/repos/imozart/git-nexus/releases/latest');
    expect(m).toContain('select(.name == "GitNexus-" + $version + "-linux-x64.tar.gz")');
    expect(m.match(/is-main-source: true/g)).toHaveLength(1);
    expect(JSON.parse(f['flatpak/flathub.json']!)).toEqual({ 'automerge-flathubbot-prs': true });
  });

  it('o flatpak.yml usa o mesmo runtime e o mesmo ID do manifesto', async () => {
    const { readFileSync } = await import('node:fs');
    const wf = readFileSync(new URL('../../.github/workflows/flatpak.yml', import.meta.url), 'utf8');
    expect(wf).toContain(`FLATPAK_RUNTIME: '${FLATPAK.runtime}'`);
    expect(wf).toContain(`APP_ID: ${FLATPAK.appId}`);
  });

  it('flatpak local (o flatpak.yml): o pacote do app vem do tar.gz ao lado do manifesto, só na arquitetura dele, sem SHA da release', () => {
    const m = flatpakFiles({ version: V, repo: 'imozart/git-nexus', sums: new Map(), date: '2026-11-14', description: 'x', local: { x64: `GitNexus-${V}-linux-x64.tar.gz` } })[
      'flatpak/io.github.imozart.git-nexus.yml'
    ] as string;
    expect(m).toContain(`only-arches: [x86_64]\n        path: GitNexus-${V}-linux-x64.tar.gz\n        dest: gitnexus`);
    expect(m).not.toContain('aarch64');
    expect(m).not.toContain('releases/download');
    expect(m).not.toContain('x-checker-data'); // o robô só vale para o manifesto do Flathub
    expect(m).toMatch(/git-\d+\.\d+\.\d+\.tar\.xz\n\s+sha256: [0-9a-f]{64}/); // o git continua conferido
  });

  it('recusa SHA ausente, versão e repositório inválidos', () => {
    const semMac = SUMS.split('\n').filter((l) => !l.includes('mac-arm64')).join('\n');
    expect(() => buildPackaging({ version: V, repo: 'imozart/git-nexus', sumsText: semMac })).toThrow('mac-arm64.dmg');
    expect(() => buildPackaging({ version: '1.3', repo: 'imozart/git-nexus', sumsText: SUMS })).toThrow('Versão inválida');
    expect(() => buildPackaging({ version: V, repo: 'a b/c', sumsText: SUMS })).toThrow('Repositório inválido');
    expect(() => buildPackaging({ version: V, repo: 'imozart/git-nexus', sumsText: '' })).toThrow('não encontrado');
  });
});
