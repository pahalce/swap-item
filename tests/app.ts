import { createApp } from "../src/app.ts";

export default createApp((_, { nonce }) => new Response(`<script nonce="${nonce}"></script>`));
