#!/usr/bin/env node
// Copia os ícones do app da Tabler Icons (pacote @tabler/icons, versão fixa no package.json da raiz, só para desenvolvimento: nada dele entra no app)
// para apps/ui-kit/src/components/icons.ts. Só os desenhos listados em scripts/lib/icons.mjs.
//   node scripts/sync-icons.mjs           # reescreve o arquivo
//   node scripts/sync-icons.mjs --check   # CI: reprova se o arquivo não for o que o script gera

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderIcons } from './lib/icons.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const FILE = join(root, 'apps/ui-kit/src/components/icons.ts');
const PKG = join(root, 'node_modules/@tabler/icons');

const { version } = JSON.parse(readFileSync(join(PKG, 'package.json'), 'utf8'));
const pinned = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).devDependencies?.['@tabler/icons'];
if (pinned !== version) {
  console.error(`@tabler/icons instalado (${version}) difere do fixado no package.json (${pinned}). Rode pnpm install; a versão fica fixa, sem "^".`);
  process.exit(1);
}
const next = renderIcons(JSON.parse(readFileSync(join(PKG, 'tabler-nodes-outline.json'), 'utf8')), version);

if (process.argv.includes('--check')) {
  let current = '';
  try { current = readFileSync(FILE, 'utf8').replace(/\r\n/g, '\n'); } catch { /* sem arquivo = desatualizado */ }
  if (current !== next) {
    const msg = 'apps/ui-kit/src/components/icons.ts não é o que scripts/sync-icons.mjs gera. Rode `pnpm icons` e inclua o arquivo no commit.';
    console.error(msg);
    if (process.env.GITHUB_ACTIONS) console.error(`::error title=Ícones desatualizados::${msg}`);
    process.exit(1);
  }
  console.log(`icons.ts em dia (Tabler ${version}).`);
} else {
  writeFileSync(FILE, next);
  console.log(`icons.ts gerado da Tabler ${version}.`);
}
