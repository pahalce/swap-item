interface ImportMeta {
  readonly env: { readonly DEV: boolean };
}

declare module "*.css?url" {
  const address: string;
  export default address;
}
