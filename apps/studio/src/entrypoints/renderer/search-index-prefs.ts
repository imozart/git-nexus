// O padrão geral do índice de busca, guardado como preferência (entra na exportação) e mandado ao worker na abertura e a cada mudança.
import { ref } from 'vue';
import { parseIndexDefaults, standardDefaults, type SearchIndexDefaults } from '@git-nexus/git-core/pure';
import { api } from './api';

const KEY = 'gitnexus.searchIndexDefaults';

function read(): SearchIndexDefaults {
  try {
    return parseIndexDefaults(JSON.parse(localStorage.getItem(KEY) ?? 'null'));
  } catch {
    return standardDefaults();
  }
}
export const indexDefaults = ref<SearchIndexDefaults>(read());
const plain = (): SearchIndexDefaults => JSON.parse(JSON.stringify(indexDefaults.value)) as SearchIndexDefaults;

export async function pushIndexDefaults(): Promise<void> {
  await api.setSearchIndexDefaults(plain());
}
export async function setIndexDefaults(patch: Partial<SearchIndexDefaults>): Promise<void> {
  indexDefaults.value = parseIndexDefaults({ ...plain(), ...patch });
  const text = JSON.stringify(indexDefaults.value);
  if (text === JSON.stringify(standardDefaults())) localStorage.removeItem(KEY);
  else localStorage.setItem(KEY, text);
  await pushIndexDefaults();
}
