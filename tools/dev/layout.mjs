// Where the parts of the repository live, their fixed local ports, and which keys
// must match between Laravel and the AI services. Tests build the same layout over a
// temporary folder (tests/fixture.mjs).
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const DEFAULT_SECRETS_FILE = path.join(homedir(), '.config/damascene-art/ai-secrets.env');
// The Jev key's only home, shared with the review-emotion experiment's harness.
export const DEFAULT_JEV_SECRETS_FILE = path.join(homedir(), '.config/damascene-art/jev.env');

// The store's Gmail account for real emails (ADR 0054). Having the file does not turn sending on.
export const DEFAULT_GMAIL_SECRETS_FILE = path.join(homedir(), '.config/damascene-art/gmail.env');

// The site's client at Google, for «الدخول عبر Google» (ADR 0057).
export const DEFAULT_GOOGLE_SECRETS_FILE = path.join(homedir(), '.config/damascene-art/google.env');

// The search engine's program, installed outside the repository by npm run search:install.
export const DEFAULT_SEARCH_ENGINE_DIR = path.join(homedir(), '.local/share/damascene-art/meilisearch');

export const PORTS = {
  backend: 8000,
  reverb: 8080,
  search: 7700,
  // Unified mode: the gateway is the public origin; the apps' Vite servers sit behind it.
  gateway: 5173,
  customerBehindGateway: 5176,
  adminBehindGateway: 5177,
  storeBehindGateway: 5178,
  // Separate-ports mode.
  customer: 5173,
  admin: 5174,
  store: 5175,
  chatbot: 18001,
  visualSearch: 18002,
  scene: 18003,
  mosaic: 18004,
};

function service(root, key, name, folder, port) {
  const dir = path.join(root, 'ai-services', folder);
  return {
    key,
    name,
    dir,
    port,
    envFile: path.join(dir, '.env'),
    exampleFile: path.join(dir, '.env.example'),
    configFile: path.join(dir, 'app', 'config.py'),
    requirementsFile: path.join(dir, 'requirements.txt'),
    python: path.join(dir, '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python'),
  };
}

export function createLayout({
  root = REPO_ROOT,
  secretsFile = process.env.DAMASCENE_SECRETS_FILE || DEFAULT_SECRETS_FILE,
  jevSecretsFile = process.env.DAMASCENE_JEV_SECRETS_FILE || DEFAULT_JEV_SECRETS_FILE,
  gmailSecretsFile = process.env.DAMASCENE_GMAIL_SECRETS_FILE || DEFAULT_GMAIL_SECRETS_FILE,
  googleSecretsFile = process.env.DAMASCENE_GOOGLE_SECRETS_FILE || DEFAULT_GOOGLE_SECRETS_FILE,
  searchEngineDir = process.env.DAMASCENE_SEARCH_ENGINE_DIR || DEFAULT_SEARCH_ENGINE_DIR,
  stateDir,
} = {}) {
  const backendDir = path.join(root, 'backend');
  const frontendDir = path.join(root, 'frontend');
  const app = (key, folder) => ({ key, name: key, dir: path.join(frontendDir, folder) });
  return {
    root,
    secretsFile,
    jevSecretsFile,
    gmailSecretsFile,
    googleSecretsFile,
    searchEngineDir,
    stateDir: stateDir ?? path.join(root, '.dev'),
    backend: {
      dir: backendDir,
      envFile: path.join(backendDir, '.env'),
      exampleFile: path.join(backendDir, '.env.example'),
    },
    frontendDir,
    apps: {
      customer: app('customer', 'customer-guest'),
      admin: app('admin', 'Admin-panel'),
      store: app('store', 'store-manager-dashboard'),
    },
    services: {
      // Its knowledge-base index, which it answers 503 without; run from the service folder.
      chatbot: { ...service(root, 'chatbot', 'chatbot', 'damascene-chatbot', PORTS.chatbot), rebuildIndex: '.venv/bin/python scripts/ingest.py --force' },
      // CUDA builds of torch (see the service's requirements.txt).
      visualSearch: { ...service(root, 'visualSearch', 'visual-search', 'visual-search', PORTS.visualSearch), extraIndexUrl: 'https://download.pytorch.org/whl/cu121' },
      scene: service(root, 'scene', 'scene-generation', 'scene-generation', PORTS.scene),
      // Optional: npm run dev leaves it out while it is not set up, instead of starting nothing.
      mosaic: {
        ...service(root, 'mosaic', 'mosaic-restore', 'mosaic-restore', PORTS.mosaic),
        optional: true,
        unhealthy: "a 503 means the engine's files differ from engine/ACTIVE.sha256: restore them with git",
      },
    },
  };
}

// A path as shown to people: relative to the repository root when it is inside it.
export function displayPath(layout, file) {
  const relative = path.relative(layout.root, file);
  return relative.startsWith('..') ? file : relative;
}

// What Gmail needs in backend/.env, kept in the Gmail secrets file.
export const GMAIL_KEYS = ['GMAIL_ADDRESS', 'GMAIL_APP_PASSWORD'];

// What Google sign-in needs in backend/.env, kept in the Google secrets file.
export const GOOGLE_KEYS = ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'];

// The product search engine's key in backend/.env, for the engine and for Laravel (ADR 0062). It is
// kept in the secrets file.
export const SEARCH_KEY = 'MEILISEARCH_KEY';

// Keys that must hold the same value in backend/.env and in a service's .env. Each pair's
// value is kept in the secrets file outside the repository under its Laravel key.
export const KEY_PAIRS = [
  { laravelKey: 'CHATBOT_API_KEY', service: 'chatbot', serviceKey: 'API_KEY' },
  { laravelKey: 'SCENE_SERVICE_API_KEY', service: 'scene', serviceKey: 'SCENE_SERVICE_API_KEY' },
  { laravelKey: 'VISUAL_SEARCH_API_KEY', service: 'visualSearch', serviceKey: 'VISUAL_SEARCH_API_KEY' },
  { laravelKey: 'MOSAIC_SERVICE_API_KEY', service: 'mosaic', serviceKey: 'MOSAIC_SERVICE_API_KEY' },
];
