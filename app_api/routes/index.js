const express = require("express");
const router = express.Router();

const tripsController = require("../controllers/trips");
const authController = require("../controllers/authentication");
const jwt = require('jsonwebtoken'); // Enable JSON Web Tokens

router.route('/register').post(authController.register);
router.route('/login').post(authController.login);

// Authenticate a "Bearer <token>" Authorization header.
//
// This must fail closed: next() is only reachable once jwt.verify has actually
// returned a payload. Do not rewrite this using the callback form of
// jwt.verify. jsonwebtoken runs that callback synchronously, so the previous
// version called next() unconditionally after it -- a bad token was rejected
// only because res.sendStatus(401).json(...) threw ERR_HTTP_HEADERS_SENT and
// the exception unwound the middleware first. Dropping just the stray .json()
// sends the 401 and then runs the route handler anyway. The synchronous
// try/catch removes both bugs at once. See tests/auth.test.js.
function authenticateJWT(req, res, next) {
    const authHeader = req.headers['authorization'];

    if (authHeader == null) {
        return res.status(401).json({ message: 'Authorization header required' });
    }

    const headers = authHeader.split(' ');
    if (headers.length !== 2 || headers[0] !== 'Bearer' || !headers[1]) {
        return res.status(401).json({ message: 'Authorization header must be "Bearer <token>"' });
    }

    try {
        req.auth = jwt.verify(headers[1], process.env.JWT_SECRET);
        return next();
    } catch {
        return res.status(401).json({ message: 'Token validation error' });
    }
}

router
    .route("/trips")
    .get(tripsController.tripsList)
    .post(authenticateJWT, tripsController.tripsAddTrip);

router
    .route('/trips/:tripCode')
    .get(tripsController.tripsFindByCode)
    .put(authenticateJWT, tripsController.tripsUpdateTrip)
    .delete(authenticateJWT, tripsController.tripsDeleteTrip);

module.exports = router;
module.exports.authenticateJWT = authenticateJWT;
