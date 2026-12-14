// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
// Assisted-by: Antigravity:gemini-4-neon (2026-12-14)
import type { Language } from "../types/Settings";

export interface TranslationDictionary {
  line: string;
  door: string;
  window: string;
  quickInteract: string;
  addLight: string;
  lightSettings: string;
  lightAngleFull: string;
  lightAngleCone: string;
  lightEdgeHard: string;
  lightEdgeSoft: string;
  lightTypePrimary: string;
  lightTypeSecondary: string;
  sightOpen: string;
  sightClosed: string;
  passageOpen: string;
  passageBlocked: string;
  open: string;
  closed: string;
  direction: string;
  directionBoth: string;
  directionUp: string;
  directionDown: string;
  locked: string;
  unlocked: string;
  secret: string;
  visible: string;
  delete: string;
  range: string;
  angle: string;
  edge: string;
  type: string;
  rotate: string;
  remove: string;
  removeLight: string;
  lightPrimaryTooltip: string;
  lightSecondaryTooltip: string;
  settings: string;
  language: string;
  roomDefault: string;
  roomLanguage: string;
  myLanguage: string;
  interactionDistance: string;
  limitInteractionDistance: string;
  distanceFt: string;
  bulkActions: string;
  bulkScopeAll: string;
  bulkScopeLocked: string;
  bulkScopeSecret: string;
  openAll: string;
  closeAll: string;
  gmControls: string;
  doorToggle: string;
  doorMenu: string;
  windowMenu: string;
  windowSight: string;
  deleteOpening: string;
  doubleClickToDelete: string;
  toolShortcuts: string;
  playerControls: string;
  clickMode: string;
  singleClick: string;
  doubleClick: string;
  quickInteractKey: string;
  bindingClick: string;
  bindingShiftClick: string;
  bindingCtrlClick: string;
  bindingAltClick: string;
  resetDefaults: string;
  tooFar: string;
  hotkeyConflictWarning: string;
  openingOverlapError: string;
  gmOnly: string;
}

const EN: TranslationDictionary = {
  line: "Line",
  door: "Door",
  window: "Window",
  quickInteract: "Quick Interact",
  addLight: "Add Light",
  lightSettings: "Light Settings",
  lightAngleFull: "360 degrees",
  lightAngleCone: "60 degree cone",
  lightEdgeHard: "Hard edge",
  lightEdgeSoft: "Soft edge",
  lightTypePrimary: "Primary vision",
  lightTypeSecondary: "Secondary light",
  open: "Open",
  closed: "Closed",
  sightOpen: "Sight Open",
  sightClosed: "Sight Closed",
  passageOpen: "Passage Open",
  passageBlocked: "Passage Blocked",
  direction: "Direction",
  directionBoth: "Both",
  directionUp: "Up",
  directionDown: "Down",
  locked: "Locked",
  unlocked: "Unlocked",
  secret: "Secret",
  visible: "Visible",
  delete: "Delete",
  range: "Range",
  angle: "Angle",
  edge: "Edge",
  type: "Type",
  rotate: "Rotate",
  remove: "Remove",
  removeLight: "Remove Light",
  lightPrimaryTooltip: "Primary vision: reveals fog on its own",
  lightSecondaryTooltip:
    "Secondary light: illuminates fog only when seen by a Primary light",
  settings: "Settings",
  language: "Language",
  roomDefault: "Room Default",
  roomLanguage: "Room Language",
  myLanguage: "My Language",
  interactionDistance: "Interaction Distance",
  limitInteractionDistance: "Limit Distance",
  distanceFt: "Distance",
  bulkActions: "Bulk Actions",
  bulkScopeAll: "All",
  bulkScopeLocked: "Locked",
  bulkScopeSecret: "Secret",
  openAll: "Open All",
  closeAll: "Close All",
  gmControls: "Hotkeys",
  doorToggle: "Door Toggle",
  doorMenu: "Door Menu",
  windowMenu: "Window Menu",
  windowSight: "Window Sight",
  deleteOpening: "Delete Opening",
  doubleClickToDelete: "Double-click to Delete",
  toolShortcuts: "Tool Shortcuts",
  playerControls: "Controls",
  clickMode: "Icon Click",
  singleClick: "Single",
  doubleClick: "Double",
  quickInteractKey: "Quick Interact",
  bindingClick: "Click",
  bindingShiftClick: "Shift + Click",
  bindingCtrlClick: "Ctrl + Click",
  bindingAltClick: "Alt + Click",
  resetDefaults: "Reset Defaults",
  tooFar: "Too Far",
  hotkeyConflictWarning: "Warning: duplicate hotkey or click bindings detected",
  openingOverlapError: "Cannot overlap an existing opening",
  gmOnly: "GM permissions required",
};

const RU: TranslationDictionary = {
  line: "Линия",
  door: "Дверь",
  window: "Окно",
  quickInteract: "Быстрое действие",
  addLight: "Добавить свет",
  lightSettings: "Настройки света",
  lightAngleFull: "360 градусов",
  lightAngleCone: "Конус 60 градусов",
  lightEdgeHard: "Чёткий край",
  lightEdgeSoft: "Мягкий край",
  lightTypePrimary: "Основное зрение",
  lightTypeSecondary: "Вторичный свет",
  open: "Открыто",
  closed: "Закрыто",
  sightOpen: "Обзор открыт",
  sightClosed: "Обзор закрыт",
  passageOpen: "Проход свободен",
  passageBlocked: "Проход закрыт",
  direction: "Направление",
  directionBoth: "Обе",
  directionUp: "Вверх",
  directionDown: "Вниз",
  locked: "Заперто",
  unlocked: "Не заперто",
  secret: "Скрыто",
  visible: "Видимо",
  delete: "Удалить",
  range: "Радиус",
  angle: "Угол",
  edge: "Край",
  type: "Тип",
  rotate: "Повернуть",
  remove: "Убрать",
  removeLight: "Убрать свет",
  lightPrimaryTooltip: "Основное зрение: самостоятельно рассеивает туман",
  lightSecondaryTooltip:
    "Вторичный свет: освещает туман только в прямой видимости основного зрения",
  settings: "Настройки",
  language: "Язык",
  roomDefault: "Язык комнаты",
  roomLanguage: "Язык комнаты",
  myLanguage: "Мой язык",
  interactionDistance: "Дистанция открытия",
  limitInteractionDistance: "Ограничить дистанцию",
  distanceFt: "Дистанция",
  bulkActions: "Массовое управление",
  bulkScopeAll: "Все",
  bulkScopeLocked: "Запертые",
  bulkScopeSecret: "Скрытые",
  openAll: "Открыть все",
  closeAll: "Закрыть все",
  gmControls: "Горячие клавиши",
  doorToggle: "Переключить дверь",
  doorMenu: "Меню двери",
  windowMenu: "Меню окна",
  windowSight: "Обзор окна",
  deleteOpening: "Удалить проём",
  doubleClickToDelete: "Удаление двойным кликом",
  toolShortcuts: "Клавиши инструментов",
  playerControls: "Управление",
  clickMode: "Клик по иконке",
  singleClick: "Одиночный",
  doubleClick: "Двойной",
  quickInteractKey: "Быстрое действие",
  bindingClick: "Клик",
  bindingShiftClick: "Shift + Клик",
  bindingCtrlClick: "Ctrl + Клик",
  bindingAltClick: "Alt + Клик",
  resetDefaults: "Сбросить настройки",
  tooFar: "Слишком далеко",
  hotkeyConflictWarning:
    "Внимание: обнаружены совпадающие привязки клавиш или кликов",
  openingOverlapError: "Нельзя разместить проём поверх существующего",
  gmOnly: "Требуются права мастера (GM)",
};

const DICTIONARIES: Record<Language, TranslationDictionary> = {
  en: EN,
  ru: RU,
};

export function t(
  lang: Language,
  key: keyof TranslationDictionary,
  params?: Record<string, string | number>
): string {
  const dict = DICTIONARIES[lang] ?? EN;
  let text = dict[key] ?? EN[key];
  if (params) {
    for (const [paramKey, paramValue] of Object.entries(params)) {
      text = text.split(`{${paramKey}}`).join(String(paramValue));
    }
  }
  return text;
}
