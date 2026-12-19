// Argumentos que atravessam o IPC (#477): o Electron copia cada um pelo structured clone, e a cópia falha num proxy reativo do Vue
// ("An object could not be cloned."). Aqui o proxy é trocado pelo objeto original, em qualquer nível de objetos simples e listas,
// sem copiar o que já está limpo. Funções (os ouvintes de `onX`) passam como vieram.
import { isProxy, toRaw } from 'vue';

const isPlain = (v: object): boolean => {
  const p = Object.getPrototypeOf(v) as unknown;
  return p === Object.prototype || p === null;
};

/** Há proxy em algum ponto (objetos simples e listas)? Quase nunca há: aí o argumento passa sem cópia nenhuma. */
function hasProxy(v: unknown, seen: Set<object>): boolean {
  if (v === null || typeof v !== 'object') return false;
  if (isProxy(v)) return true;
  if (seen.has(v)) return false;
  seen.add(v);
  if (Array.isArray(v)) return v.some((x) => hasProxy(x, seen));
  return isPlain(v) && Object.values(v).some((x) => hasProxy(x, seen));
}

function copy(v: unknown, seen: Map<object, unknown>): unknown {
  if (v === null || typeof v !== 'object') return v;
  const raw = (isProxy(v) ? toRaw(v) : v) as object;
  if (seen.has(raw)) return seen.get(raw);
  if (Array.isArray(raw)) {
    const out: unknown[] = [];
    seen.set(raw, out);
    for (const x of raw) out.push(copy(x, seen));
    return out;
  }
  if (!isPlain(raw)) return raw;
  const out: Record<string, unknown> = {};
  seen.set(raw, out);
  for (const [k, x] of Object.entries(raw)) out[k] = copy(x, seen);
  return out;
}

export function plainArg<T>(v: T): T {
  return hasProxy(v, new Set()) ? (copy(v, new Map()) as T) : v;
}

/** O embrulho de cada função fica guardado pela própria função: trocar um método da ponte (os testes fazem isso) vale na hora. */
export function plainBridge<T extends object>(bridge: T): T {
  if (!bridge) return bridge;
  const wrapped = new WeakMap<object, unknown>();
  // O alvo do Proxy é um objeto vazio, não a ponte: a do Electron (contextBridge) é congelada, e um Proxy sobre propriedade
  // não configurável é obrigado a devolver o valor original ("'get' on proxy: property … is a read-only and non-configurable").
  const read = (key: PropertyKey): unknown => Reflect.get(bridge, key);
  return new Proxy({} as T, {
    get(_t, key) {
      const v = read(key);
      if (typeof v !== 'function') return v;
      let w = wrapped.get(v);
      if (!w) {
        w = (...args: unknown[]) => (v as (...a: unknown[]) => unknown).apply(bridge, args.map((a) => plainArg(a)));
        wrapped.set(v, w);
      }
      return w;
    },
    set(_t, key, value) {
      return Reflect.set(bridge, key, value);
    },
    has(_t, key) {
      return Reflect.has(bridge, key);
    },
  });
}
