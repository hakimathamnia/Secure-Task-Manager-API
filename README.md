# Secure Task Manager API

A REST API where users sign up, log in (email/password with JWT, or Google with Passport.js) and manage **their own** tasks. Built with Express and MongoDB, with the usual security practices and a centralized error handling.

GOMYCODE checkpoint: Backend Development, Advanced Node.js and Express.js.

## Checkpoint requirements

| Requirement | Where |
|-------------|-------|
| JWT signup / login | `src/controllers/authController.js`, `src/utils/token.js` |
| Google OAuth with Passport.js | `src/config/passport.js`, `src/routes/authRoutes.js` |
| JWT stored in an HTTP-only secure cookie | `src/utils/token.js` (`httpOnly`, `secure` in production, `sameSite`) |
| `verifyToken` middleware on private routes | `src/middleware/verifyToken.js` |
| `POST /tasks`, `GET /tasks`, `DELETE /tasks/:id` | `src/routes/taskRoutes.js`, `src/controllers/taskController.js` |
| Only the owner can access or delete a task | every task query is filtered by `owner` |
| helmet | `src/app.js` |
| xss-clean and express-mongo-sanitize | `src/app.js` |
| Rate limiting (login) | `src/middleware/rateLimiters.js` |
| Reusable `AppError` class | `src/utils/AppError.js` |
| Centralized error-handling middleware | `src/middleware/errorHandler.js` |
| `catchAsync()` utility | `src/utils/catchAsync.js` |

## Getting started

Requirements: Node.js 20.12+ and a MongoDB database (local or a free [MongoDB Atlas](https://www.mongodb.com/atlas) cluster).

```bash
git clone https://github.com/hakimathamnia/Secure-Task-Manager-API.git
cd Secure-Task-Manager-API
npm install
cp .env.example .env     # then set MONGO_URI and JWT_SECRET
npm run dev              # http://localhost:3000
```

Generate a strong `JWT_SECRET`:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

## Endpoints

### Authentication

| Method | Route | Access | Description |
|--------|-------|--------|-------------|
| POST | `/auth/signup` | public | Create an account `{ name, email, password }` |
| POST | `/auth/login` | public, rate limited | Log in `{ email, password }` |
| POST | `/auth/logout` | public | Clear the cookie |
| GET | `/auth/me` | private | Current user |
| GET | `/auth/google` | public | Start the Google login |
| GET | `/auth/google/callback` | Google | Google redirects here, the JWT cookie is set |

### Tasks (all private)

| Method | Route | Description |
|--------|-------|-------------|
| POST | `/tasks` | Create a task `{ title, description?, priority?, dueDate?, completed? }` |
| GET | `/tasks` | List my tasks, newest first (`?completed=true\|false`) |
| GET | `/tasks/:id` | One of my tasks |
| PATCH | `/tasks/:id` | Update one of my tasks |
| DELETE | `/tasks/:id` | Delete one of my tasks (`204`) |

A task: `title` (required, max 100), `description` (max 1000), `priority` (`low`, `medium`, `high`), `dueDate`, `completed`.

### Example with curl

The cookie jar (`-c` / `-b`) plays the role of the browser:

```bash
curl -c cookies.txt -H "Content-Type: application/json" \
  -d '{"name":"Hakim","email":"hakim@example.com","password":"Str0ngPassw0rd!"}' \
  http://localhost:3000/auth/signup

curl -b cookies.txt -H "Content-Type: application/json" \
  -d '{"title":"Finish the checkpoint","priority":"high"}' \
  http://localhost:3000/tasks

curl -b cookies.txt http://localhost:3000/tasks
curl -b cookies.txt -X DELETE http://localhost:3000/tasks/<task-id>
```

With Postman, the cookie is stored and sent automatically after login.

## Authentication

- The password is hashed with **bcrypt** (12 rounds) and never returned (`select: false` and removed from the JSON).
- After signup or login, the JWT is sent **only in a cookie**, never in the response body:
  - `httpOnly`: JavaScript cannot read it, so an XSS cannot steal the session
  - `secure`: HTTPS only in production
  - `sameSite=lax`: the cookie is not sent with cross-site POST/DELETE requests (CSRF protection), but still works with the Google redirect
- `verifyToken` rejects a missing, invalid or expired token, a token signed with another algorithm (only `HS256` is accepted, `alg: none` is refused), the token of a deleted user and a token issued before a password change.
- Login answers **the same message** for an unknown email and a wrong password, so the API does not reveal which emails have an account.
- Only `name`, `email` and `password` are read from the signup body (no mass assignment).

### Google OAuth

1. In the [Google Cloud Console](https://console.cloud.google.com/apis/credentials), create an **OAuth client ID** of type *Web application* with the redirect URI `http://localhost:3000/auth/google/callback`.
2. Put the client ID and secret in `.env`.
3. Open http://localhost:3000/auth/google in a browser.

Passport is used **without sessions** (`session: false`): after Google, the API sets the same JWT cookie as a normal login, so every private route works the same way.

- Known Google account: the user is logged in.
- Same email as an existing account: Google is linked to it **only if Google has verified the email** (otherwise someone could take over the account).
- New email: an account is created without a password.
- Without Google credentials in `.env`, the Google routes answer `503` with a clear message and the rest of the API works normally.

## Tasks and access control

Every query includes the owner, taken from the token and never from the request body:

```js
Task.findOneAndDelete({ _id: req.params.id, owner: req.user.id });
```

A user cannot read, update or delete the task of someone else. Such a request answers **404**, not 403, so the API does not even confirm that the task exists. A malformed id answers 400 before any database query.

## Security

| Protection | How |
|------------|-----|
| Security headers | `helmet` (CSP, HSTS, nosniff, no `X-Powered-By`...) |
| NoSQL injection | `express-mongo-sanitize` removes keys like `$gt`; login also requires strings |
| XSS | `xss-clean` escapes HTML in body, query and params |
| Brute force | login: 5 failed attempts per 15 min per IP (successful logins are not counted) |
| Abuse | signup: 10 per hour per IP; whole API: 300 requests per 15 min per IP |
| Large payloads | JSON body limited to 10 kb |
| Secrets | `.env` (ignored by git), `JWT_SECRET` must be 32+ characters or the app refuses to start |

**Note on Express 4:** `xss-clean` and `express-mongo-sanitize` rewrite `req.query`, which is read-only in Express 5. Express 4 is used so that both required packages work as intended.

## Error handling

- **`AppError`** for expected errors (status code, `fail` for 4xx, `error` for 5xx, `isOperational`).
- **`catchAsync`** wraps every async controller, so a rejected promise always reaches the error handler.
- **Centralized error handler** turning library errors into clear responses:

| Error | Response |
|-------|----------|
| Mongoose validation | `400` with one message per field in `details` |
| Invalid ObjectId (`CastError`) | `400` |
| Duplicate email (`11000`) | `409` |
| Invalid / expired JWT | `401` |
| Invalid JSON / body too large | `400` / `413` |
| Too many requests | `429` |
| Unknown route | `404` |
| Bug | `500` with a generic message in production (details only in the server logs) |

Every error has the same shape:

```json
{ "status": "fail", "message": "Invalid input data.", "details": [{ "field": "title", "message": "Title is required" }] }
```

In development, the response also includes the original message and the stack trace.

## Tests

43 integration tests with the Node.js test runner and **supertest**, against a real MongoDB started in memory (`mongodb-memory-server`): your own database is never touched.

```bash
npm test
```

The first run downloads the MongoDB binary (once).

- **Auth**: signup, hashed password, duplicate email, validation, mass assignment, login, same message for wrong email/password, logout
- **verifyToken**: no cookie, wrong secret, expired token, `alg: none`, deleted user
- **Google**: account creation, next login, linking a verified email, refusal for an unverified email, 503 when not configured
- **Tasks**: 401 without login, creation, owner ignored in the body, validation, list and filter, **another user gets 404 on read/update/delete**, malformed id
- **Security**: helmet headers, NoSQL injection, XSS, 10 kb limit, invalid JSON, login rate limit (and successful logins not counted)
- **Errors**: `AppError`, `catchAsync`, JSON 404, no stack trace outside development

## Project structure

```
src/
  server.js                  connects to MongoDB, starts the server, graceful shutdown
  app.js                     middlewares in order, routes, 404, error handler
  config/env.js              loads and checks the environment variables
  config/passport.js         Google strategy and findOrCreateGoogleUser
  models/User.js, Task.js
  controllers/               auth and task logic
  routes/                    auth and task routes
  middleware/                verifyToken, errorHandler, rateLimiters, validateObjectId
  utils/                     AppError, catchAsync, token (JWT + cookie), pick
tests/                       auth, tasks, security
```

## Author

Hakim Athamnia, [github.com/hakimathamnia](https://github.com/hakimathamnia)
