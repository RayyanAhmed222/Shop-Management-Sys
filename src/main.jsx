import React from "react";
import ReactDOM from "react-dom/client";
import { HashRouter } from "react-router-dom";
import App from "./App.jsx";
import "./index.css";
import { mockElectronAPI } from "./mockElectronAPI.js";

if (typeof window !== "undefined" && !window.electronAPI) {
  window.electronAPI = mockElectronAPI;
}

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <HashRouter>
      <App />
    </HashRouter>
  </React.StrictMode>
);