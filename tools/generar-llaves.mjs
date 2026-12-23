#!/usr/bin/env node
// Genera el par de llaves de Kadmiel Acceso. Ejecutar UNA vez en tu computador:  node tools/generar-llaves.mjs
const { privateKey, publicKey } = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
const b64 = async (format, key) => Buffer.from(await crypto.subtle.exportKey(format, key)).toString('base64');
console.log('\nKADMIEL_SIGNING_KEY (secreto, solo en el proyecto de kadmiel.cl):\n' + (await b64('pkcs8', privateKey)));
console.log('\nKADMIEL_PUBLIC_KEY (pública, va en cada web de cliente):\n' + (await b64('raw', publicKey)) + '\n');
