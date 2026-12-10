// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
import React from "react";
import ReactDOM from "react-dom/client";
import CssBaseline from "@mui/material/CssBaseline";
import { PluginGate } from "../menu/util/PluginGate";
import { PluginThemeProvider } from "../menu/util/PluginThemeProvider";
import { OpeningMenu } from "./OpeningMenu";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <PluginGate>
      <PluginThemeProvider>
        <CssBaseline />
        <OpeningMenu />
      </PluginThemeProvider>
    </PluginGate>
  </React.StrictMode>
);
