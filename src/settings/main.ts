// Assisted-by: Antigravity:gemini-4-carbon (2026-12-12)
// Assisted-by: Antigravity:gemini-4-neon (2026-12-14)
import "../ui/theme.css";
import "./Settings.css";
import OBR from "@owlbear-rodeo/sdk";
import { t, TranslationDictionary } from "../i18n/translations";
import {
  applyBulkOpeningState,
  BulkOpeningScope,
  readOpenings,
} from "../types/Opening";
import {
  ClickModifierBinding,
  DEFAULT_GM_CONTROLS,
  DEFAULT_PLAYER_CONTROLS,
  DEFAULT_ROOM_SETTINGS,
  findGmControlConflicts,
  GmControlsSettings,
  loadGmControls,
  loadPlayerControls,
  loadUserLanguagePref,
  PlayerControlsSettings,
  readRoomSettings,
  resolveEffectiveLanguage,
  ROOM_SETTINGS_KEY,
  RoomSettings,
  sanitizeDistanceFt,
  sanitizeShortcut,
  saveGmControls,
  savePlayerControls,
  saveUserLanguagePref,
  SETTINGS_CHANGED_CHANNEL,
  UserLanguagePref,
} from "../types/Settings";
import {
  applyDocumentLanguage,
  applyObrTheme,
  createSvgIcon,
  SvgIconSpec,
} from "../ui/dom";
import { createNumberInput, NumberInputControl } from "../ui/numberInput";
import { getPluginId } from "../util/getPluginId";

// Assisted-by: Antigravity:gemini-4-neon (2026-12-12)
const SUPPORTS_BASE_SELECT =
  typeof CSS !== "undefined" &&
  typeof CSS.supports === "function" &&
  CSS.supports("appearance", "base-select");

const ICON_CHEVRON_DOWN: SvgIconSpec = {
  viewBox: "0 0 16 16",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: "1.75",
  strokeLinecap: "round",
  strokeLinejoin: "round",
  children: [{ tag: "path", attrs: { d: "M4.5 6.5 8 10l3.5-3.5" } }],
};

const BINDING_OPTIONS: {
  value: ClickModifierBinding;
  labelKey: keyof TranslationDictionary;
}[] = [
  { value: "click", labelKey: "bindingClick" },
  { value: "shift-click", labelKey: "bindingShiftClick" },
  { value: "ctrl-click", labelKey: "bindingCtrlClick" },
  { value: "alt-click", labelKey: "bindingAltClick" },
];

function notifySettingsChanged(): void {
  if (!OBR.isAvailable) {
    return;
  }
  void OBR.broadcast.sendMessage(
    SETTINGS_CHANGED_CHANNEL,
    {},
    { destination: "LOCAL" }
  );
}

function initSettings(): void {
  const rootEl = document.getElementById("root");
  if (!rootEl) {
    return;
  }

  let role: "GM" | "PLAYER" = "PLAYER";
  let roomSettings: RoomSettings = { ...DEFAULT_ROOM_SETTINGS };
  let gmControls: GmControlsSettings = loadGmControls();
  let playerControls: PlayerControlsSettings = loadPlayerControls();
  let userLangPref: UserLanguagePref = loadUserLanguagePref();
  let bulkScope: BulkOpeningScope = "all";
  let bulkBusy = false;
  let lastHeight = 0;
  let activeNumberControl: NumberInputControl | null = null;
  let conflictBannerEl: HTMLDivElement | null = null;
  let closeActiveDropdown: (() => void) | null = null;

  function updateRoomSettings(
    patch: Partial<RoomSettings>,
    rerender = true
  ): void {
    if (role !== "GM") {
      return;
    }
    const next: RoomSettings = {
      ...roomSettings,
      ...patch,
      interactionDistanceFt: sanitizeDistanceFt(
        patch.interactionDistanceFt ?? roomSettings.interactionDistanceFt
      ),
    };
    roomSettings = next;
    if (OBR.isAvailable) {
      void OBR.room.setMetadata({ [ROOM_SETTINGS_KEY]: next });
    }
    if (rerender) {
      render();
    }
  }

  function syncConflictBanner(): void {
    if (!conflictBannerEl) {
      return;
    }
    const hasConflict = findGmControlConflicts(gmControls).length > 0;
    conflictBannerEl.hidden = !hasConflict;
  }

  function updateGmControls(
    patch: Partial<GmControlsSettings>,
    rerender = true
  ): void {
    gmControls = { ...gmControls, ...patch };
    saveGmControls(gmControls);
    notifySettingsChanged();
    if (rerender) {
      render();
    } else {
      syncConflictBanner();
    }
  }

  function updatePlayerControls(
    patch: Partial<PlayerControlsSettings>,
    rerender = true
  ): void {
    playerControls = { ...playerControls, ...patch };
    savePlayerControls(playerControls);
    notifySettingsChanged();
    if (rerender) {
      render();
    }
  }

  async function handleBulkSetOpen(open: boolean): Promise<void> {
    if (role !== "GM" || bulkBusy || !OBR.isAvailable) {
      return;
    }
    bulkBusy = true;
    render();
    try {
      const fogItems = await OBR.scene.items.getItems(
        (item) => item.layer === "FOG"
      );
      const changedIds: string[] = [];
      for (const item of fogItems) {
        const openings = readOpenings(item.metadata);
        if (openings.length === 0) {
          continue;
        }
        const res = applyBulkOpeningState(openings, open, bulkScope);
        if (res.changed) {
          changedIds.push(item.id);
        }
      }
      if (changedIds.length > 0) {
        await OBR.scene.items.updateItems(changedIds, (drafts) => {
          for (const draft of drafts) {
            const openings = readOpenings(draft.metadata);
            const res = applyBulkOpeningState(openings, open, bulkScope);
            if (res.changed) {
              draft.metadata[getPluginId("openings")] = res.openings;
            }
          }
        });
      }
    } finally {
      bulkBusy = false;
      render();
    }
  }

  function syncActionHeight(container: HTMLElement): void {
    if (!OBR.isAvailable) {
      return;
    }
    const measured = Math.ceil(container.scrollHeight);
    if (measured > 0 && measured !== lastHeight) {
      lastHeight = measured;
      OBR.onReady(() => {
        void OBR.action.setHeight(measured);
      });
    }
  }

  // Assisted-by: Antigravity:gemini-4-neon (2026-12-14)
  function createSelectRow(options: {
    id: string;
    name: string;
    label: string;
    value: string;
    items: { value: string; label: string }[];
    wide?: boolean;
    onChange: (value: string) => void;
  }): HTMLDivElement {
    const row = document.createElement("div");
    row.className = "ts-row";

    const label = document.createElement("label");
    label.className = "ts-label";
    label.id = `${options.id}-label`;
    label.htmlFor = options.id;
    label.textContent = options.label;

    const wrap = document.createElement("div");
    wrap.className = options.wide
      ? "ts-select-wrap ts-select-wrap--wide"
      : "ts-select-wrap";

    if (SUPPORTS_BASE_SELECT) {
      const select = document.createElement("select");
      select.id = options.id;
      select.name = options.name;
      select.className = "ts-select";

      for (const item of options.items) {
        const opt = document.createElement("option");
        opt.value = item.value;
        opt.textContent = item.label;
        if (item.value === options.value) {
          opt.selected = true;
        }
        select.appendChild(opt);
      }

      select.addEventListener("change", () => {
        options.onChange(select.value);
      });

      const chevron = createSvgIcon(ICON_CHEVRON_DOWN, "ts-select-chevron");
      wrap.append(select, chevron);
      row.append(label, wrap);
      return row;
    }

    // Accessible listbox fallback for browsers lacking CSS appearance: base-select.
    let currentValue = options.value;
    let isOpen = false;
    let activeIndex = Math.max(
      0,
      options.items.findIndex((i) => i.value === currentValue)
    );
    const listboxId = `${options.id}-listbox`;

    const trigger = document.createElement("button");
    trigger.type = "button";
    trigger.id = options.id;
    trigger.className = "ts-select ts-select--custom";
    trigger.setAttribute("role", "combobox");
    trigger.setAttribute("aria-haspopup", "listbox");
    trigger.setAttribute("aria-expanded", "false");
    trigger.setAttribute("aria-controls", listboxId);
    trigger.setAttribute("aria-labelledby", `${label.id} ${options.id}`);

    const valueSpan = document.createElement("span");
    valueSpan.className = "ts-select-value";
    const selectedItem = options.items[activeIndex] ?? options.items[0];
    valueSpan.textContent = selectedItem ? selectedItem.label : "";

    const chevron = createSvgIcon(ICON_CHEVRON_DOWN, "ts-select-chevron");
    trigger.append(valueSpan, chevron);

    const menu = document.createElement("ul");
    menu.id = listboxId;
    menu.className = "ts-select-menu";
    menu.setAttribute("role", "listbox");
    menu.setAttribute("aria-labelledby", label.id);
    menu.hidden = true;

    const optionEls: HTMLLIElement[] = [];
    for (let i = 0; i < options.items.length; i++) {
      const item = options.items[i];
      const li = document.createElement("li");
      li.id = `${options.id}-opt-${i}`;
      li.className = "ts-select-option";
      li.setAttribute("role", "option");
      li.setAttribute(
        "aria-selected",
        item.value === currentValue ? "true" : "false"
      );
      li.dataset.value = item.value;
      li.textContent = item.label;
      li.addEventListener("pointerenter", () => setActiveIndex(i));
      li.addEventListener("click", (e) => {
        e.stopPropagation();
        commitSelection(i);
      });
      optionEls.push(li);
      menu.appendChild(li);
    }

    function setActiveIndex(idx: number): void {
      if (optionEls.length === 0) {
        return;
      }
      activeIndex = (idx + optionEls.length) % optionEls.length;
      for (let i = 0; i < optionEls.length; i++) {
        optionEls[i].classList.toggle("ts-select-option--active", i === activeIndex);
      }
      trigger.setAttribute("aria-activedescendant", optionEls[activeIndex].id);
      optionEls[activeIndex].scrollIntoView({ block: "nearest" });
    }

    function onDocPointerDown(e: PointerEvent): void {
      const target = e.target;
      if (
        target instanceof Node &&
        (wrap.contains(target) || menu.contains(target))
      ) {
        return;
      }
      closeMenu(false);
    }

    function onWindowReposition(): void {
      closeMenu(false);
    }

    function positionMenu(): void {
      const rect = trigger.getBoundingClientRect();
      menu.style.inlineSize = `${rect.width}px`;
      menu.style.left = `${Math.max(4, Math.min(window.innerWidth - rect.width - 4, rect.left))}px`;
      const menuHeight = Math.min(menu.scrollHeight || 160, 192);
      const spaceBelow = window.innerHeight - rect.bottom;
      if (spaceBelow < menuHeight + 8 && rect.top > menuHeight + 8) {
        menu.style.top = `${Math.max(4, rect.top - menuHeight - 4)}px`;
        menu.dataset.placement = "top";
      } else {
        menu.style.top = `${Math.max(4, Math.min(window.innerHeight - menuHeight - 4, rect.bottom + 4))}px`;
        menu.dataset.placement = "bottom";
      }
    }

    function openMenu(): void {
      if (isOpen) {
        return;
      }
      closeActiveDropdown?.();
      isOpen = true;
      closeActiveDropdown = () => closeMenu(false);
      trigger.setAttribute("aria-expanded", "true");
      menu.hidden = false;
      menu.removeAttribute("data-open");
      positionMenu();
      const selectedIdx = options.items.findIndex((i) => i.value === currentValue);
      setActiveIndex(selectedIdx >= 0 ? selectedIdx : 0);
      const activate = () => {
        if (isOpen) {
          menu.setAttribute("data-open", "true");
        }
      };
      if (typeof requestAnimationFrame === "function") {
        requestAnimationFrame(activate);
      } else {
        activate();
      }
      document.addEventListener("pointerdown", onDocPointerDown, true);
      window.addEventListener("resize", onWindowReposition);
      window.addEventListener("scroll", onWindowReposition, true);
    }

    function closeMenu(restoreFocus: boolean): void {
      if (!isOpen) {
        return;
      }
      isOpen = false;
      if (closeActiveDropdown !== null) {
        closeActiveDropdown = null;
      }
      document.removeEventListener("pointerdown", onDocPointerDown, true);
      window.removeEventListener("resize", onWindowReposition);
      window.removeEventListener("scroll", onWindowReposition, true);
      trigger.setAttribute("aria-expanded", "false");
      trigger.removeAttribute("aria-activedescendant");
      menu.removeAttribute("data-open");
      menu.hidden = true;
      if (restoreFocus) {
        trigger.focus();
      }
    }

    function commitSelection(idx: number): void {
      const chosen = options.items[idx];
      if (!chosen) {
        return;
      }
      closeMenu(true);
      if (chosen.value === currentValue) {
        return;
      }
      currentValue = chosen.value;
      valueSpan.textContent = chosen.label;
      for (let i = 0; i < optionEls.length; i++) {
        optionEls[i].setAttribute("aria-selected", i === idx ? "true" : "false");
      }
      options.onChange(chosen.value);
    }

    trigger.addEventListener("click", () => {
      if (isOpen) {
        closeMenu(true);
      } else {
        openMenu();
      }
    });

    trigger.addEventListener("keydown", (e) => {
      if (!isOpen) {
        if (
          e.key === "ArrowDown" ||
          e.key === "ArrowUp" ||
          e.key === "Enter" ||
          e.key === " "
        ) {
          e.preventDefault();
          openMenu();
        }
        return;
      }
      switch (e.key) {
        case "ArrowDown":
          e.preventDefault();
          setActiveIndex(activeIndex + 1);
          break;
        case "ArrowUp":
          e.preventDefault();
          setActiveIndex(activeIndex - 1);
          break;
        case "Home":
          e.preventDefault();
          setActiveIndex(0);
          break;
        case "End":
          e.preventDefault();
          setActiveIndex(optionEls.length - 1);
          break;
        case "Enter":
        case " ":
          e.preventDefault();
          commitSelection(activeIndex);
          break;
        case "Escape":
          e.preventDefault();
          closeMenu(true);
          break;
        case "Tab":
          closeMenu(false);
          break;
      }
    });

    wrap.append(trigger, menu);
    row.append(label, wrap);
    return row;
  }

  // Assisted-by: Antigravity:gemini-4-neon (2026-12-14)
  function createKeycapInput(options: {
    id: string;
    name: string;
    value: string;
    onInput: (clean: string) => void;
  }): HTMLDivElement {
    const keycap = document.createElement("div");
    keycap.className = "ts-keycap";

    const glyph = document.createElement("span");
    glyph.className = "ts-keycap-glyph";
    glyph.setAttribute("aria-hidden", "true");
    glyph.textContent = options.value;

    const inp = document.createElement("input");
    inp.id = options.id;
    inp.name = options.name;
    inp.type = "text";
    inp.maxLength = 1;
    inp.autocomplete = "off";
    inp.spellcheck = false;
    inp.className = "ts-keycap-input";
    inp.value = options.value;

    inp.addEventListener("focus", () => {
      inp.select();
    });
    inp.addEventListener("input", () => {
      const clean = sanitizeShortcut(inp.value, "");
      inp.value = clean;
      glyph.textContent = clean;
      options.onInput(clean);
    });

    keycap.append(glyph, inp);
    return keycap;
  }

  function createDivider(): HTMLHRElement {
    const hr = document.createElement("hr");
    hr.className = "ts-divider";
    return hr;
  }

  function createSection(title: string): {
    section: HTMLElement;
  } {
    const section = document.createElement("section");
    section.className = "ts-section";
    const heading = document.createElement("h2");
    heading.className = "ts-section-title";
    heading.textContent = title;
    section.appendChild(heading);
    return { section };
  }

  function createSwitchRow(options: {
    id: string;
    name: string;
    label: string;
    checked: boolean;
    onChange: (checked: boolean) => void;
  }): HTMLDivElement {
    const row = document.createElement("div");
    row.className = "ts-row";

    const label = document.createElement("label");
    label.className = "ts-label";
    label.htmlFor = options.id;
    label.textContent = options.label;

    const input = document.createElement("input");
    input.id = options.id;
    input.name = options.name;
    input.type = "checkbox";
    input.setAttribute("role", "switch");
    input.className = "ts-switch";
    input.checked = options.checked;
    input.addEventListener("change", () => options.onChange(input.checked));

    row.append(label, input);
    return row;
  }

  function render(): void {
    closeActiveDropdown?.();
    closeActiveDropdown = null;
    activeNumberControl?.destroy();
    activeNumberControl = null;
    conflictBannerEl = null;

    const lang = resolveEffectiveLanguage(roomSettings, userLangPref);
    applyDocumentLanguage(lang);

    const container = document.createElement("main");
    container.className = "ts-settings";

    const header = document.createElement("header");
    header.className = "ts-header";
    const h1 = document.createElement("h1");
    h1.className = "ts-h1";
    h1.textContent = "True Sightlines";
    const sub = document.createElement("span");
    sub.className = "ts-subtitle";
    sub.textContent = t(lang, "settings");
    header.append(h1, sub);
    container.appendChild(header);

    const form = document.createElement("form");
    form.className = "ts-form";
    form.addEventListener("submit", (e) => e.preventDefault());

    form.appendChild(createDivider());

    // Language section
    const { section: langSection } = createSection(t(lang, "language"));

    if (role === "GM") {
      const roomLangRow = document.createElement("div");
      roomLangRow.className = "ts-row";
      const roomLangLabel = document.createElement("span");
      roomLangLabel.id = "ts-room-lang-label";
      roomLangLabel.className = "ts-label";
      roomLangLabel.textContent = t(lang, "roomLanguage");

      const seg = document.createElement("div");
      seg.className = "ts-seg-group";
      seg.setAttribute("role", "group");
      seg.setAttribute("aria-labelledby", "ts-room-lang-label");

      for (const code of ["en", "ru"] as const) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "ts-seg-btn";
        btn.textContent = code.toUpperCase();
        btn.setAttribute(
          "aria-pressed",
          roomSettings.defaultLanguage === code ? "true" : "false"
        );
        btn.addEventListener("click", () =>
          updateRoomSettings({ defaultLanguage: code }, true)
        );
        seg.appendChild(btn);
      }

      roomLangRow.append(roomLangLabel, seg);
      langSection.appendChild(roomLangRow);
    }

    langSection.appendChild(
      createSelectRow({
        id: "ts-my-language",
        name: "myLanguage",
        label: t(lang, "myLanguage"),
        value: userLangPref,
        wide: true,
        items: [
          { value: "room", label: t(lang, "roomDefault") },
          { value: "en", label: "English" },
          { value: "ru", label: "Русский" },
        ],
        onChange: (val) => {
          userLangPref = val as UserLanguagePref;
          saveUserLanguagePref(userLangPref);
          notifySettingsChanged();
          render();
        },
      })
    );
    form.appendChild(langSection);

    if (role === "GM") {
      // Interaction Distance section
      form.appendChild(createDivider());
      const { section: distSection } = createSection(
        t(lang, "interactionDistance")
      );

      distSection.appendChild(
        createSwitchRow({
          id: "ts-limit-distance",
          name: "limitDistance",
          label: t(lang, "limitInteractionDistance"),
          checked: roomSettings.interactionDistanceEnabled,
          onChange: (checked) =>
            updateRoomSettings({ interactionDistanceEnabled: checked }, true),
        })
      );

      if (roomSettings.interactionDistanceEnabled) {
        const num = createNumberInput({
          id: "ts-distance-ft",
          name: "distanceFt",
          label: t(lang, "distanceFt"),
          value: roomSettings.interactionDistanceFt,
          min: 1,
          step: 5,
          unit: "ft",
          debounceMs: 180,
          inline: true,
          numberToText: (v) => `${Math.round(v * 100) / 100}`,
          onChange: (val) =>
            updateRoomSettings({ interactionDistanceFt: val }, false),
        });
        activeNumberControl = num;
        distSection.appendChild(num.element);
      }
      form.appendChild(distSection);

      // Bulk Actions section
      form.appendChild(createDivider());
      const { section: bulkSection } = createSection(t(lang, "bulkActions"));

      const scopeGroup = document.createElement("div");
      scopeGroup.className = "ts-seg-group ts-seg-group--full";
      scopeGroup.setAttribute("role", "group");
      scopeGroup.setAttribute("aria-label", t(lang, "bulkActions"));

      const scopeButtons: { val: BulkOpeningScope; btn: HTMLButtonElement }[] =
        [];
      for (const scope of [
        { val: "all", key: "bulkScopeAll" },
        { val: "locked", key: "bulkScopeLocked" },
        { val: "secret", key: "bulkScopeSecret" },
      ] as const) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "ts-seg-btn";
        btn.textContent = t(lang, scope.key);
        btn.setAttribute(
          "aria-pressed",
          bulkScope === scope.val ? "true" : "false"
        );
        btn.addEventListener("click", () => {
          bulkScope = scope.val;
          for (const entry of scopeButtons) {
            entry.btn.setAttribute(
              "aria-pressed",
              entry.val === bulkScope ? "true" : "false"
            );
          }
        });
        scopeButtons.push({ val: scope.val, btn });
        scopeGroup.appendChild(btn);
      }
      bulkSection.appendChild(scopeGroup);

      const bulkBtns = document.createElement("div");
      bulkBtns.className = "ts-action-row";
      const openAllBtn = document.createElement("button");
      openAllBtn.type = "button";
      openAllBtn.className = "ts-btn ts-btn--success";
      openAllBtn.disabled = bulkBusy;
      openAllBtn.textContent = t(lang, "openAll");
      openAllBtn.addEventListener("click", () => void handleBulkSetOpen(true));

      const closeAllBtn = document.createElement("button");
      closeAllBtn.type = "button";
      closeAllBtn.className = "ts-btn ts-btn--warning";
      closeAllBtn.disabled = bulkBusy;
      closeAllBtn.textContent = t(lang, "closeAll");
      closeAllBtn.addEventListener(
        "click",
        () => void handleBulkSetOpen(false)
      );

      bulkBtns.append(openAllBtn, closeAllBtn);
      bulkSection.appendChild(bulkBtns);
      form.appendChild(bulkSection);

      // GM Controls section
      form.appendChild(createDivider());
      const { section: gmSection } = createSection(t(lang, "gmControls"));

      const bindingFields = [
        ["doorToggle", "doorToggle"],
        ["doorMenu", "doorMenu"],
        ["windowSightToggle", "windowSight"],
        ["windowMenu", "windowMenu"],
        ["deleteOpening", "deleteOpening"],
      ] as const;

      for (const [field, labelKey] of bindingFields) {
        gmSection.appendChild(
          createSelectRow({
            id: `ts-gm-${field}`,
            name: field,
            label: t(lang, labelKey),
            value: gmControls[field],
            items: BINDING_OPTIONS.map((opt) => ({
              value: opt.value,
              label: t(lang, opt.labelKey),
            })),
            onChange: (val) =>
              updateGmControls({ [field]: val as ClickModifierBinding }, true),
          })
        );
      }

      gmSection.appendChild(
        createSwitchRow({
          id: "ts-double-click-delete",
          name: "doubleClickDelete",
          label: t(lang, "doubleClickToDelete"),
          checked: gmControls.doubleClickDelete,
          onChange: (checked) =>
            updateGmControls({ doubleClickDelete: checked }, true),
        })
      );

      const shortcutsSub = document.createElement("h3");
      shortcutsSub.className = "ts-section-title ts-section-title--sub";
      shortcutsSub.textContent = t(lang, "toolShortcuts");
      gmSection.appendChild(shortcutsSub);

      const shortcutsGrid = document.createElement("div");
      shortcutsGrid.className = "ts-shortcuts-grid";

      for (const [field, labelKey] of [
        ["doorShortcut", "door"],
        ["windowShortcut", "window"],
        ["lineShortcut", "line"],
      ] as const) {
        const cell = document.createElement("div");
        cell.className = "ts-shortcut-cell";
        const lbl = document.createElement("label");
        lbl.className = "ts-shortcut-label";
        lbl.htmlFor = `ts-shortcut-${field}`;
        lbl.textContent = t(lang, labelKey);

        const keycap = createKeycapInput({
          id: `ts-shortcut-${field}`,
          name: field,
          value: gmControls[field],
          onInput: (clean) => updateGmControls({ [field]: clean }, false),
        });

        cell.append(lbl, keycap);
        shortcutsGrid.appendChild(cell);
      }
      gmSection.appendChild(shortcutsGrid);

      const warn = document.createElement("div");
      warn.className = "ts-warning-banner";
      warn.setAttribute("role", "status");
      warn.textContent = t(lang, "hotkeyConflictWarning");
      warn.hidden = findGmControlConflicts(gmControls).length === 0;
      conflictBannerEl = warn;
      gmSection.appendChild(warn);

      form.appendChild(gmSection);
    }

    // Player Controls section
    form.appendChild(createDivider());
    const { section: playerSection } = createSection(t(lang, "playerControls"));

    const clickRow = document.createElement("div");
    clickRow.className = "ts-row";
    const clickLabel = document.createElement("span");
    clickLabel.id = "ts-click-mode-label";
    clickLabel.className = "ts-label";
    clickLabel.textContent = t(lang, "clickMode");

    const clickSeg = document.createElement("div");
    clickSeg.className = "ts-seg-group";
    clickSeg.setAttribute("role", "group");
    clickSeg.setAttribute("aria-labelledby", "ts-click-mode-label");

    for (const [modeVal, modeKey] of [
      ["single", "singleClick"],
      ["double", "doubleClick"],
    ] as const) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "ts-seg-btn";
      btn.textContent = t(lang, modeKey);
      btn.setAttribute(
        "aria-pressed",
        playerControls.clickMode === modeVal ? "true" : "false"
      );
      btn.addEventListener("click", () =>
        updatePlayerControls({ clickMode: modeVal }, true)
      );
      clickSeg.appendChild(btn);
    }
    clickRow.append(clickLabel, clickSeg);
    playerSection.appendChild(clickRow);

    const quickRow = document.createElement("div");
    quickRow.className = "ts-row";
    const quickLbl = document.createElement("label");
    quickLbl.className = "ts-label";
    quickLbl.htmlFor = "ts-quick-interact-key";
    quickLbl.textContent = t(lang, "quickInteractKey");

    const quickKeycap = createKeycapInput({
      id: "ts-quick-interact-key",
      name: "quickInteractShortcut",
      value: playerControls.quickInteractShortcut,
      onInput: (clean) =>
        updatePlayerControls({ quickInteractShortcut: clean }, false),
    });
    quickRow.append(quickLbl, quickKeycap);
    playerSection.appendChild(quickRow);
    form.appendChild(playerSection);

    const resetBtn = document.createElement("button");
    resetBtn.type = "button";
    resetBtn.className = "ts-btn ts-btn--ghost";
    resetBtn.textContent = t(lang, "resetDefaults");
    resetBtn.addEventListener("click", () => {
      gmControls = { ...DEFAULT_GM_CONTROLS };
      playerControls = { ...DEFAULT_PLAYER_CONTROLS };
      saveGmControls(gmControls);
      savePlayerControls(playerControls);
      notifySettingsChanged();
      render();
    });
    form.appendChild(resetBtn);

    container.appendChild(form);
    rootEl!.replaceChildren(container);
    syncActionHeight(container);
  }

  // Render synchronously on frame 1 from local cache before OBR ready completes.
  render();

  window.addEventListener("pagehide", () => {
    closeActiveDropdown?.();
    activeNumberControl?.flush();
  });

  if (typeof ResizeObserver !== "undefined") {
    const observer = new ResizeObserver(() => {
      const first = rootEl.firstElementChild;
      if (first instanceof HTMLElement) {
        syncActionHeight(first);
      }
    });
    observer.observe(rootEl);
  }

  if (!OBR.isAvailable) {
    return;
  }

  OBR.onReady(() => {
    void OBR.theme.getTheme().then(applyObrTheme);
    OBR.theme.onChange(applyObrTheme);

    void Promise.all([OBR.player.getRole(), OBR.room.getMetadata()]).then(
      ([actualRole, meta]) => {
        role = actualRole;
        roomSettings = readRoomSettings(meta);
        render();
      }
    );

    OBR.player.onChange((player) => {
      if (player.role !== role) {
        role = player.role;
        render();
      }
    });

    OBR.room.onMetadataChange((meta) => {
      const prev = roomSettings;
      roomSettings = readRoomSettings(meta);
      if (
        activeNumberControl &&
        document.activeElement === activeNumberControl.input &&
        prev.interactionDistanceEnabled ===
          roomSettings.interactionDistanceEnabled &&
        prev.defaultLanguage === roomSettings.defaultLanguage
      ) {
        activeNumberControl.setValue(roomSettings.interactionDistanceFt);
        return;
      }
      render();
    });
  });
}

initSettings();
