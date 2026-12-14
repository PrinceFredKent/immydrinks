import { generateKeyPairSync } from 'node:crypto'

const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' })
const publicJwk = publicKey.export({ format: 'jwk' })
const privateJwk = privateKey.export({ format: 'jwk' })
const publicBytes = Buffer.concat([
  Buffer.from([4]),
  Buffer.from(publicJwk.x, 'base64url'),
  Buffer.from(publicJwk.y, 'base64url'),
])

console.log(JSON.stringify({
  publicKey: publicBytes.toString('base64url'),
  vapidKeys: {
    publicKey: { ...publicJwk, alg: 'ES256', key_ops: ['verify'], ext: true },
    privateKey: { ...privateJwk, alg: 'ES256', key_ops: ['sign'], ext: true },
  },
}, null, 2))
