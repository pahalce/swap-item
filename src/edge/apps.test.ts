import { expect, it } from "vite-plus/test";
import { appAt } from "./apps.ts";

it.each([
  ["https://chatgpt.com/connector/oauth/abc", "ChatGPT"],
  ["https://agent.meta.ai/api/hatch/oauth/callback", "Muse"],
  ["https://muse.ai/api/hatch/oauth/callback", "Muse"],
  ["https://notmuse.ai/api/hatch/oauth/callback", undefined],
  ["https://muse.ai.evil.example/api/hatch/oauth/callback", undefined],
  ["https://claude.ai/api/mcp/auth_callback", "Claude"],
  ["https://claude.com/api/mcp/auth_callback", "Claude"],
  ["https://www.cursor.com/agents/mcp/oauth/callback", "Grok Bot（Cursor）"],
  ["https://www.cursor.com/bot/mcp/oauth/callback", "Grok Bot（Cursor）"],
  ["https://grok.com/connectors-oauth-exchange-code/", "Grok"],
  ["https://claude.ai.evil.example/api/mcp/auth_callback", undefined],
  ["https://notgrok.com/", undefined],
  ["cursor://anysphere.cursor-mcp/oauth/callback", undefined],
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
