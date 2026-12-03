'use strict';

// Code-managed fallback credentials for workspaces that are intentionally
// deployed without a separate environment variable. Passwords are never
// stored here, only scrypt salts and hashes.
module.exports = {
  'hanover-chamber': {
    salt: '-XNJY03scsFfubLntndhMg',
    hash: 'IUtAkPnSSgkEVl-r0et9r9W6Y9xXY-7G1l3q9AFXN44',
  },
};
