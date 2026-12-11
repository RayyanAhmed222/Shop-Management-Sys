import React from "react";
import ReactDOM from "react-dom/client";
import { HashRouter } from "react-router-dom";
import App from "./App.jsx";
import "./index.css";
import { mockElectronAPI } from "./mockElectronAPI.js";

const isDemoUrl =
  typeof window !== "undefined" &&
  (import.meta.env.VITE_DEMO_MODE === "true" ||
    window.location.hash.includes("demo=1") ||
    new URLSearchParams(window.location.search).get("demo") === "1");

if (typeof window !== "undefined" && !window.electronAPI && isDemoUrl) {
  window.electronAPI = mockElectronAPI;
}

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <HashRouter>
      <App />
    </HashRouter>
  </React.StrictMode>
);