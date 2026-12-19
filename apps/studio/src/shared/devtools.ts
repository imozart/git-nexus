// Inspecionar (DevTools do Chromium) no app empacotado (#483): a parte pura, para testar. Só vale com a opção ligada em Configurações › Avançado.

/** Ctrl+Shift+I (⌥⌘I no macOS) ou F12, sem outra tecla de modificação. */
export function isDevToolsKey(input: { key: string; control: boolean; meta: boolean; alt: boolean; shift: boolean }, platform: string): boolean {
  if (input.key === 'F12') return !input.control && !input.meta && !input.alt && !input.shift;
  if (input.key.toLowerCase() !== 'i') return false;
  return platform === 'darwin' ? input.meta && input.alt && !input.control && !input.shift : input.control && input.shift && !input.alt && !input.meta;
}
