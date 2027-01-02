import { test, expect } from '@playwright/test';
import * as logica from '../vigilante/logica.js';

// El módulo es JavaScript: TypeScript deduce mal sus valores nulos.
const { avanzar, correo, grupo, juzgar, mime, porAvisar } = logica as Record<string, any>;

const r = (status: number, url = 'https://a.cl/', desafio = false) => ({ url, status, ok: status < 300, desafio });
const T = (m: number) => new Date(Date.UTC(2027, 0, 2, 12, m)).toISOString();

test('vigilante: distingue caída, suspensión y verificación antirrobots', () => {
  expect(juzgar(r(200)).ok).toBe(true);
  expect(juzgar(r(500)).detail).toContain('error interno');
  expect(juzgar(r(403)).ok).toBe(false);
  expect(juzgar(r(403, 'https://a.cl/', true)).ok).toBe(true);
  expect(juzgar(r(200, 'https://kadmiel.cl/suspendido'))).toBeNull();
  expect(juzgar(r(200, 'https://kadmiel.cl/')).ok).toBe(true);
});

test('vigilante: avisa una vez al caer y una al volver', () => {
  let { row, event } = avanzar(undefined, 'a.cl', { ok: true }, T(0));
  expect([event, porAvisar([row]).length]).toEqual([null, 0]);
  ({ row, event } = avanzar(row, 'a.cl', { ok: false, detail: 'No se pudo conectar con el sitio' }, T(15)));
  expect([event.state, porAvisar([row]).length, row.since]).toEqual(['caida', 1, T(15)]);
  // El correo falló: se reintenta sin duplicar el historial.
  ({ row, event } = avanzar(row, 'a.cl', { ok: false, detail: 'x' }, T(30)));
  expect([event, porAvisar([row]).length, row.since]).toEqual([null, 1, T(15)]);
  row.notified = 'caida';
  expect(porAvisar([row])).toEqual([]);
  ({ row, event } = avanzar(row, 'a.cl', { ok: true }, T(45)));
  expect(event.state).toBe('ok');
  const m = correo(porAvisar([row]));
  expect(m.subject).toContain('a.cl volvió a funcionar');
  expect(m.text).toContain('30 min');
});

test('vigilante: una web que nunca respondió no genera correos', () => {
  let { row } = avanzar(undefined, 'a.cl', { ok: false, detail: 'x' }, T(0));
  ({ row } = avanzar(row, 'a.cl', { ok: false, detail: 'x' }, T(15)));
  expect([row.state, porAvisar([row]).length]).toEqual(['nunca', 0]);
  const next = avanzar(row, 'a.cl', { ok: true }, T(30));
  expect([next.row.state, next.event, porAvisar([next.row]).length]).toEqual(['ok', null, 0]);
});

test('vigilante: reparte los turnos y codifica el correo', () => {
  expect([0, 5, 10, 15].map((m) => grupo(Date.parse(T(m))))).toEqual([0, 1, 2, 0].map((g) => (g + grupo(Date.parse(T(0)))) % 3));
  const subject = '🔴 una-web-con-un-nombre-bastante-largo.cl no responde — acción';
  const raw = mime({ from: 'v@kadmiel.cl', to: 'x@y.cl', subject, text: 'Qué pasó: caída 🔴\n'.repeat(9), id: '1', date: 'x' });
  const head = raw.split('\r\n\r\n')[0];
  expect(head.split('\r\n').every((l: string) => l.length <= 78)).toBe(true);
  const dec = [...head.matchAll(/=\?UTF-8\?B\?([^?]+)\?=/g)].map((m) => Buffer.from(m[1], 'base64').toString()).join('');
  expect(dec).toBe(subject);
  expect(Buffer.from(raw.split('\r\n\r\n')[1], 'base64').toString()).toContain('caída 🔴');
});
