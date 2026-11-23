import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

// Dates affichées dans le fuseau du navigateur : les tests fixent l'UTC pour rester déterministes.
process.env['TZ'] = 'UTC';

afterEach(() => cleanup());
