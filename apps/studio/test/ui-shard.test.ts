import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
// @ts-expect-error módulo .mjs sem tipos
import * as shard from '../scripts/ui-tests/shard.mjs';

// A divisão dos testes de interface em partes paralelas: o risco é um arquivo não rodar em parte nenhuma sem ninguém notar.
type Part = { seconds: number; files: string[] };
const parseShard = shard.parseShard as (text?: string) => { index: number; total: number } | null;
const splitByTime = shard.splitByTime as (files: string[], total: number) => Part[];
const SECONDS = shard.SECONDS as Record<string, number>;

const studio = join(__dirname, '..');
const testsDir = join(studio, 'scripts', 'ui-tests', 'tests');
const files = readdirSync(testsDir).filter((f) => f.endsWith('.mjs'));
const workflow = readFileSync(join(studio, '..', '..', '.github', 'workflows', 'ui-tests.yml'), 'utf8').replace(/\r\n/g, '\n');

describe('parseShard', () => {
  it('lê parte/total; vazio não divide', () => {
    expect(parseShard('2/4')).toEqual({ index: 2, total: 4 });
    expect(parseShard('')).toBeNull();
    expect(parseShard(undefined)).toBeNull();
  });

  it.each(['0/4', '5/4', '4', '1/0', 'a/b', '1/4/2', '-1/4'])('recusa "%s"', (text) => {
    expect(() => parseShard(text)).toThrow(/GN_UI_SHARD/);
  });
});

describe('splitByTime', () => {
  it.each([1, 2, 3, 4, 8])('em %i parte(s), cada arquivo roda exatamente uma vez', (total) => {
    const parts = splitByTime(files, total);
    expect(parts).toHaveLength(total);
    expect(parts.flatMap((p) => p.files).sort()).toEqual([...files].sort());
  });

  it('não depende da ordem em que a pasta foi lida (cada máquina calcula a sua)', () => {
    expect(splitByTime([...files].reverse(), 4)).toEqual(splitByTime(files, 4));
  });

  it('as partes têm tempos parecidos', () => {
    const times = splitByTime(files, 4).map((p) => p.seconds);
    expect(Math.max(...times) / Math.min(...times)).toBeLessThan(1.2);
  });

  it('um arquivo novo, fora da lista de tempos, também entra', () => {
    expect(splitByTime([...files, 'novo.mjs'], 4).flatMap((p) => p.files)).toContain('novo.mjs');
  });

  it('a lista de tempos só cita arquivos que existem', () => {
    expect(Object.keys(SECONDS).filter((f) => !existsSync(join(testsDir, f)))).toEqual([]);
  });
});

describe('ui-tests.yml', () => {
  it('a matriz tem todas as partes, de 1 até o total', () => {
    const list = /part: \[([\d, ]+)\]/.exec(workflow)?.[1]?.split(',').map(Number) ?? [];
    expect(list.length).toBeGreaterThan(1);
    expect(list).toEqual(list.map((_, i) => i + 1));
    // o total vem da própria matriz: não há um segundo número para esquecer de mudar
    expect(workflow).toContain('GN_UI_SHARD: ${{ matrix.part }}/${{ strategy.job-total }}');
  });

  it('o job final mantém o nome exigido pela main e falha se alguma parte não passar', () => {
    const final = workflow.slice(workflow.indexOf('\n  result:'));
    expect(final).toContain('name: Testes de interface (Chrome headless)\n');
    expect(final).toContain('needs: ui\n');
    // always(): um job pulado conta como aprovado numa verificação obrigatória
    expect(final).toMatch(/if: \$\{\{ always\(\) \}\}/);
    expect(final).toContain('[ "$RESULT" = "success" ]');
  });
});
