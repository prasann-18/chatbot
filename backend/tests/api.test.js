const test = require('node:test');
const assert = require('node:assert/strict');
const { app } = require('../server');

test('health endpoint returns a successful status', async (t) => {
  const server = app.listen(0);
  t.after(() => server.close());
  await new Promise((resolve) => server.once('listening', resolve));

  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/health`);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    success: true,
    data: { status: 'ok' }
  });
});

test('unknown API routes return a JSON 404 response', async (t) => {
  const server = app.listen(0);
  t.after(() => server.close());
  await new Promise((resolve) => server.once('listening', resolve));

  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/not-a-route`);
  assert.equal(response.status, 404);
  const result = await response.json();
  assert.equal(result.success, false);
  assert.equal(result.error.message, 'API endpoint not found.');
});

test('chat API rejects requests without an authenticated session', async (t) => {
  const server = app.listen(0);
  t.after(() => server.close());
  await new Promise((resolve) => server.once('listening', resolve));

  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/chats`);
  assert.equal(response.status, 401);
  const result = await response.json();
  assert.equal(result.success, false);
});

test('the Express app serves the frontend landing page', async (t) => {
  const server = app.listen(0);
  t.after(() => server.close());
  await new Promise((resolve) => server.once('listening', resolve));

  const response = await fetch(`http://127.0.0.1:${server.address().port}/`);
  assert.equal(response.status, 200);
  assert.match(await response.text(), /Big questions/);
});
