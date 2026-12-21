// Manifesto do Flatpak de uma release, para o teste da CI e o .flatpak de cada versão (flatpak.yml). Função pura: devolve { caminho: conteúdo }.
// NÃO é o manifesto enviado ao Flathub: a política de IA deles exige que esse seja escrito à mão (docs/PACKAGING.md, "Envio ao Flathub").
// O app executa o `git` do sistema e dentro do sandbox do Flatpak ele não existe; por isso o manifesto compila o próprio git
// como um módulo (em /app/bin, que já está no PATH do Flatpak). Veja docs/PACKAGING.md.
// `local` (só o flatpak.yml, #319): o pacote do app vem de um tar.gz ao lado do manifesto (o do PR), e não da release publicada.

export const FLATPAK = {
  // ID ligado ao GitHub (o Flathub confere o dono pela conta imozart; um domínio próprio exigiria provar o controle dele)
  appId: 'io.github.imozart.git-nexus',
  runtime: '26.08',
  // git compilado dentro do Flatpak (hash da lista assinada https://mirrors.edge.kernel.org/pub/software/scm/git/sha256sums.asc)
  git: { version: '2.56.1', sha256: 'f0b0bf89264b9bd2e1c640363e7529643989da76281600473c50745cd34a607f' },
};

const need = (sums, name) => {
  const sha = sums.get(name);
  if (!sha) throw new Error(`SHA-256 de ${name} não encontrado no SHA256SUMS.txt.`);
  return sha;
};

/** O ícone do app (vetorial: o Flatpak recusa PNG acima de 512 px, e o do pacote tem 1024). */
export const ICON_SVG = 'apps/studio/build/icon.svg';

export function flatpakFiles({ version, repo, sums, date, description, local, iconSha256 }) {
  if (!local && !/^[0-9a-f]{64}$/.test(iconSha256 ?? '')) throw new Error(`SHA-256 do ícone (${ICON_SVG}) ausente.`);
  const tgz = (arch) => `GitNexus-${version}-linux-${arch}.tar.gz`;
  const dl = (file) => `https://github.com/${repo}/releases/download/v${version}/${file}`;
  const id = FLATPAK.appId;
  const arches = { x64: 'x86_64', arm64: 'aarch64' };
  // x-checker-data: o robô do Flathub (flatpak-external-data-checker) acha a release nova pela API do GitHub e abre sozinho o PR que troca o url e o
  // sha256 no repositório do app no Flathub; o x64 é a fonte principal (atualiza a versão e o <release> do metainfo). Com o flathub.json, o PR
  // é mergeado sozinho quando a construção dele passa. Assim cada release chega ao Flathub sem ninguém mexer (docs/PACKAGING.md).
  const api = `https://api.github.com/repos/${repo}/releases/latest`;
  // o git novo do kernel.org também chega por PR do robô (se a construção quebrar, o PR não é mergeado)
  const gitChecker =
    '\n        x-checker-data:\n          type: html\n          url: https://mirrors.edge.kernel.org/pub/software/scm/git/\n' +
    '          version-pattern: git-(\\d+\\.\\d+\\.\\d+)\\.tar\\.xz\n          url-template: https://mirrors.edge.kernel.org/pub/software/scm/git/git-$version.tar.xz';
  const checker = (arch) =>
    `        x-checker-data:\n          type: json\n          url: ${api}\n          version-query: .tag_name | sub("^v"; "")\n` +
    `          url-query: .assets[] | select(.name == "GitNexus-" + $version + "-linux-${arch}.tar.gz") | .browser_download_url\n` +
    (arch === 'x64' ? '          is-main-source: true\n' : '');
  const appSource = (arch) =>
    local
      ? `      - type: archive\n        only-arches: [${arches[arch]}]\n        path: ${local[arch]}\n        dest: gitnexus\n`
      : `      - type: archive\n        only-arches: [${arches[arch]}]\n        url: ${dl(tgz(arch))}\n        sha256: ${need(sums, tgz(arch))}\n        dest: gitnexus\n${checker(arch)}`;
  const appSources = Object.keys(arches)
    .filter((a) => !local || local[a])
    .map(appSource)
    .join('');

  const manifest = `# Manifesto do Flatpak do GitNexus ${version} (gerado por scripts/gen-packaging.mjs; veja docs/PACKAGING.md).
app-id: ${id}
runtime: org.freedesktop.Platform
runtime-version: '${FLATPAK.runtime}'
sdk: org.freedesktop.Sdk
base: org.electronjs.Electron2.BaseApp
base-version: '${FLATPAK.runtime}'
command: gitnexus
separate-locales: false

# As permissões e o porquê de cada uma: docs/PACKAGING.md ("Permissões do Flatpak").
finish-args:
  - --share=ipc
  - --share=network                 # fetch/pull/push e a API do GitHub/GitLab
  - --socket=wayland
  - --socket=fallback-x11           # X11 só onde não há Wayland
  - --env=ELECTRON_OZONE_PLATFORM_HINT=auto
  - --device=dri
  - --filesystem=home               # os repositórios ficam na pasta do usuário: o git precisa do caminho real (o portal de arquivos não serve)
  - --talk-name=org.freedesktop.secrets   # tokens criptografados (safeStorage -> libsecret)
  - --env=ELECTRON_TRASH=gio

modules:
  # git dentro do sandbox (o app chama "git" pelo PATH). Sem Perl/Tcl/gettext para ficar enxuto; sem Rust (opcional até o Git 3.0; o SDK não tem cargo).
  - name: git
    buildsystem: simple
    build-commands:
      - make -j$FLATPAK_BUILDER_N_JOBS prefix=/app NO_GETTEXT=1 NO_TCLTK=1 NO_PERL=1 NO_PYTHON=1 NO_EXPAT=1 NO_RUST=1 NO_INSTALL_HARDLINKS=1 all
      - make prefix=/app NO_GETTEXT=1 NO_TCLTK=1 NO_PERL=1 NO_PYTHON=1 NO_EXPAT=1 NO_RUST=1 NO_INSTALL_HARDLINKS=1 install
    sources:
      - type: archive
        url: https://mirrors.edge.kernel.org/pub/software/scm/git/git-${FLATPAK.git.version}.tar.xz
        sha256: ${FLATPAK.git.sha256}${local ? '' : gitChecker}

  - name: gitnexus
    buildsystem: simple
    build-commands:
      - cp -a gitnexus /app/gitnexus
      - install -Dm755 gitnexus.sh /app/bin/gitnexus
      - install -Dm644 ${id}.desktop /app/share/applications/${id}.desktop
      - install -Dm644 ${id}.metainfo.xml /app/share/metainfo/${id}.metainfo.xml
      - install -Dm644 icon.svg /app/share/icons/hicolor/scalable/apps/${id}.svg
    sources:
${appSources}      - type: script
        dest-filename: gitnexus.sh
        commands:
          - exec zypak-wrapper /app/gitnexus/gitnexus "$@"
      - type: file
${local ? '        path: icon.svg' : `        url: https://raw.githubusercontent.com/${repo}/v${version}/${ICON_SVG}\n        sha256: ${iconSha256}\n        dest-filename: icon.svg\n        x-checker-data:\n          type: json\n          url: ${api}\n          version-query: .tag_name | sub("^v"; "")\n          url-query: '"https://raw.githubusercontent.com/${repo}/v" + $version + "/${ICON_SVG}"'`}
      - type: file
        path: ${id}.desktop
      - type: file
        path: ${id}.metainfo.xml
`;

  const desktop = `[Desktop Entry]
Type=Application
Name=GitNexus
GenericName=Git client
Comment=${description}
Exec=gitnexus %U
Icon=${id}
Terminal=false
Categories=Development;RevisionControl;
StartupWMClass=GitNexus
`;

  const metainfo = `<?xml version="1.0" encoding="UTF-8"?>
<component type="desktop-application">
  <id>${id}</id>
  <name>GitNexus</name>
  <summary>Portable open-source Git client with a commit linter and visual rebase</summary>
  <metadata_license>CC0-1.0</metadata_license>
  <project_license>GPL-3.0-only</project_license>
  <developer id="io.github.imozart">
    <name>GitNexus contributors</name>
  </developer>
  <url type="homepage">https://github.com/${repo}</url>
  <url type="bugtracker">https://github.com/${repo}/issues</url>
  <launchable type="desktop-id">${id}.desktop</launchable>
  <description>
    <p>GitNexus is a desktop Git client with a real-time Conventional Commits linter, line- and hunk-level staging, a three-way
    conflict resolver, a visual interactive rebase, an operation history with undo, and GitHub/GitLab integration (including
    self-hosted GitLab).</p>
    <p>It does not collect or send personal data. Interface in English and Brazilian Portuguese.</p>
  </description>
  <screenshots>
    <screenshot type="default">
      <caption>Commit with the Conventional Commits linter</caption>
      <image>https://raw.githubusercontent.com/${repo}/v${version}/docs/media/commit-linter.png</image>
    </screenshot>
  </screenshots>
  <categories>
    <category>Development</category>
  </categories>
  <content_rating type="oars-1.1" />
  <branding>
    <color type="primary" scheme_preference="light">#dbe4ff</color>
    <color type="primary" scheme_preference="dark">#1f2a44</color>
  </branding>
  <supports>
    <control>keyboard</control>
    <control>pointing</control>
  </supports>
  <requires>
    <display_length compare="ge">768</display_length>
  </requires>
  <releases>
    <release version="${version}" date="${date}">
      <url>https://github.com/${repo}/releases/tag/v${version}</url>
    </release>
  </releases>
</component>
`;

  return {
    // vai junto no repositório do app no Flathub: os PRs do robô de atualização (x-checker-data) são mergeados sozinhos quando a construção passa
    ...(local ? {} : { 'flatpak/flathub.json': JSON.stringify({ 'automerge-flathubbot-prs': true }, null, 2) + '\n' }),
    [`flatpak/${id}.yml`]: manifest,
    [`flatpak/${id}.desktop`]: desktop,
    [`flatpak/${id}.metainfo.xml`]: metainfo,
  };
}
