import { Suspense, lazy, type ComponentType, type ReactNode } from 'react';
import { BrowserRouter, Route, Routes, useHref, useNavigate } from 'react-router-dom';
import { LinkRouter } from '@athena/ui-v2';
import { PreferencesProvider } from './preferences/provider';
import { BASENAME } from './router';
import { SessionGate } from './session/SessionGate';
import { SessionProvider } from './session/session';
import { Shell } from './shell/Shell';
import { screenRoutes } from './shell/screens';

/**
 * La galerie des jetons et celle de la coque n'existent qu'en développement : `import.meta.env.DEV` vaut `false` à la construction, la
 * branche est retirée et leurs fichiers n'entrent dans aucun paquet de production (`scripts/check-dist.mjs` le vérifie).
 */
const Gallery: ComponentType | null = import.meta.env.DEV
  ? lazy(() => import('./gallery/Gallery'))
  : null;
const ShellGallery: ComponentType | null = import.meta.env.DEV
  ? lazy(() => import('./gallery/ShellGallery'))
  : null;

export function Providers({ children }: { children: ReactNode }) {
  return (
    <SessionProvider>
      <PreferencesProvider>{children}</PreferencesProvider>
    </SessionProvider>
  );
}

/**
 * Les liens de React Aria (`Link`, `ButtonLink`, `Breadcrumbs`…) naviguent par le routeur, préfixe compris : sans lui, un lien du rail
 * rechargerait la page et son adresse, sans `/v2`, mènerait à la v1. Une adresse absolue (autre origine, interface actuelle) n'est
 * jamais préfixée ni prise par le routeur.
 */
export function AriaRouter({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  return (
    <LinkRouter
      navigate={(to, options) => navigate(to, options)}
      useHref={(href) => {
        // `useHref` de React Router est un hook : il se rappelle à chaque rendu, y compris pour une adresse absolue (ignorée ici).
        const routed = useHref(href);
        return /^[a-z][a-z0-9+.-]*:/i.test(href) ? href : routed;
      }}
    >
      {children}
    </LinkRouter>
  );
}

/** Une page de développement : sa route n'est écrite que sous la condition `DEV`, que la construction de production retire. */
function lazyPage(Page: ComponentType) {
  return (
    <Suspense fallback={null}>
      <Page />
    </Suspense>
  );
}

export function AppRoutes() {
  return (
    <Routes>
      {Gallery ? <Route path="/_galerie" element={lazyPage(Gallery)} /> : null}
      {ShellGallery ? <Route path="/_coque" element={lazyPage(ShellGallery)} /> : null}
      <Route
        element={
          <SessionGate>
            <Shell />
          </SessionGate>
        }
      >
        {screenRoutes()}
      </Route>
    </Routes>
  );
}

export function App() {
  return (
    <BrowserRouter basename={BASENAME}>
      <AriaRouter>
        <Providers>
          <AppRoutes />
        </Providers>
      </AriaRouter>
    </BrowserRouter>
  );
}
