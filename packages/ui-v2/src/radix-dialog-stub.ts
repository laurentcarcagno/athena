/**
 * Remplaçant de `@radix-ui/react-dialog` pour le paquet de production (voir `vite.config.ts` de l'application).
 *
 * cmdk importe le `Dialog` de Radix pour `Command.Dialog`, que la palette n'emploie pas (elle se pose dans `Modal`, qui est faite de
 * briques de React Aria, voir `Layer.tsx`). Sans remplacement, le bundler garde ce code mort : 36 Ko minifiés (12 Ko compressés) et
 * une branche qui peut injecter une balise `<style>` (`react-remove-scroll-bar`) si quelqu'un montait un jour `Command.Dialog`, ce
 * que la CSP de production refuserait. Les quatre pièces que cmdk lit sont ici, et elles refusent de se monter.
 */
function unavailable(): never {
  throw new Error(
    "Command.Dialog n'est pas disponible : la palette de commandes d'Athena est CommandPalette (modale de React Aria).",
  );
}

export const Root = unavailable;
export const Portal = unavailable;
export const Overlay = unavailable;
export const Content = unavailable;
