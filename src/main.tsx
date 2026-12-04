import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./app/App";
import PrototypeApp from "./prototype/PrototypeApp";

const isPrototype = window.location.pathname.startsWith('/prototype') || window.location.pathname.includes('/krapao-preview/') || window.location.pathname === '/obeast-expense-app/';
if (!isPrototype) void import('./styles/global.css');

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      {isPrototype ? <PrototypeApp /> : <App />}
    </BrowserRouter>
  </StrictMode>,
);
