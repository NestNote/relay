'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startApp, member, ok } = require('./helpers');

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(200, 7)]);
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(300, 3)]);

let base, stop;
before(async () => ({ base, stop } = await startApp()));
after(() => stop());

test('a person can upload a photo; it is served as an image', async () => {
  const a = await member(base, { name: 'Pia Photo' });
  const s = ok(await a.call('POST', '/me/photo', PNG, { 'content-type': 'image/png' })).state;
  assert.match(s.me.photo, /^\/api\/photos\/[\w-]+\?v=\d+$/);
  const r = await fetch(base + s.me.photo);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('content-type'), 'image/png');
  assert.deepEqual(Buffer.from(await r.arrayBuffer()), PNG);
});

test('a new photo replaces the old one and gets a new address', async () => {
  const a = await member(base, { name: 'Rex Replace' });
  const one = ok(await a.call('POST', '/me/photo', PNG)).state.me.photo;
  await new Promise(r => setTimeout(r, 5));
  const two = ok(await a.call('POST', '/me/photo', JPEG)).state.me.photo;
  assert.notEqual(one, two);
  const r = await fetch(base + two);
  assert.equal(r.headers.get('content-type'), 'image/jpeg');
});

test('only real JPEG, PNG or WebP images are accepted', async () => {
  const a = await member(base, { name: 'Nia Nope' });
  for (const body of [Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'), Buffer.from('hello'), Buffer.alloc(0)]) {
    assert.equal((await a.call('POST', '/me/photo', body)).status, 400);
  }
  assert.equal((await a.call('POST', '/me/photo', Buffer.concat([PNG, Buffer.alloc(3e6)]))).status, 413);
});

test('other members see the photo', async () => {
  const a = await member(base, { name: 'Sia Seen', offers: ['video'], needs: ['photography'] });
  const b = await member(base, { name: 'Bo Viewer', offers: ['photography'], needs: ['video'] });
  const url = ok(await a.call('POST', '/me/photo', PNG)).state.me.photo;
  const st = ok(await b.call('GET', '/state')).state;
  assert.equal(st.people.find(p => p.id === a.id)?.photo, url);
});

test('removing the photo brings the initials back', async () => {
  const a = await member(base, { name: 'Del Gone' });
  const url = ok(await a.call('POST', '/me/photo', PNG)).state.me.photo;
  const s = ok(await a.call('DELETE', '/me/photo')).state;
  assert.equal(s.me.photo, '');
  assert.equal((await fetch(base + url)).status, 404);
});
