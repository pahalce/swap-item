import type { ExecutionContext } from "hono";
import { createApp } from "../src/app.ts";

const app = createApp((_, { nonce }) => new Response(`<script nonce="${nonce}"></script>`));
const request = app.request.bind(app);
const contextOfConnectedCaller: ExecutionContext = {
  waitUntil: () => {},
  passThroughOnException: () => {},
  props: {},
};

app.request = (input, init, env, context = contextOfConnectedCaller) =>
  request(input, init, env, context);

export default app;
