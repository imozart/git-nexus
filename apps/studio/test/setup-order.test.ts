import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

// Um `watch` com `immediate: true` (ou um `watchEffect`) roda na hora em que o componente é criado: se usar um const ou let declarado mais abaixo, quebra
// ("Cannot access 'x' before initialization", #373). O TypeScript não avisa, porque o uso está dentro de uma função.

/** Os nomes usados cedo demais no código de um `<script setup>` (ou módulo), com o caminho até eles. */
function usedTooEarly(code: string): string[] {
  const sf = ts.createSourceFile('x.ts', code, ts.ScriptTarget.Latest, true);
  const vars = new Map<string, { end: number; init?: ts.Expression }>();
  const fns = new Map<string, ts.Node>();
  for (const s of sf.statements) {
    if (ts.isVariableStatement(s)) for (const d of s.declarationList.declarations) if (ts.isIdentifier(d.name)) vars.set(d.name.text, { end: d.getEnd(), init: d.initializer });
    if (ts.isFunctionDeclaration(s) && s.name) fns.set(s.name.text, s);
  }
  const out = new Set<string>();
  const follow = (node: ts.Node, at: number, seen: Set<string>, path: string[]): void => {
    const visit = (n: ts.Node): void => {
      const isName = ts.isIdentifier(n) && !(ts.isPropertyAccessExpression(n.parent) && n.parent.name === n) && !(ts.isPropertyAssignment(n.parent) && n.parent.name === n);
      if (isName) {
        const v = vars.get(n.text);
        if (v && v.end > at) out.add([...path, n.text].join(' > '));
        const body = fns.get(n.text) ?? (v?.init && ts.isArrowFunction(v.init) ? v.init : undefined);
        if (body && !seen.has(n.text)) {
          seen.add(n.text);
          follow(body, at, seen, [...path, n.text]);
        }
      }
      ts.forEachChild(n, visit);
    };
    ts.forEachChild(node, visit);
  };
  for (const s of sf.statements) {
    if (!ts.isExpressionStatement(s)) continue;
    const e = ts.isVoidExpression(s.expression) ? s.expression.expression : s.expression;
    if (!ts.isCallExpression(e)) continue;
    const name = e.expression.getText(sf);
    if (name === 'watchEffect' || (name === 'watch' && /immediate:\s*true/.test(e.arguments[2]?.getText(sf) ?? ''))) follow(e, s.getEnd() - 1, new Set(), [name]);
  }
  return [...out];
}

describe('ordem no setup', () => {
  it('a regra funciona: pega o uso direto e o que passa por uma função, e aceita o que já existe', () => {
    expect(usedTooEarly('watch(a, () => { b = 1; }, { immediate: true });\nlet b = 0;')).toEqual(['watch > b']);
    expect(usedTooEarly('watch(a, () => f(), { immediate: true });\nconst b = 0;\nfunction f() { return b; }')).toEqual(['watch > f > b']);
    expect(usedTooEarly('watchEffect(() => b.value);\nconst b = ref(0);')).toEqual(['watchEffect > b']);
    expect(usedTooEarly('let b = 0;\nwatch(a, () => { b = 1; }, { immediate: true });')).toEqual([]);
    expect(usedTooEarly('watch(a, () => { b = 1; });\nlet b = 0;')).toEqual([]); // sem immediate só roda depois
  });

  it('nenhum componente usa uma variável antes de ela existir', () => {
    const root = join(__dirname, '..', '..');
    const bad: string[] = [];
    let files = 0;
    for (const dir of ['studio/src/entrypoints/renderer', 'ui-kit/src']) {
      for (const f of readdirSync(join(root, dir), { recursive: true }) as string[]) {
        if (!/\.(vue|ts)$/.test(f)) continue;
        const text = readFileSync(join(root, dir, f), 'utf8');
        files++;
        const code = f.endsWith('.vue') ? (/<script setup[^>]*>([\s\S]*?)<\/script>/.exec(text)?.[1] ?? '') : text;
        for (const b of usedTooEarly(code)) bad.push(`${f}: ${b}`);
      }
    }
    expect(files).toBeGreaterThan(100);
    expect(bad).toEqual([]);
  });
});
