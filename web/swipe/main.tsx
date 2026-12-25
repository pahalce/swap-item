import "./swipe.css";
import { createRoot } from "react-dom/client";
import { parse } from "valibot";
import { App } from "./app.tsx";
import { httpClient, pageData } from "./client.ts";

const root = document.querySelector("#app");
const data = document.querySelector("#swipe-data")?.textContent;
if (root && data) {
  createRoot(root).render(<App data={parse(pageData, JSON.parse(data))} client={httpClient} />);
}
