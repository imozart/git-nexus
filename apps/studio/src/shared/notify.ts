// Notificações do sistema e o contador no ícone (#313): conferir o que a interface manda e desenhar o ponto do ícone. Sem Electron: testável.
import type { NotifyAction } from '@git-nexus/git-core/pure';

export interface NotifyInput {
  title: string;
  body: string;
  action?: NotifyAction;
}

/** Tira caracteres de controle (menos a quebra de linha do corpo) e corta no tamanho. */
function clean(v: unknown, max: number, lines = false): string {
  const s = String(v ?? '');
  const ok = lines ? s.replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, '') : s.replace(/[\u0000-\u001f\u007f]/g, ' ');
  return ok.slice(0, max);
}

/** O que a interface pediu para mostrar. A ação só passa com um id de repositório simples (o mesmo formato do catálogo). */
export function parseNotifyInput(input: unknown): NotifyInput {
  const i = (input ?? {}) as Record<string, unknown>;
  const out: NotifyInput = { title: clean(i.title, 120) || 'GitNexus', body: clean(i.body, 400, true) };
  const a = i.action as Record<string, unknown> | undefined;
  if (a && typeof a === 'object' && a.target === 'prBadge' && typeof a.repoId === 'string' && /^[\w.-]{1,100}$/.test(a.repoId)) out.action = { repoId: a.repoId, target: 'prBadge' };
  return out;
}

export interface AttentionInput {
  count: number;
  label: string;
}

/** O contador: inteiro de 0 a 999 e um texto curto (o nome do ponto para o leitor de tela no Windows). `null`: inválido. */
export function parseAttentionInput(input: unknown): AttentionInput | null {
  const i = input as Partial<AttentionInput> | null;
  if (!i || typeof i !== 'object' || typeof i.count !== 'number' || !Number.isInteger(i.count) || i.count < 0) return null;
  return { count: Math.min(i.count, 999), label: clean(i.label, 100) };
}

/**
 * Ponto vermelho (com borda clara, para aparecer em qualquer fundo) desenhado pixel a pixel, em BGRA: é o formato que o
 * `nativeImage.createFromBitmap` espera. Vira o ícone sobreposto da barra de tarefas no Windows.
 */
export function dotBitmap(size = 16): Buffer {
  const buf = Buffer.alloc(size * size * 4);
  const c = (size - 1) / 2;
  const r = size / 2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const d = Math.hypot(x - c, y - c);
      if (d > r) continue;
      const i = (y * size + x) * 4;
      const ring = d > r - 1.6;
      // vermelho do app (#e5534b) e uma borda branca
      buf[i] = ring ? 255 : 0x4b;
      buf[i + 1] = ring ? 255 : 0x53;
      buf[i + 2] = ring ? 255 : 0xe5;
      buf[i + 3] = 255;
    }
  }
  return buf;
}

/** Onde e como o contador aparece em cada sistema. */
export function attentionMode(platform: NodeJS.Platform): 'badge' | 'overlay' | 'none' {
  if (platform === 'darwin' || platform === 'linux') return 'badge';
  if (platform === 'win32') return 'overlay';
  return 'none';
}
