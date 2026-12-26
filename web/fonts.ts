import builtFonts from "./fonts.css?url";
import builtPageStyles from "./pages.css?url";

const unbuiltInDev = (name: string, built: string) =>
  import.meta.env.DEV ? `/web/${name}.css?direct` : built;

export const fonts = unbuiltInDev("fonts", builtFonts);
export const pageStyles = unbuiltInDev("pages", builtPageStyles);
