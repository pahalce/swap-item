// Vite replaces import.meta.env.DEV in both the Worker and the client build.
interface ImportMeta {
  readonly env: { readonly DEV: boolean };
}
