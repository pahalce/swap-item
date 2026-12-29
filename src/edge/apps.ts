const appsByRedirectHost = [
  { name: "ChatGPT", host: /^chatgpt\.com$/u },
  { name: "Claude", host: /^claude\.(ai|com)$/u },
  { name: "Grok Bot（Cursor）", host: /^www\.cursor\.com$/u },
  { name: "Grok", host: /^grok\.com$/u },
  { name: "Muse", host: /^(([a-z0-9-]+\.)*meta|muse)\.ai$/u },
];
const listedByGrokBotButNeverAccepted = "cursor://anysphere.cursor-mcp/oauth/callback";
const ownComputer = new Set(["127.0.0.1", "[::1]", "localhost"]);

export function appAt(redirectUri: string) {
  const url = URL.parse(redirectUri);
  if (url?.protocol === "http:" && ownComputer.has(url.hostname)) {
    return "パソコンのAI";
  }
  return url?.protocol === "https:"
    ? appsByRedirectHost.find(({ host }) => host.test(url.host))?.name
    : undefined;
}

export function canRegister(redirectUri: string) {
  return redirectUri === listedByGrokBotButNeverAccepted || appAt(redirectUri) !== undefined;
}
