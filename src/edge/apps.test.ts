import { expect, it } from "vite-plus/test";
import { appAt } from "./apps.ts";

it.each([
  ["https://chatgpt.com/connector/oauth/abc", "ChatGPT"],
  ["https://agent.meta.ai/api/hatch/oauth/callback", "Muse"],
  ["http://chatgpt.com/connector/oauth/abc", undefined],
  ["https://chatgpt.com:8443/connector", undefined],
  ["https://chatgpt.com.evil.example/", undefined],
  ["chatgpt.com", undefined],
  ["http://127.0.0.1/callback/abc", "パソコンのAI"],
  ["http://127.0.0.1:54321/callback", "パソコンのAI"],
  ["http://[::1]:54321/callback", "パソコンのAI"],
  ["http://localhost:54321/callback", "パソコンのAI"],
  ["http://localhost.evil.example/callback", undefined],
  ["http://127.0.0.1@evil.example/callback", undefined],
  ["http://192.168.0.2/callback", undefined],
])("戻り先が %s の時、つなぐアプリが %s と分かること", (redirectUri, name) => {
  const app = appAt(redirectUri);

  expect(app).toBe(name);
});
