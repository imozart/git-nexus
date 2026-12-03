import { mkdtempSync, rmSync } from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { startAskpassBridge, type AskpassBridge, type AskpassCommand, type AskpassRequest } from '../src/index.js';

// Uma senha por servidor num lote (#308): quem pergunta, quem espera e quem usa a resposta. O canal é o de verdade; o git é um cliente que pergunta.
let dir: string;
let bridge: AskpassBridge;
let asked: AskpassRequest[];
const P = "Password for 'https://eu@exemplo.com': ";
const tick = (ms = 40): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** Pergunta como o script do git: o que volta é a resposta, ou `null` se cancelado. */
function question(c: { env: NodeJS.ProcessEnv }, prompt = P): { answer: Promise<string | null>; kill: () => void } {
  const sock = net.connect(c.env.GITNEXUS_ASKPASS_ENDPOINT!);
  const answer = new Promise<string | null>((res) => {
    let buf = '';
    sock.on('connect', () => sock.write(JSON.stringify({ token: c.env.GITNEXUS_ASKPASS_TOKEN, prompt }) + '\n'));
    sock.on('data', (d) => (buf += String(d)));
    sock.on('error', () => undefined);
    sock.on('close', () => {
      try {
        res((JSON.parse(buf) as { answer?: string }).answer ?? null);
      } catch {
        res(null);
      }
    });
  });
  return { answer, kill: () => sock.destroy() };
}

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'gn-asks-'));
  asked = [];
  bridge = await startAskpassBridge({ dir, onRequest: (r) => asked.push(r) });
});
afterEach(async () => {
  await bridge.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('sessão de credenciais', () => {
  it('a mesma pergunta é feita uma vez; os outros esperam o servidor aceitar', async () => {
    const s = bridge.session();
    const cmds: AskpassCommand[] = [s.command(), s.command(), s.command()];
    const qs = cmds.map((c) => question(c));
    await tick();
    expect(asked).toHaveLength(1);
    expect(asked[0]).toMatchObject({ kind: 'password', host: 'exemplo.com', shared: true });
    bridge.answer(asked[0]!.id, 'certa');
    expect(await qs[0]!.answer).toBe('certa');
    let others = 0;
    for (const q of qs.slice(1)) void q.answer.then(() => others++);
    await tick();
    expect(others).toBe(0); // ninguém usa uma senha que ainda não foi aceita
    cmds[0]!.end(true);
    expect(await Promise.all(qs.map((q) => q.answer))).toEqual(['certa', 'certa', 'certa']);
    // quem chega depois nem pergunta
    expect(await question(s.command()).answer).toBe('certa');
    expect(asked).toHaveLength(1);
  });
  it('senha recusada: não é tentada em mais ninguém, e a pessoa é perguntada de novo', async () => {
    const s = bridge.session();
    const a = s.command();
    const b = s.command();
    const qa = question(a);
    await tick();
    const qb = question(b);
    await tick();
    bridge.answer(asked[0]!.id, 'errada');
    await qa.answer;
    a.end(false);
    await tick();
    expect(asked).toHaveLength(2);
    bridge.answer(asked[1]!.id, 'certa');
    expect(await qb.answer).toBe('certa');
  });
  it('cancelar uma vez vale para o lote todo', async () => {
    const s = bridge.session();
    const a = s.command();
    const qa = question(a);
    await tick();
    const qb = question(s.command());
    await tick();
    bridge.answer(asked[0]!.id, null);
    expect([await qa.answer, await qb.answer]).toEqual([null, null]);
    a.end(false);
    expect(await question(s.command()).answer).toBeNull();
    expect(asked).toHaveLength(1);
    // outra pergunta (outro servidor) ainda pode ser feita
    const other = question(s.command(), "Password for 'https://eu@outro.com': ");
    await tick();
    expect(asked).toHaveLength(2);
    bridge.answer(asked[1]!.id, 'x');
    expect(await other.answer).toBe('x');
  });
  it('um servidor nunca recebe a senha de outro, nem outra porta, nem outro usuário', async () => {
    const s = bridge.session();
    const a = s.command();
    const qa = question(a);
    await tick();
    bridge.answer(asked[0]!.id, 'certa');
    await qa.answer;
    a.end(true);
    const prompts = ["Password for 'https://eu@exemplo.com.br': ", "Password for 'https://eu@exemplo.com:8443': ", "Password for 'http://eu@exemplo.com': ", "Password for 'https://ela@exemplo.com': "];
    const qs = prompts.map((p) => question(s.command(), p));
    await tick();
    expect(asked).toHaveLength(5);
    for (const r of asked.slice(1)) bridge.answer(r.id, null);
    expect(await Promise.all(qs.map((q) => q.answer))).toEqual([null, null, null, null]);
  });
  it('o mesmo comando perguntando de novo: a resposta não serviu, pergunta à pessoa', async () => {
    const s = bridge.session();
    const a = s.command();
    const q1 = question(a);
    await tick();
    bridge.answer(asked[0]!.id, 'errada');
    await q1.answer;
    const q2 = question(a);
    await tick();
    expect(asked).toHaveLength(2);
    bridge.answer(asked[1]!.id, 'certa');
    expect(await q2.answer).toBe('certa');
    a.end(true);
    expect(await question(s.command()).answer).toBe('certa');
  });
  it('o git que perguntou morreu: o próximo da fila é perguntado', async () => {
    const s = bridge.session();
    const qa = question(s.command());
    await tick();
    const qb = question(s.command());
    await tick();
    qa.kill();
    await tick();
    expect(asked).toHaveLength(2);
    bridge.answer(asked[1]!.id, 'certa');
    expect(await qb.answer).toBe('certa');
  });
  it('fechar a sessão esquece tudo e solta quem espera; um comando encerrado não pergunta mais', async () => {
    const s = bridge.session();
    const a = s.command();
    const qa = question(a);
    await tick();
    const qb = question(s.command());
    await tick();
    s.close();
    expect(await qb.answer).toBeNull();
    bridge.answer(asked[0]!.id, 'tarde');
    await qa.answer;
    a.end(true);
    expect(await question(a).answer).toBeNull();
    const n = asked.length;
    const q = question(bridge.session().command());
    await tick();
    expect(asked).toHaveLength(n + 1); // outra sessão não conhece a resposta
    bridge.answer(asked.at(-1)!.id, null);
    await q.answer;
  });
  it('fora de uma sessão continua como era: um pedido, um diálogo', async () => {
    const q1 = question(bridge);
    const q2 = question(bridge);
    await tick();
    expect(asked).toHaveLength(2);
    expect(asked[0]!.shared).toBeUndefined();
    bridge.answer(asked[0]!.id, 'a');
    bridge.answer(asked[1]!.id, 'b');
    expect((await Promise.all([q1.answer, q2.answer])).sort()).toEqual(['a', 'b']);
    expect(await question({ env: { ...bridge.env, GITNEXUS_ASKPASS_TOKEN: 'x'.repeat(48) } }).answer).toBeNull();
  });
});
