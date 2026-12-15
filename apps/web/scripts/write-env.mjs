import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const envFilePath = resolve(rootDir, '.env');
const outputPath = resolve(rootDir, 'src/environments/environment.generated.ts');

function readDotEnv(filePath) {
  if (!existsSync(filePath)) return {};
  const map = {};
  const lines = readFileSync(filePath, 'utf8').split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim();
    let value = line.slice(eqIdx + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    map[key] = value;
  }
  return map;
}

const fileEnv = readDotEnv(envFilePath);

function pickEnv(...names) {
  for (const name of names) {
    const fromProcess = process.env[name]?.trim();
    if (fromProcess) return fromProcess;
    const fromFile = fileEnv[name]?.trim();
    if (fromFile) return fromFile;
  }
  return '';
}

const supabaseUrl =
  pickEnv('SUPABASE_URL', 'NG_APP_SUPABASE_URL', 'EXPO_PUBLIC_SUPABASE_URL') ||
  'https://placeholder.supabase.co';

const supabaseAnonKey =
  pickEnv(
    'SUPABASE_ANON_KEY',
    'NG_APP_SUPABASE_ANON_KEY',
    'EXPO_PUBLIC_SUPABASE_ANON_KEY',
  ) || 'replace-with-your-supabase-anon-key';

const contents = `// Archivo generado automáticamente por scripts/write-env.mjs (ignorado en Git).
export const GENERATED_ENV = {
  supabaseUrl: ${JSON.stringify(supabaseUrl)},
  supabaseAnonKey: ${JSON.stringify(supabaseAnonKey)},
} as const;
`;

writeFileSync(outputPath, contents, 'utf8');
