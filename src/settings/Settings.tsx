// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
import { useEffect, useRef, useState } from "react";
import OBR from "@owlbear-rodeo/sdk";
import Button from "@mui/material/Button";
import Divider from "@mui/material/Divider";
import FormControl from "@mui/material/FormControl";
import FormControlLabel from "@mui/material/FormControlLabel";
import InputAdornment from "@mui/material/InputAdornment";
import MenuItem from "@mui/material/MenuItem";
import Select from "@mui/material/Select";
import Stack from "@mui/material/Stack";
import Switch from "@mui/material/Switch";
import TextField from "@mui/material/TextField";
import ToggleButton from "@mui/material/ToggleButton";
import ToggleButtonGroup from "@mui/material/ToggleButtonGroup";
import Typography from "@mui/material/Typography";
import styled from "@mui/material/styles/styled";
import NumberField from "../menu/util/NumberField";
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
  GmControlsSettings,
  Language,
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
import { getPluginId } from "../util/getPluginId";

const SectionTitle = styled(Typography)(({ theme }) => ({
  fontSize: "0.7rem",
  fontWeight: 700,
  letterSpacing: "0.06em",
  textTransform: "uppercase",
  color: theme.palette.text.secondary,
}));

const FieldLabel = styled(Typography)(({ theme }) => ({
  fontSize: "0.8rem",
  color: theme.palette.text.primary,
  whiteSpace: "nowrap",
}));

const SELECT_ARROW_SX = {
  "& .MuiSelect-icon": {
    transform: "rotate(180deg)",
    transition: "transform 0.15s ease",
  },
  "& .MuiSelect-iconOpen": {
    transform: "rotate(0deg)",
  },
} as const;

const BINDING_OPTIONS: {
  value: ClickModifierBinding;
  labelKey: keyof TranslationDictionary;
}[] = [
  { value: "click", labelKey: "bindingClick" },
  { value: "shift-click", labelKey: "bindingShiftClick" },
  { value: "ctrl-click", labelKey: "bindingCtrlClick" },
  { value: "alt-click", labelKey: "bindingAltClick" },
];

function notifySettingsChanged() {
  void OBR.broadcast.sendMessage(
    SETTINGS_CHANGED_CHANNEL,
    {},
    { destination: "LOCAL" }
  );
}

export function Settings() {
  const [role, setRole] = useState<"GM" | "PLAYER">("PLAYER");
  const [roomSettings, setRoomSettings] = useState<RoomSettings>(
    DEFAULT_ROOM_SETTINGS
  );
  const [gmControls, setGmControls] = useState<GmControlsSettings>(() =>
    loadGmControls()
  );
  const [playerControls, setPlayerControls] = useState<PlayerControlsSettings>(
    () => loadPlayerControls()
  );
  const [userLangPref, setUserLangPref] = useState<UserLanguagePref>(() =>
    loadUserLanguagePref()
  );
  const [bulkScope, setBulkScope] = useState<BulkOpeningScope>("all");
  const [bulkBusy, setBulkBusy] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let mounted = true;
    void Promise.all([OBR.player.getRole(), OBR.room.getMetadata()]).then(
      ([r, meta]) => {
        if (mounted) {
          setRole(r);
          setRoomSettings(readRoomSettings(meta));
        }
      }
    );

    const unsubPlayer = OBR.player.onChange((player) => {
      if (mounted) {
        setRole(player.role);
      }
    });
    const unsubRoom = OBR.room.onMetadataChange((meta) => {
      if (mounted) {
        setRoomSettings(readRoomSettings(meta));
      }
    });

    return () => {
      mounted = false;
      unsubPlayer();
      unsubRoom();
    };
  }, []);

  useEffect(() => {
    const el = rootRef.current;
    if (!el) {
      return;
    }
    let lastHeight = 0;
    const updateHeight = () => {
      const measured = Math.ceil(el.scrollHeight);
      if (measured > 0 && measured !== lastHeight) {
        lastHeight = measured;
        void OBR.action.setHeight(measured);
      }
    };
    updateHeight();
    const observer = new ResizeObserver(updateHeight);
    observer.observe(el);
    return () => observer.disconnect();
  }, [role, roomSettings.interactionDistanceEnabled]);

  const lang = resolveEffectiveLanguage(roomSettings, userLangPref);

  async function updateRoomSettings(patch: Partial<RoomSettings>) {
    const next: RoomSettings = {
      ...roomSettings,
      ...patch,
      interactionDistanceFt: sanitizeDistanceFt(
        patch.interactionDistanceFt ?? roomSettings.interactionDistanceFt
      ),
    };
    setRoomSettings(next);
    await OBR.room.setMetadata({
      [ROOM_SETTINGS_KEY]: next,
    });
  }

  function updateGmControls(patch: Partial<GmControlsSettings>) {
    const next: GmControlsSettings = {
      ...gmControls,
      ...patch,
    };
    setGmControls(next);
    saveGmControls(next);
    notifySettingsChanged();
  }

  function updatePlayerControls(patch: Partial<PlayerControlsSettings>) {
    const next: PlayerControlsSettings = {
      ...playerControls,
      ...patch,
    };
    setPlayerControls(next);
    savePlayerControls(next);
    notifySettingsChanged();
  }

  function handleUserLangChange(pref: UserLanguagePref) {
    setUserLangPref(pref);
    saveUserLanguagePref(pref);
    notifySettingsChanged();
  }

  async function handleBulkSetOpen(open: boolean) {
    if (role !== "GM" || bulkBusy) {
      return;
    }
    setBulkBusy(true);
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
      setBulkBusy(false);
    }
  }

  function handleResetLocal() {
    setGmControls(DEFAULT_GM_CONTROLS);
    setPlayerControls(DEFAULT_PLAYER_CONTROLS);
    saveGmControls(DEFAULT_GM_CONTROLS);
    savePlayerControls(DEFAULT_PLAYER_CONTROLS);
    notifySettingsChanged();
  }

  return (
    <Stack ref={rootRef} px={2} py={1.5} gap={1.5}>
      <Stack
        direction="row"
        alignItems="center"
        justifyContent="space-between"
      >
        <Typography variant="subtitle1" fontWeight={700}>
          True Sightlines
        </Typography>
        <Typography variant="caption" color="text.secondary">
          {t(lang, "settings")}
        </Typography>
      </Stack>

      <Divider />

      <Stack gap={1}>
        <SectionTitle>{t(lang, "language")}</SectionTitle>
        {role === "GM" && (
          <Stack
            direction="row"
            alignItems="center"
            justifyContent="space-between"
            gap={1}
          >
            <FieldLabel>{t(lang, "roomLanguage")}</FieldLabel>
            <ToggleButtonGroup
              exclusive
              size="small"
              value={roomSettings.defaultLanguage}
              onChange={(_, v: Language | null) =>
                v && void updateRoomSettings({ defaultLanguage: v })
              }
            >
              <ToggleButton value="en">EN</ToggleButton>
              <ToggleButton value="ru">RU</ToggleButton>
            </ToggleButtonGroup>
          </Stack>
        )}
        <Stack
          direction="row"
          alignItems="center"
          justifyContent="space-between"
          gap={1}
        >
          <FieldLabel>{t(lang, "myLanguage")}</FieldLabel>
          <FormControl size="small" sx={{ minWidth: 145 }}>
            <Select
              value={userLangPref}
              sx={SELECT_ARROW_SX}
              onChange={(e) =>
                handleUserLangChange(e.target.value as UserLanguagePref)
              }
            >
              <MenuItem value="room">{t(lang, "roomDefault")}</MenuItem>
              <MenuItem value="en">English</MenuItem>
              <MenuItem value="ru">Русский</MenuItem>
            </Select>
          </FormControl>
        </Stack>
      </Stack>

      {role === "GM" && (
        <>
          <Divider />
          <Stack gap={1}>
            <SectionTitle>{t(lang, "interactionDistance")}</SectionTitle>
            <FormControlLabel
              control={
                <Switch
                  size="small"
                  checked={roomSettings.interactionDistanceEnabled}
                  onChange={(_, checked) =>
                    void updateRoomSettings({
                      interactionDistanceEnabled: checked,
                    })
                  }
                />
              }
              label={
                <FieldLabel>{t(lang, "limitInteractionDistance")}</FieldLabel>
              }
              sx={{ m: 0, justifyContent: "space-between", width: "100%" }}
              labelPlacement="start"
            />
            {roomSettings.interactionDistanceEnabled && (
              <NumberField
                label={t(lang, "distanceFt")}
                size="small"
                min={1}
                step={5}
                value={roomSettings.interactionDistanceFt}
                numberToText={(v) => `${Math.round(v * 100) / 100}`}
                onChange={(val) =>
                  void updateRoomSettings({ interactionDistanceFt: val })
                }
                slotProps={{
                  input: {
                    endAdornment: (
                      <InputAdornment position="end">ft</InputAdornment>
                    ),
                  },
                }}
              />
            )}
          </Stack>

          <Divider />

          <Stack gap={1}>
            <SectionTitle>{t(lang, "bulkActions")}</SectionTitle>
            <ToggleButtonGroup
              exclusive
              fullWidth
              size="small"
              value={bulkScope}
              onChange={(_, v: BulkOpeningScope | null) => v && setBulkScope(v)}
            >
              <ToggleButton value="all" sx={{ py: 0.4, fontSize: "0.72rem" }}>
                {t(lang, "bulkScopeAll")}
              </ToggleButton>
              <ToggleButton
                value="locked"
                sx={{ py: 0.4, fontSize: "0.72rem" }}
              >
                {t(lang, "bulkScopeLocked")}
              </ToggleButton>
              <ToggleButton
                value="secret"
                sx={{ py: 0.4, fontSize: "0.72rem" }}
              >
                {t(lang, "bulkScopeSecret")}
              </ToggleButton>
            </ToggleButtonGroup>
            <Stack direction="row" gap={1}>
              <Button
                fullWidth
                size="small"
                variant="outlined"
                color="success"
                disabled={bulkBusy}
                onClick={() => void handleBulkSetOpen(true)}
              >
                {t(lang, "openAll")}
              </Button>
              <Button
                fullWidth
                size="small"
                variant="outlined"
                color="warning"
                disabled={bulkBusy}
                onClick={() => void handleBulkSetOpen(false)}
              >
                {t(lang, "closeAll")}
              </Button>
            </Stack>
          </Stack>

          <Divider />

          <Stack gap={1}>
            <SectionTitle>{t(lang, "gmControls")}</SectionTitle>

            {(
              [
                ["doorToggle", "doorToggle"],
                ["doorMenu", "doorMenu"],
                ["windowSightToggle", "windowSight"],
                ["windowMenu", "windowMenu"],
                ["deleteOpening", "deleteOpening"],
              ] as const
            ).map(([field, labelKey]) => (
              <Stack
                key={field}
                direction="row"
                alignItems="center"
                justifyContent="space-between"
                gap={1}
              >
                <FieldLabel>{t(lang, labelKey)}</FieldLabel>
                <FormControl size="small" sx={{ minWidth: 132 }}>
                  <Select
                    value={gmControls[field]}
                    sx={SELECT_ARROW_SX}
                    onChange={(e) =>
                      updateGmControls({
                        [field]: e.target.value as ClickModifierBinding,
                      })
                    }
                  >
                    {BINDING_OPTIONS.map((opt) => (
                      <MenuItem key={opt.value} value={opt.value}>
                        {t(lang, opt.labelKey)}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
              </Stack>
            ))}

            <FormControlLabel
              control={
                <Switch
                  size="small"
                  checked={gmControls.doubleClickDelete}
                  onChange={(_, checked) =>
                    updateGmControls({ doubleClickDelete: checked })
                  }
                />
              }
              label={
                <FieldLabel>{t(lang, "doubleClickToDelete")}</FieldLabel>
              }
              sx={{ m: 0, justifyContent: "space-between", width: "100%" }}
              labelPlacement="start"
            />

            <SectionTitle sx={{ mt: 0.5 }}>
              {t(lang, "toolShortcuts")}
            </SectionTitle>
            <Stack direction="row" gap={1}>
              <TextField
                fullWidth
                label={t(lang, "door")}
                size="small"
                value={gmControls.doorShortcut}
                onChange={(e) =>
                  updateGmControls({
                    doorShortcut: sanitizeShortcut(e.target.value, ""),
                  })
                }
                slotProps={{
                  inputLabel: { shrink: true },
                  htmlInput: { maxLength: 1, style: { textAlign: "center" } },
                }}
              />
              <TextField
                fullWidth
                label={t(lang, "window")}
                size="small"
                value={gmControls.windowShortcut}
                onChange={(e) =>
                  updateGmControls({
                    windowShortcut: sanitizeShortcut(e.target.value, ""),
                  })
                }
                slotProps={{
                  inputLabel: { shrink: true },
                  htmlInput: { maxLength: 1, style: { textAlign: "center" } },
                }}
              />
              <TextField
                fullWidth
                label={t(lang, "line")}
                size="small"
                value={gmControls.lineShortcut}
                onChange={(e) =>
                  updateGmControls({
                    lineShortcut: sanitizeShortcut(e.target.value, ""),
                  })
                }
                slotProps={{
                  inputLabel: { shrink: true },
                  htmlInput: { maxLength: 1, style: { textAlign: "center" } },
                }}
              />
            </Stack>
          </Stack>
        </>
      )}

      <Divider />

      <Stack gap={1}>
        <SectionTitle>{t(lang, "playerControls")}</SectionTitle>
        <Stack
          direction="row"
          alignItems="center"
          justifyContent="space-between"
          gap={1}
        >
          <FieldLabel>{t(lang, "clickMode")}</FieldLabel>
          <ToggleButtonGroup
            exclusive
            size="small"
            value={playerControls.clickMode}
            onChange={(_, v: "single" | "double" | null) =>
              v && updatePlayerControls({ clickMode: v })
            }
          >
            <ToggleButton
              value="single"
              sx={{ px: 1.25, py: 0.4, fontSize: "0.72rem" }}
            >
              {t(lang, "singleClick")}
            </ToggleButton>
            <ToggleButton
              value="double"
              sx={{ px: 1.25, py: 0.4, fontSize: "0.72rem" }}
            >
              {t(lang, "doubleClick")}
            </ToggleButton>
          </ToggleButtonGroup>
        </Stack>
        <Stack
          direction="row"
          alignItems="center"
          justifyContent="space-between"
          gap={1}
        >
          <FieldLabel>{t(lang, "quickInteractKey")}</FieldLabel>
          <TextField
            size="small"
            value={playerControls.quickInteractShortcut}
            onChange={(e) =>
              updatePlayerControls({
                quickInteractShortcut: sanitizeShortcut(e.target.value, ""),
              })
            }
            sx={{ width: 64 }}
            slotProps={{
              htmlInput: { maxLength: 1, style: { textAlign: "center" } },
            }}
          />
        </Stack>
      </Stack>

      <Button size="small" color="inherit" onClick={handleResetLocal}>
        {t(lang, "resetDefaults")}
      </Button>
    </Stack>
  );
}
