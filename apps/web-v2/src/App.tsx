import { Suspense, lazy, type ComponentType, type ReactNode } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { PreferencesProvider } from './preferences/provider';
import { BASENAME } from './router';
import { SessionGate } from './session/SessionGate';
import { SessionProvider } from './session/session';
import { Start } from './Start';

/**
 * La galerie des jetons n'existe qu'en développement : `import.meta.env.DEV` vaut `false` à la construction, la branche est
 * retirée et le fichier de la galerie n'entre dans aucun paquet de production (`scripts/check-dist.mjs` le vérifie).
 */
const Gallery: ComponentType | null = import.meta.env.DEV
  ? lazy(() => import('./gallery/Gallery'))
  : null;

export function Providers({ children }: { children: ReactNode }) {
  return (
    <SessionProvider>
      <PreferencesProvider>{children}</PreferencesProvider>
    </SessionProvider>
  );
}

export function AppRoutes() {
  return (
    <Routes>
      {Gallery ? (
        <Route
          path="/_galerie"
          element={
            <Suspense fallback={null}>
              <Gallery />
            </Suspense>
          }
        />
      ) : null}
      <Route
        path="*"
        element={
          <SessionGate>
            <Start />
          </SessionGate>
        }
      />
    </Routes>
  );
}

export function App() {
  return (
    <BrowserRouter basename={BASENAME}>
      <Providers>
        <AppRoutes />
      </Providers>
    </BrowserRouter>
  );
}
