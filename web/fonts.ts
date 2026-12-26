const fixedAddress = (name: string) =>
  import.meta.env.DEV ? `/web/${name}.css?direct` : `/app/${name}.css`;

export const fonts = fixedAddress("fonts");
export const headerStyles = fixedAddress("header");
