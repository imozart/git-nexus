#!/usr/bin/env node
// Manifesto do Flatpak para testar o app DESTE checkout (#319): o pacote vem do tar.gz do electron-builder, e não da release publicada.
//   node scripts/flatpak-local.mjs --archive apps/studio/release/GitNexus-1.35.0-linux-x64.tar.gz --out flatpak-build
// Grava em <out> o manifesto, o .desktop, o .metainfo.xml, o ícone e uma cópia do tar.gz (o flatpak-builder lê o caminho relativo ao manifesto).
// O resto (o git, as permissões, o metainfo) é igual ao da release: é o mesmo flatpakFiles. Usado pelo .github/workflows/flatpak.yml.
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ICON_SVG, flatpakFiles } from './lib/flatpak.mjs';
import { PACKAGE } from './lib/packaging.mjs';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i !== -1 ? process.argv[i + 1] : fallback;
};

function main() {
  const archive = arg('archive');
  const out = arg('out', 'flatpak-build');
  const m = archive && /GitNexus-(\d+\.\d+\.\d+(?:-[\w.]+)?)-linux-(x64|arm64)\.tar\.gz$/.exec(basename(archive));
  if (!m) {
    console.error('Uso: flatpak-local.mjs --archive GitNexus-<versão>-linux-<x64|arm64>.tar.gz [--out pasta] [--repo dono/repo]');
    process.exit(2);
  }
  const [, version, arch] = m;
  const repo = arg('repo', process.env.GITHUB_REPOSITORY || 'imozart/git-nexus');
  mkdirSync(out, { recursive: true });
  copyFileSync(archive, join(out, basename(archive)));
  copyFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', ICON_SVG), join(out, 'icon.svg'));
  const files = flatpakFiles({ version: version.replace(/-.*/, ''), repo, sums: new Map(), date: new Date().toISOString().slice(0, 10), description: PACKAGE.description, local: { [arch]: basename(archive) } });
  for (const [path, content] of Object.entries(files)) {
    const dest = join(out, basename(path));
    mkdirSync(dirname(dest), { recursive: true });
    writeFileSync(dest, content, 'utf8');
    console.log(`gerado: ${dest}`);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
