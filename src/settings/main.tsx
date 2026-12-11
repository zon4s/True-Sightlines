// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
import React from "react";
import ReactDOM from "react-dom/client";
import CssBaseline from "@mui/material/CssBaseline";
import GlobalStyles from "@mui/material/GlobalStyles";
import { PluginGate } from "../menu/util/PluginGate";
import { PluginThemeProvider } from "../menu/util/PluginThemeProvider";
import { Settings } from "./Settings";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <PluginGate>
      <PluginThemeProvider>
        <CssBaseline />
        <GlobalStyles
          styles={(theme) => {
            const isDark = theme.palette.mode === "dark";
            const thumb = isDark
              ? "rgba(255, 255, 255, 0.22)"
              : "rgba(0, 0, 0, 0.22)";
            const thumbHover = isDark
              ? "rgba(255, 255, 255, 0.38)"
              : "rgba(0, 0, 0, 0.38)";
            return {
              html: {
                colorScheme: isDark ? "dark" : "light",
                height: "100%",
                overflowX: "hidden",
                overflowY: "auto",
                scrollbarWidth: "thin",
                scrollbarColor: `${thumb} transparent`,
              },
              body: {
                margin: 0,
                padding: 0,
                height: "100%",
                overflowX: "hidden",
                overflowY: "auto",
                scrollbarWidth: "thin",
                scrollbarColor: `${thumb} transparent`,
              },
              "html::-webkit-scrollbar, body::-webkit-scrollbar, *::-webkit-scrollbar":
                {
                  width: "6px",
                  height: "6px",
                },
              "html::-webkit-scrollbar-track, body::-webkit-scrollbar-track, *::-webkit-scrollbar-track":
                {
                  background: "transparent",
                },
              "html::-webkit-scrollbar-thumb, body::-webkit-scrollbar-thumb, *::-webkit-scrollbar-thumb":
                {
                  backgroundColor: thumb,
                  borderRadius: "999px",
                },
              "html::-webkit-scrollbar-thumb:hover, body::-webkit-scrollbar-thumb:hover, *::-webkit-scrollbar-thumb:hover":
                {
                  backgroundColor: thumbHover,
                },
              "html::-webkit-scrollbar-button, body::-webkit-scrollbar-button, *::-webkit-scrollbar-button":
                {
                  display: "none",
                },
            };
          }}
        />
        <Settings />
      </PluginThemeProvider>
    </PluginGate>
  </React.StrictMode>
);
