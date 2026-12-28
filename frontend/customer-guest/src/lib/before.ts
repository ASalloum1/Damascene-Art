// Runs before anything reads the address or asks the server: main.tsx imports it first.
import { clearLegacyBrowserCredentials } from '@shared/legacyBrowserCredentials.mjs';
import { captureGoogleReturn } from './places';

clearLegacyBrowserCredentials();
captureGoogleReturn();
