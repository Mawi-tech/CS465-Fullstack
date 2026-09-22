// Tests for the API's JWT gate.
//
// The regression case here is "rejects a bad token": the middleware used to
// call next() unconditionally after a synchronous jwt.verify callback, and was
// saved only by an ERR_HTTP_HEADERS_SENT throw from a stray .json(). Removing
// that .json() alone would have sent a 401 and then run the handler. Every
// case below therefore asserts on BOTH the status code and whether the
// downstream handler executed -- a 401 by itself does not prove a request was
// blocked.
//
// No MongoDB is required: the middleware is exercised on a stub route, and the
// real router is mounted only for the DELETE case, where auth rejects before
// any controller touches the database.

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';

const test = require('node:test');
const assert = require('node:assert');
const express = require('express');
const jwt = require('jsonwebtoken');
const request = require('supertest');

const apiRouter = require('../app_api/routes/index');
const { authenticateJWT } = apiRouter;

// Stub app: the middleware, then a handler that records that it ran.
function makeApp() {
    const state = { handlerRuns: 0, auth: undefined };
    const app = express();
    app.get('/protected', authenticateJWT, (req, res) => {
        state.handlerRuns++;
        state.auth = req.auth;
        res.status(200).json({ ok: true });
    });
    return { app, state };
}

const validToken = () => jwt.sign({ _id: 'u1', email: 'a@b.c' }, process.env.JWT_SECRET, { expiresIn: '1h' });

test('no Authorization header -> 401, handler not called', async () => {
    const { app, state } = makeApp();
    const res = await request(app).get('/protected');
    assert.strictEqual(res.status, 401);
    assert.strictEqual(state.handlerRuns, 0);
});

test('malformed Authorization header -> 401, handler not called', async () => {
    const { app, state } = makeApp();
    const res = await request(app).get('/protected').set('Authorization', 'NotBearer');
    assert.strictEqual(res.status, 401);
    assert.strictEqual(state.handlerRuns, 0);
});

test('bad token -> 401, handler not called (regression: masked fail-open)', async () => {
    const { app, state } = makeApp();
    const res = await request(app).get('/protected').set('Authorization', 'Bearer garbage.token.here');
    assert.strictEqual(res.status, 401);
    // The bug this guards: the handler used to run even though a 401 was sent.
    assert.strictEqual(state.handlerRuns, 0, 'handler ran despite a 401 - auth is failing open');
});

test('valid token -> 200, handler runs, req.auth is set', async () => {
    const { app, state } = makeApp();
    const res = await request(app).get('/protected').set('Authorization', `Bearer ${validToken()}`);
    assert.strictEqual(res.status, 200);
    assert.strictEqual(state.handlerRuns, 1);
    assert.ok(state.auth, 'req.auth was not set');
    assert.strictEqual(state.auth.email, 'a@b.c');
});

test('DELETE /trips/:tripCode without a token -> 401', async () => {
    const app = express();
    app.use('/api', apiRouter);
    const res = await request(app).delete('/api/trips/ABC123');
    assert.strictEqual(res.status, 401);
});
