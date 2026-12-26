const appsByRedirectHost = [
  { name: "ChatGPT", host: /^chatgpt\.com$/u },
  { name: "Muse", host: /^([a-z0-9-]+\.)*meta\.ai$/u },
];

export function appAt(redirectUri: string) {
  const url = URL.parse(redirectUri);
  return url?.protocol === "https:"
    ? appsByRedirectHost.find(({ host }) => host.test(url.host))?.name
    : undefined;
}
