// Cache de vida curta do `git status` da busca com índice (#321): enquanto a pasta do repositório está sob observação e nada mudou nela, a busca
// seguinte reaproveita o `status` anterior e roda só o `git grep` (um processo do Git em vez de dois).
//
// Regras (nenhuma otimização muda um resultado):
//   - só vale com observação ativa: sem observador (macOS, Linux, pasta de rede, WSL) ou depois de um erro dele, a busca roda o `status` sempre;
//   - qualquer evento na pasta (inclusive `.git/`, que guarda o `index`, o `HEAD` e as regras de exclusão) apaga o que está guardado; só os objetos
//     (`.git/objects/`) ficam de fora, porque não mudam o `status`;
//   - um `status` que correu enquanto chegava um evento não é guardado (o resultado pode ser de antes ou de depois da mudança), nem um que começou logo
//     depois de ligar a observação (no macOS ela entra em vigor um instante depois de pedida);
//   - o guardado vence em poucos segundos, e o `index` do Git (tamanho, data e número) faz parte da chave;
//   - uma conferência em segundo plano compara o guardado com um `status` novo: se diferirem sem nenhum evento no meio, a observação perdeu algo e o
//     cache fica desligado para este repositório até o app reabri-lo.
import { watch } from 'node:fs';

/** Para a observação. */
export type StopWatch = () => void;
/**
 * Observa a pasta inteira (com subpastas). `onEvent` recebe o caminho relativo que mudou (ou `null` quando o sistema não diz qual: estouro do buffer, por
 * exemplo); `onLost` avisa que a observação caiu. Devolve como parar, ou `null` se não deu para observar.
 */
export type WatchFn = (dir: string, onEvent: (file: string | null) => void, onLost: () => void) => StopWatch | null;

/** Pasta de rede (`\\servidor\…`, `\\wsl$\…`) ou caminho do WSL: os eventos não são confiáveis. */
const remote = (dir: string): boolean => /^[\\/]{2}/.test(dir);

/**
 * O observador do sistema, só onde ele observa subpastas de verdade e avisa na hora: Windows (`ReadDirectoryChangesW`). No macOS, o FSEvents entrega os
 * eventos com dezenas de milissegundos de atraso: uma busca logo depois de criar um arquivo reaproveitava o `status` de antes e não o via (a CI pegou). Ali
 * o `status` custa menos que esse atraso, então roda sempre. No Linux o Node observa pasta por pasta (um *watch* do inotify para cada uma, com limite do
 * sistema): também roda o `status` sempre.
 */
export const systemWatch: WatchFn | null =
  process.platform === 'win32'
    ? (dir, onEvent, onLost) => {
        if (remote(dir)) return null;
        try {
          const w = watch(dir, { recursive: true, persistent: false }, (_type, file) => onEvent(file == null ? null : String(file)));
          w.on('error', () => {
            w.close();
            onLost();
          });
          return () => w.close();
        } catch {
          return null;
        }
      }
    : null;

/** Eventos que não mudam o `status`: os objetos do Git (busca, `gc`, `fetch`). */
const irrelevant = (file: string | null): boolean => file !== null && /^\.git[\\/]objects([\\/]|$)/.test(file);

/** O que uma consulta ao `status` leva para guardar o resultado: a geração dos eventos quando ela começou. */
export interface DirtyTicket {
  readonly gen: number;
  readonly key: string;
  readonly at: number;
}

/** Quanto esperar, depois de ligar a observação, para confiar nela. */
export const WATCH_SETTLE_MS = 300;

export class DirtyCache<T> {
  private stop: StopWatch | null = null;
  private watching = false;
  /** Desligado de vez (a observação perdeu algo): só volta quando o repositório for reaberto. */
  private distrusted = false;
  /** Sobe a cada evento: o guardado só vale com a mesma geração. */
  private gen = 0;
  private since = 0;
  private saved: { gen: number; key: string; at: number; value: T } | null = null;

  constructor(
    private readonly dir: string,
    private readonly watchFn: WatchFn | null,
    /** Validade do guardado. */
    readonly ttlMs: number,
    private readonly now: () => number = Date.now,
  ) {}

  /** Liga a observação (uma vez). Devolve se o cache pode ser usado. */
  ensure(): boolean {
    if (this.distrusted || !this.watchFn) return false;
    if (!this.watching) {
      this.saved = null;
      this.since = this.now();
      this.stop = this.watchFn(
        this.dir,
        (file) => {
          if (irrelevant(file)) return;
          this.gen++;
          this.saved = null;
        },
        () => this.lost(),
      );
      this.watching = !!this.stop;
    }
    return this.watching;
  }

  /** A observação caiu: nada guardado vale; a próxima consulta tenta observar de novo. */
  private lost(): void {
    this.gen++;
    this.saved = null;
    this.watching = false;
    this.stop = null;
  }

  /** Quanto falta (ms) para um `status` que comece agora poder ser guardado; 0 = já pode. */
  settleLeft(): number {
    return this.watching ? Math.max(0, WATCH_SETTLE_MS - (this.now() - this.since)) : 0;
  }

  /** O guardado para esta chave, se ainda vale, com a idade dele. */
  get(key: string): { value: T; age: number } | null {
    const s = this.saved;
    if (!s || !this.watching || this.distrusted || s.gen !== this.gen || s.key !== key) return null;
    const age = this.now() - s.at;
    if (age > this.ttlMs) return null;
    return { value: s.value, age };
  }

  /** Antes de rodar o `status`. */
  ticket(key: string): DirtyTicket {
    return { gen: this.gen, key, at: this.now() };
  }

  /** Depois do `status`: guarda só se nenhum evento chegou enquanto ele corria. */
  put(t: DirtyTicket, value: T): void {
    if (!this.watching || this.distrusted || t.gen !== this.gen || t.at - this.since < WATCH_SETTLE_MS) return;
    this.saved = { gen: t.gen, key: t.key, at: this.now(), value };
  }

  /**
   * Conferência: um `status` que correu sem nenhum evento no meio deu `fresh`, e o guardado (da mesma geração) dizia outra coisa. A observação perdeu uma
   * mudança: o cache fica desligado. Devolve se desligou.
   */
  check(t: DirtyTicket, fresh: T, same: (a: T, b: T) => boolean): boolean {
    const s = this.saved;
    if (!s || t.gen !== this.gen || s.gen !== t.gen || s.key !== t.key) return false;
    if (same(s.value, fresh)) {
      this.saved = { ...s, at: this.now() };
      return false;
    }
    this.distrust();
    return true;
  }

  distrust(): void {
    this.distrusted = true;
    this.saved = null;
    this.close();
  }

  get active(): boolean {
    return this.watching && !this.distrusted;
  }

  close(): void {
    this.stop?.();
    this.stop = null;
    this.watching = false;
    this.saved = null;
    this.gen++;
  }
}
