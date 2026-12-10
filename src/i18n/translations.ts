// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
import type { Language } from "../types/Settings";

export interface TranslationDictionary {
  line: string;
  door: string;
  window: string;
  quickInteract: string;
  addLight: string;
  lightSettings: string;
  state: string;
  sight: string;
  passage: string;
  open: string;
  closed: string;
  passable: string;
  blocked: string;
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
  settings: string;
  language: string;
  roomDefault: string;
  roomLanguage: string;
  myLanguage: string;
  interactionDistance: string;
  limitInteractionDistance: string;
  distanceFt: string;
  unlimited: string;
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
}

const EN: TranslationDictionary = {
  line: "Line",
  door: "Door",
  window: "Window",
  quickInteract: "Quick Interact",
  addLight: "Add Light",
  lightSettings: "Light Settings",
  state: "State",
  sight: "Sight",
  passage: "Passage",
  open: "Open",
  closed: "Closed",
  passable: "Passable",
  blocked: "Blocked",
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
  settings: "Settings",
  language: "Language",
  roomDefault: "Room Default",
  roomLanguage: "Room Language",
  myLanguage: "My Language",
  interactionDistance: "Interaction Distance",
  limitInteractionDistance: "Limit Interaction Distance",
  distanceFt: "Distance (ft)",
  unlimited: "Unlimited",
  gmControls: "GM Controls",
  doorToggle: "Door Toggle",
  doorMenu: "Door Menu",
  windowMenu: "Window Menu",
  windowSight: "Window Sight",
  deleteOpening: "Delete Opening",
  doubleClickToDelete: "Double-click to Delete",
  toolShortcuts: "Tool Shortcuts",
  playerControls: "Player Controls",
  clickMode: "Click Mode",
  singleClick: "Single Click",
  doubleClick: "Double Click",
  quickInteractKey: "Quick Interact Key",
  bindingClick: "Click",
  bindingShiftClick: "Shift + Click",
  bindingCtrlClick: "Ctrl + Click",
  bindingAltClick: "Alt + Click",
  resetDefaults: "Reset Defaults",
  tooFar: "Too far to interact (max {distance} ft)",
};

const RU: TranslationDictionary = {
  line: "Линия",
  door: "Дверь",
  window: "Окно",
  quickInteract: "Быстрое действие",
  addLight: "Добавить свет",
  lightSettings: "Настройки света",
  state: "Состояние",
  sight: "Обзор",
  passage: "Проход",
  open: "Открыто",
  closed: "Закрыто",
  passable: "Проходимо",
  blocked: "Закрыт",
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
  settings: "Настройки",
  language: "Язык",
  roomDefault: "Язык комнаты",
  roomLanguage: "Язык комнаты",
  myLanguage: "Мой язык",
  interactionDistance: "Дистанция открытия",
  limitInteractionDistance: "Ограничить дистанцию",
  distanceFt: "Дистанция (фт.)",
  unlimited: "Без ограничений",
  gmControls: "Управление мастера",
  doorToggle: "Переключить дверь",
  doorMenu: "Меню двери",
  windowMenu: "Меню окна",
  windowSight: "Обзор окна",
  deleteOpening: "Удалить проём",
  doubleClickToDelete: "Удаление двойным кликом",
  toolShortcuts: "Клавиши инструментов",
  playerControls: "Управление игрока",
  clickMode: "Режим клика",
  singleClick: "Одиночный клик",
  doubleClick: "Двойной клик",
  quickInteractKey: "Клавиша взаимодействия",
  bindingClick: "Клик",
  bindingShiftClick: "Shift + Клик",
  bindingCtrlClick: "Ctrl + Клик",
  bindingAltClick: "Alt + Клик",
  resetDefaults: "Сбросить настройки",
  tooFar: "Слишком далеко (макс. {distance} фт.)",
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
      text = text.replace(`{${paramKey}}`, String(paramValue));
    }
  }
  return text;
}
