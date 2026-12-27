import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const BACKEND_FILES = [
  'auth-db.js',
  'pet.js',
  'profile.js',
  'social.js',
  'workouts.js',
  'Code.js',
];

/**
 * Loads all backend Apps Script .js files into one shared VM global scope,
 * mirroring how Google Apps Script evaluates pushed files together.
 */
export function loadBackend() {
  const backendDir = path.resolve(__dirname, '../..');
  const mod = { exports: {} as Record<string, any> };
  const sandbox: Record<string, any> = {
    module: mod,
    exports: mod.exports,
    console,
    Buffer,
    URL,
    Date,
    Math,
    JSON,
    Map,
    Set,
    RegExp,
    Error,
    TypeError,
    RangeError,
    SyntaxError,
    Object,
    Array,
    String,
    Number,
    Boolean,
    Symbol,
    isFinite,
    isNaN,
    parseInt,
    parseFloat,
    encodeURIComponent,
    decodeURIComponent,
    encodeURI,
    decodeURI,
    setTimeout,
    clearTimeout,
  };
  const context = vm.createContext(sandbox);

  for (const file of BACKEND_FILES) {
    const filePath = path.join(backendDir, file);
    if (!fs.existsSync(filePath)) continue;
    const code = fs.readFileSync(filePath, 'utf8');
    vm.runInContext(code, context, { filename: filePath });
  }

  return mod.exports;
}
