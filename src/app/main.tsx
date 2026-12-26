import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import "./index.css";
import { prepareFor } from "./ui.tsx";

// A screen that is nearly here is waited for, so that it comes at once and not after a loading page.
await Promise.race([prepareFor(location.pathname), new Promise(done => setTimeout(done, 300))]);
createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
