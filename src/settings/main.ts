// Assisted-by: Antigravity:gemini-4-carbon (2026-12-12)
import "./Settings.css";
import OBR from "@owlbear-rodeo/sdk";
import { t, TranslationDictionary } from "../i18n/translations";
import { applyBulkOpeningState, BulkOpeningScope, readOpenings } from "../types/Opening";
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
  debounce,
  SvgIconSpec,
} from "../ui/dom";
import { createNumberInput, NumberInputControl } from "../ui/numberInput";
import { getPluginId } from "../util/getPluginId";

// Assisted-by: Antigravity:gemini-4-neon (2026-12-12)
const ICON_CHEVRON_UP: SvgIconSpec = {
  viewBox: "0 0 16 16",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: "1.75",
  strokeLinecap: "round",
  strokeLinejoin: "round",
  children: [{ tag: "path", attrs: { d: "M4.5 9.5 8 6l3.5 3.5" } }],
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
  let closeActiveDropdown: (() => void) | null = null;

  const commitRoomMetadata = debounce((next: RoomSettings) => {
    if (!OBR.isAvailable || role !== "GM") {
      return;
    }
    void OBR.room.setMetadata({
      [ROOM_SETTINGS_KEY]: next,
    });
  }, 180);

  function updateRoomSettings(
    patch: Partial<RoomSettings>,
    immediate = true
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
    if (immediate) {
      commitRoomMetadata.cancel();
      if (OBR.isAvailable) {
        void OBR.room.setMetadata({ [ROOM_SETTINGS_KEY]: next });
      }
      render();
    } else {
      commitRoomMetadata(next);
    }
  }

  function updateGmControls(patch: Partial<GmControlsSettings>): void {
    gmControls = { ...gmControls, ...patch };
    saveGmControls(gmControls);
    notifySettingsChanged();
    render();
  }

  function updatePlayerControls(patch: Partial<PlayerControlsSettings>): void {
    playerControls = { ...playerControls, ...patch };
    savePlayerControls(playerControls);
    notifySettingsChanged();
    render();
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

  // Assisted-by: Antigravity:gemini-4-neon (2026-12-12)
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

    const labelId = `${options.id}-label`;
    const listId = `${options.id}-list`;

    const label = document.createElement("span");
    label.id = labelId;
    label.className = "ts-label";
    label.textContent = options.label;

    const wrap = document.createElement("div");
    wrap.className = options.wide
      ? "ts-select-wrap ts-select-wrap--wide"
      : "ts-select-wrap";

    const trigger = document.createElement("button");
    trigger.type = "button";
    trigger.id = options.id;
    trigger.className = "ts-select-trigger";
    trigger.setAttribute("role", "combobox");
    trigger.setAttribute("aria-haspopup", "listbox");
    trigger.setAttribute("aria-expanded", "false");
    trigger.setAttribute("aria-controls", listId);
    trigger.setAttribute("aria-labelledby", labelId);
    trigger.dataset.name = options.name;

    const currentItem =
      options.items.find((item) => item.value === options.value) ??
      options.items[0];
    const valueSpan = document.createElement("span");
    valueSpan.className = "ts-select-value";
    valueSpan.textContent = currentItem?.label ?? "";

    const chevron = createSvgIcon(ICON_CHEVRON_UP, "ts-select-chevron");
    trigger.append(valueSpan, chevron);

    const menu = document.createElement("div");
    menu.id = listId;
    menu.className = "ts-select-menu";
    menu.setAttribute("role", "listbox");
    menu.setAttribute("aria-labelledby", labelId);
    menu.hidden = true;

    const optionButtons: HTMLButtonElement[] = [];
    for (const item of options.items) {
      const optBtn = document.createElement("button");
      optBtn.type = "button";
      optBtn.className = "ts-select-option";
      optBtn.setAttribute("role", "option");
      optBtn.setAttribute(
        "aria-selected",
        item.value === options.value ? "true" : "false"
      );
      optBtn.dataset.value = item.value;
      optBtn.textContent = item.label;
      optBtn.addEventListener("click", () => {
        const nextVal = item.value;
        close();
        trigger.focus();
        if (nextVal !== options.value) {
          options.onChange(nextVal);
        }
      });
      optionButtons.push(optBtn);
      menu.appendChild(optBtn);
    }

    let isOpen = false;

    const onDocPointerDown = (event: PointerEvent) => {
      const targetNode = event.target as Node | null;
      if (targetNode && !wrap.contains(targetNode)) {
        close();
      }
    };

    const onDocKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        close();
        trigger.focus();
      } else if (event.key === "Tab") {
        close();
      }
    };

    const onViewportChange = (event: Event) => {
      const targetNode = event.target as Node | null;
      if (targetNode && menu.contains(targetNode)) {
        return;
      }
      close();
    };

    const close = () => {
      if (!isOpen) {
        return;
      }
      isOpen = false;
      menu.classList.remove("is-open");
      menu.hidden = true;
      trigger.setAttribute("aria-expanded", "false");
      document.removeEventListener("pointerdown", onDocPointerDown, true);
      document.removeEventListener("keydown", onDocKeyDown, true);
      window.removeEventListener("scroll", onViewportChange, true);
      window.removeEventListener("resize", onViewportChange);
      if (closeActiveDropdown === close) {
        closeActiveDropdown = null;
      }
    };

    const open = (focusLast = false) => {
      if (isOpen) {
        return;
      }
      closeActiveDropdown?.();
      isOpen = true;
      closeActiveDropdown = close;

      const rect = trigger.getBoundingClientRect();
      menu.style.minWidth = `${Math.max(Math.round(rect.width), 132)}px`;
      menu.style.top = "0px";
      menu.style.left = "0px";
      menu.hidden = false;
      menu.classList.remove("is-open");

      const menuWidth = menu.offsetWidth;
      const menuHeight = menu.offsetHeight;
      const left = Math.max(
        8,
        Math.min(rect.left, window.innerWidth - menuWidth - 8)
      );
      const spaceBelow = window.innerHeight - rect.bottom - 8;
      const spaceAbove = rect.top - 8;
      const openUpward = spaceBelow < menuHeight && spaceAbove > spaceBelow;

      menu.dataset.placement = openUpward ? "top" : "bottom";
      const top = openUpward
        ? Math.max(8, rect.top - menuHeight - 4)
        : Math.min(window.innerHeight - menuHeight - 8, rect.bottom + 4);

      menu.style.left = `${Math.round(left)}px`;
      menu.style.top = `${Math.round(top)}px`;
      trigger.setAttribute("aria-expanded", "true");

      document.addEventListener("pointerdown", onDocPointerDown, true);
      document.addEventListener("keydown", onDocKeyDown, true);
      window.addEventListener("scroll", onViewportChange, true);
      window.addEventListener("resize", onViewportChange);

      requestAnimationFrame(() => {
        if (isOpen) {
          menu.classList.add("is-open");
        }
      });

      const selectedBtn =
        optionButtons.find((b) => b.getAttribute("aria-selected") === "true") ??
        (focusLast
          ? optionButtons[optionButtons.length - 1]
          : optionButtons[0]);
      selectedBtn?.focus();
    };

    label.addEventListener("click", () => {
      trigger.focus();
      if (isOpen) {
        close();
      } else {
        open();
      }
    });

    trigger.addEventListener("click", () => {
      if (isOpen) {
        close();
      } else {
        open();
      }
    });

    trigger.addEventListener("keydown", (event) => {
      if (
        event.key === "ArrowDown" ||
        event.key === "Enter" ||
        event.key === " "
      ) {
        event.preventDefault();
        open(false);
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        open(true);
      }
    });

    menu.addEventListener("keydown", (event) => {
      const currentIdx = optionButtons.indexOf(
        document.activeElement as HTMLButtonElement
      );
      if (event.key === "ArrowDown") {
        event.preventDefault();
        const nextIdx =
          currentIdx < 0 ? 0 : (currentIdx + 1) % optionButtons.length;
        optionButtons[nextIdx]?.focus();
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        const prevIdx =
          currentIdx <= 0 ? optionButtons.length - 1 : currentIdx - 1;
        optionButtons[prevIdx]?.focus();
      } else if (event.key === "Home") {
        event.preventDefault();
        optionButtons[0]?.focus();
      } else if (event.key === "End") {
        event.preventDefault();
        optionButtons[optionButtons.length - 1]?.focus();
      } else if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        if (currentIdx >= 0) {
          optionButtons[currentIdx].click();
        }
      }
    });

    wrap.append(trigger, menu);
    row.append(label, wrap);
    return row;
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
          render();
        });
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
              updateGmControls({ [field]: val as ClickModifierBinding }),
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
            updateGmControls({ doubleClickDelete: checked }),
        })
      );

      const shortcutsSub = document.createElement("h3");
      shortcutsSub.className = "ts-section-title ts-section-title--sub";
      shortcutsSub.textContent = t(lang, "toolShortcuts");
      gmSection.appendChild(shortcutsSub);

      const shortcutsGrid = document.createElement("div");
      shortcutsGrid.className = "ts-grid-3";

      for (const [field, labelKey] of [
        ["doorShortcut", "door"],
        ["windowShortcut", "window"],
        ["lineShortcut", "line"],
      ] as const) {
        const cell = document.createElement("div");
        cell.className = "ts-field";
        const lbl = document.createElement("label");
        lbl.className = "ts-field-label";
        lbl.htmlFor = `ts-shortcut-${field}`;
        lbl.textContent = t(lang, labelKey);

        const inp = document.createElement("input");
        inp.id = `ts-shortcut-${field}`;
        inp.name = field;
        inp.type = "text";
        inp.maxLength = 1;
        inp.autocomplete = "off";
        inp.spellcheck = false;
        inp.className = "ts-input ts-input--key";
        inp.value = gmControls[field];
        inp.addEventListener("input", () => {
          const clean = sanitizeShortcut(inp.value, "");
          inp.value = clean;
          updateGmControls({ [field]: clean });
        });

        cell.append(lbl, inp);
        shortcutsGrid.appendChild(cell);
      }
      gmSection.appendChild(shortcutsGrid);

      if (findGmControlConflicts(gmControls).length > 0) {
        const warn = document.createElement("div");
        warn.className = "ts-warning-banner";
        warn.setAttribute("role", "status");
        warn.textContent = t(lang, "hotkeyConflictWarning");
        gmSection.appendChild(warn);
      }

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
        updatePlayerControls({ clickMode: modeVal })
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

    const quickInp = document.createElement("input");
    quickInp.id = "ts-quick-interact-key";
    quickInp.name = "quickInteractShortcut";
    quickInp.type = "text";
    quickInp.maxLength = 1;
    quickInp.autocomplete = "off";
    quickInp.spellcheck = false;
    quickInp.className = "ts-input ts-input--key-sm";
    quickInp.value = playerControls.quickInteractShortcut;
    quickInp.addEventListener("input", () => {
      const clean = sanitizeShortcut(quickInp.value, "");
      quickInp.value = clean;
      updatePlayerControls({ quickInteractShortcut: clean });
    });
    quickRow.append(quickLbl, quickInp);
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
      roomSettings = readRoomSettings(meta);
      render();
    });
  });
}

initSettings();
