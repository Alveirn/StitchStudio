export type HotkeyActionId =
  | 'toolPan'
  | 'toolFull'
  | 'toolHalf'
  | 'toolBackstitch'
  | 'toolKnot'
  | 'toolFill'
  | 'toolEyedropper'
  | 'toolReplace'
  | 'toolEraser'
  | 'toggleUnderlay'
  | 'toggleHighlight'
  | 'toggleGrid'
  | 'toggleBottomPalette'
  | 'brushSmaller'
  | 'brushLarger';

export type HotkeysMap = Record<HotkeyActionId, string>;

export interface HotkeyMeta {
  id: HotkeyActionId;
  label: string;
  group: 'tools' | 'view';
  hint?: string;
}

export const HOTKEY_ITEMS: HotkeyMeta[] = [
  { id: 'toolPan', label: 'Перемещение холста', group: 'tools', hint: 'Пробел всегда работает при удержании' },
  { id: 'toolFull', label: 'Полный крест', group: 'tools' },
  { id: 'toolHalf', label: 'Полукрест', group: 'tools' },
  { id: 'toolBackstitch', label: 'Бэкстич (нить)', group: 'tools' },
  { id: 'toolKnot', label: 'Французский узелок', group: 'tools' },
  { id: 'toolFill', label: 'Заливка', group: 'tools' },
  { id: 'toolEyedropper', label: 'Пипетка', group: 'tools' },
  { id: 'toolReplace', label: 'Замена цвета по всей схеме', group: 'tools' },
  { id: 'toolEraser', label: 'Ластик', group: 'tools' },
  { id: 'toggleUnderlay', label: 'Подложка оригинала', group: 'view' },
  { id: 'toggleHighlight', label: 'Подсветка выбранного цвета', group: 'view' },
  { id: 'toggleGrid', label: 'Сетка и линейки', group: 'view' },
  { id: 'toggleBottomPalette', label: 'Нижняя палитра', group: 'view' },
  { id: 'brushSmaller', label: 'Уменьшить кисть / ластик', group: 'view' },
  { id: 'brushLarger', label: 'Увеличить кисть / ластик', group: 'view' },
];

export const DEFAULT_HOTKEYS: HotkeysMap = {
  toolPan: 'KeyV',
  toolFull: 'KeyB',
  toolHalf: 'KeyH',
  toolBackstitch: 'KeyL',
  toolKnot: 'KeyK',
  toolFill: 'KeyG',
  toolEyedropper: 'KeyI',
  toolReplace: 'KeyR',
  toolEraser: 'KeyE',
  toggleUnderlay: 'F2',
  toggleHighlight: 'F3',
  toggleGrid: 'F4',
  toggleBottomPalette: 'F6',
  brushSmaller: 'BracketLeft',
  brushLarger: 'BracketRight',
};

const STORAGE_KEY = 'stitchstudio:hotkeys';

const CODE_LABELS: Record<string, string> = {
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  Semicolon: ';',
  Quote: "'",
  Comma: ',',
  Period: '.',
  Slash: '/',
  Minus: '-',
  Equal: '=',
  Backquote: '`',
  Space: 'Пробел',
};

export function formatHotkey(binding: string): string {
  if (!binding) return '—';
  return binding
    .split('+')
    .map((part) => {
      if (part === 'Alt') return 'Alt';
      if (part === 'Shift') return 'Shift';
      if (part === 'Ctrl') return 'Ctrl';
      if (CODE_LABELS[part]) return CODE_LABELS[part];
      if (part.startsWith('Key')) return part.slice(3);
      if (part.startsWith('Digit')) return part.slice(5);
      if (part.startsWith('Numpad')) return 'Num' + part.slice(6);
      return part;
    })
    .join(' + ');
}

/**
 * Convert a KeyboardEvent into a layout-independent binding string (uses event.code).
 * Works cleanly with both English and Russian keyboard layouts.
 */
export function eventToHotkey(e: KeyboardEvent): string | null {
  const { code } = e;
  if (
    !code ||
    code === 'ShiftLeft' ||
    code === 'ShiftRight' ||
    code === 'ControlLeft' ||
    code === 'ControlRight' ||
    code === 'AltLeft' ||
    code === 'AltRight' ||
    code === 'MetaLeft' ||
    code === 'MetaRight'
  ) {
    return null;
  }

  const parts: string[] = [];
  if (e.ctrlKey || e.metaKey) parts.push('Ctrl');
  if (e.altKey) parts.push('Alt');
  if (e.shiftKey) parts.push('Shift');
  parts.push(code);
  return parts.join('+');
}

export function loadHotkeys(): HotkeysMap {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_HOTKEYS };
    const parsed = JSON.parse(raw) as Partial<HotkeysMap>;
    const merged: HotkeysMap = { ...DEFAULT_HOTKEYS };
    for (const key of Object.keys(DEFAULT_HOTKEYS) as HotkeyActionId[]) {
      if (typeof parsed[key] === 'string') {
        merged[key] = parsed[key] as string;
      }
    }
    return merged;
  } catch {
    return { ...DEFAULT_HOTKEYS };
  }
}

export function saveHotkeys(map: HotkeysMap): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}
