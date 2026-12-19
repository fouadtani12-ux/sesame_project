import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { Auth } from "./Auth";
import { App } from "./App";
import "./style.css";
createRoot(document.getElementById("root")!).render(
  <BrowserRouter>
    <Auth>{(p) => <App key={p.id} profile={p} />}</Auth>
  </BrowserRouter>,
);
