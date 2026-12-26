// The AIs that may connect, by where they send people back to. The address is what the
// token goes to, so it identifies the app; the name an app gives itself proves nothing.
// ChatGPT: https://chatgpt.com/connector…  Muse: https://agent.meta.ai/api/hatch/oauth/callback
const apps = [
  { name: "ChatGPT", host: /^chatgpt\.com$/u },
  { name: "Muse", host: /^([a-z0-9-]+\.)*meta\.ai$/u },
];

export function appAt(redirectUri: string) {
  const url = URL.parse(redirectUri);
  return url?.protocol === "https:"
    ? apps.find(({ host }) => host.test(url.host))?.name
    : undefined;
}
