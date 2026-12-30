// node scripts/manifest.cjs <sign|verify> 1.7.0 /path/to/release
// ANIMAL_CURSOR_SIGNING_KEY points to an external Ed25519 PKCS#8 PEM for signing.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const [mode, version, folder] = process.argv.slice(2);
assert(['sign', 'verify'].includes(mode) && folder, 'Use sign or verify, version, release directory');
assert(/^(?:0|[1-9]\d{0,8})(?:\.(?:0|[1-9]\d{0,8})){2}$/.test(version), 'Expected X.Y.Z');
const root = path.resolve(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8').trim();
const macKey = read('mac/public.key');
assert.equal(macKey, read('windows/internal/updater/public.key'));
const pub = crypto.createPublicKey({
  key: {kty:'OKP', crv:'Ed25519', x:Buffer.from(macKey, 'base64').toString('base64url')},
  format:'jwk'
});
const manifest = path.join(folder, 'animal-cursor-update.json');
function file(name) {
  const src = path.join(folder, name);
  const size = fs.statSync(src).size;
  assert(size > 0 && size <= 512 * 1024 ** 2);
  const sha256 = crypto.createHash('sha256').update(fs.readFileSync(src)).digest('hex');
  return {name, size, sha256};
}
const document = {
  product:'animal-cursor', schema:1, version,
  windows:file('AnimalCursor-Windows-x64.exe'),
  macos:file('AnimalCursor-macOS-arm64.zip')
};
if (mode === 'sign') {
  const location = fs.realpathSync(process.env.ANIMAL_CURSOR_SIGNING_KEY || '');
  assert(!location.startsWith(root + path.sep), 'Signing key must live outside the checkout');
  if (process.platform !== 'win32') assert.equal(fs.statSync(location).mode & 0o077, 0, 'Protect the signing key');
  const key = crypto.createPrivateKey(fs.readFileSync(location));
  assert(crypto.createPublicKey(key).equals(pub), 'Signing key does not match clients');
  const bytes = Buffer.from(JSON.stringify(document));
  const envelope = {
    payload:bytes.toString('base64'),
    signature:crypto.sign(null, bytes, key).toString('base64')
  };
  fs.writeFileSync(manifest, JSON.stringify(envelope)+'\n');
}
const envelope = JSON.parse(fs.readFileSync(manifest,'utf8'));
const data = Buffer.from(envelope.payload,'base64');
assert(crypto.verify(null, data, pub, Buffer.from(envelope.signature,'base64')), 'Invalid update signature');
assert.deepEqual(JSON.parse(data), document, 'Signed metadata differs from release files');
console.log('Verified Ed25519 signature and both assets for v'+version);
