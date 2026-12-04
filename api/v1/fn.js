'use strict';

let cachedApp = null;

async function getApp() {
  if (cachedApp === null) {
    const mod = require('../../apps/api/dist/serverless.js');
    cachedApp = mod.createServerlessApp();
  }
  return cachedApp;
}

module.exports = async function handler(req, res) {
  const parsed = new URL(req.url, 'http://localhost');
  const rewrittenPath = parsed.searchParams.get('__path');
  if (rewrittenPath !== null) {
    parsed.searchParams.delete('__path');
    const suffix = rewrittenPath.startsWith('/') ? rewrittenPath : `/${rewrittenPath}`;
    req.url = `/api/v1${suffix}${parsed.search}`;
  }
  const app = await getApp();
  return app(req, res);
};

module.exports.default = module.exports;
