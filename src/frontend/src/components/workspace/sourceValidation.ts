// Проверяется всё поле source_code, включая многобайтные символы в комментариях.
const maxSourceBytes = 64 * 1024;
const encoder = new TextEncoder();
export function sourceProblem(code: string): string | null {
  if (!code.trim()) return 'Введите код решения.';
  // В режиме Unicode пара суррогатов распознаётся как один символ.
  if (/[\uD800-\uDFFF]/u.test(code)) return 'В коде есть некорректный символ Unicode.';
  if (code.includes('\0')) return 'Удалите нулевой символ из исходного кода.';
  const size = encoder.encode(code).length;
  return size > maxSourceBytes
    ? 'Размер кода в UTF-8 превышает лимит 65 536 байт на ' +
        (size - maxSourceBytes).toLocaleString('ru-RU') +
        ' байт.'
    : null;
}
