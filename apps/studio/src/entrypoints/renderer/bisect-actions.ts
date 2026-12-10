// As ações da bissecção em andamento (#303), iguais no painel (Ferramentas > Achar o commit que quebrou) e na faixa de operação: marcar, desfazer a
// última marca e encerrar. Depois de cada uma, a tela do repositório relê o estado (a faixa e o painel acompanham).
import { ref } from 'vue';
import type { BisectState, RepositoryMeta } from '@git-nexus/git-core/pure';
import { api, errMsg } from './api';
import { t } from './i18n';
import { useWorkspaceStore } from './stores/workspace';

/** `onState`: quem chamou recebe o estado novo que a marca já devolve (o painel usa na hora, sem esperar uma releitura). */
export function useBisectActions(repo: () => RepositoryMeta, onState?: (st: BisectState) => void) {
  const ws = useWorkspaceStore();
  const busy = ref(false);
  const error = ref('');
  const note = ref('');

  async function run(fn: () => Promise<string>): Promise<boolean> {
    if (busy.value) return false;
    busy.value = true;
    error.value = '';
    try {
      note.value = await fn();
      return true;
    } catch (e) {
      error.value = errMsg(e);
      return false;
    } finally {
      busy.value = false;
      ws.bump(repo().id);
    }
  }

  const mark = (v: 'good' | 'bad' | 'skip') =>
    run(async () => {
      const st = await api.markBisect(repo().path, v);
      ws.bisect[repo().id] = st;
      onState?.(st);
      if (st.culprit) return t('bs.found', { hash: st.culprit.short, subject: st.culprit.subject });
      if (st.ambiguous.length) return t('bs.ambiguousShort', { n: st.ambiguous.length });
      return st.current ? t('bs.nowTesting', { hash: st.current.short, n: st.steps }) : '';
    });
  const undo = () =>
    run(async () => {
      const st = await api.undoBisect(repo().path);
      ws.bisect[repo().id] = st;
      onState?.(st);
      return t('bs.undone', { hash: st.current?.short ?? '' });
    });
  const reset = () =>
    run(async () => {
      const r = await api.resetBisect(repo().path);
      ws.bisect[repo().id] = undefined;
      return r.warning ? `${t('bs.ended')} ${r.warning}` : t('bs.ended');
    });

  return { busy, error, note, mark, undo, reset };
}
