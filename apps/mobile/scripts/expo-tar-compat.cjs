'use strict';

/**
 * CJS interop shim for @expo/cli@0.22.x with tar@7.
 *
 * @expo/cli 0.22.28 calls `require('tar').default.extract(...)`. tar@7 ships a
 * CommonJS build with `__esModule: true` and named exports only, so `.default`
 * is undefined and template extraction fails with
 * "Cannot read properties of undefined (reading 'extract')".
 *
 * This restores the tar@6-shaped `default` self-reference at require time. It
 * never replaces tar's implementation and is a no-op for tar@6. The durable
 * fix is the pnpm patch in patches/expo-cli@0.22.28.patch; this shim keeps the
 * native build path working on an already-installed tree.
 */

const Module = require('node:module');

const originalLoad = Module._load;
let patched = false;

Module._load = function loadWithTarDefault(request, parent, isMain) {
  const loaded = originalLoad.call(this, request, parent, isMain);

  if (
    request === 'tar' &&
    loaded &&
    typeof loaded.extract === 'function' &&
    loaded.default === undefined
  ) {
    Object.defineProperty(loaded, 'default', {
      value: loaded,
      enumerable: false,
      configurable: true,
      writable: false,
    });
    patched = true;
  }

  return loaded;
};

process.on('exit', () => {
  if (patched && process.env.EXPO_TAR_COMPAT_DEBUG === '1') {
    process.stderr.write('[expo-tar-compat] tar default interop shim applied\n');
  }
});
