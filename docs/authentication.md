# Viking Winch Authentication and Authorization

This document describes how authentication works across the Viking Winch frontend, FastAPI backend, and database. Clerk is the sole identity provider. Microsoft accounts sign in through Clerk's Microsoft connection; the application has no separate Microsoft integration.

## 1. Security boundaries

The application has three distinct security boundaries:

1. **The identity provider** authenticates the user and issues a signed access token.
2. **The FastAPI backend** validates that token and converts it into an application principal.
3. **The database authorization layer** checks that principal against the requested squadron, winch, and operator records.

The frontend controls the user experience, but it is not trusted to make authorization decisions. The backend repeats the important checks for every protected operation before reading or mutating operational data.

## 2. Clerk flow

### 2.1 Sign-in

`src/main.tsx` creates a `ClerkProvider` using the configured publishable key. If the key is missing, it renders a configuration error instead of the app. `src/pages/App.tsx` then uses Clerk hooks to determine whether the user is loaded, signed in, or signed out.

When the user is signed out, the app renders `LoginPage`. When signed in, the
app requests `/home`, which returns the operator and their squadron's winches. It
opens the operational winch application only when the authenticated account
resolves to one saved user.

### 2.2 API token creation

Clerk authentication and API authentication are separate concepts:

- The Clerk session establishes that the browser user is signed in.
- A Clerk JWT template creates a token intended for the Viking Winch API.

The template name is configurable through `VITE_CLERK_JWT_TEMPLATE` and defaults to `eagle_api`:

```text
VITE_CLERK_JWT_TEMPLATE=eagle_api
```

When `App` mounts, it registers a token provider with `setApiTokenProvider`. That provider calls:

```ts
getToken({template: CLERK_JWT_TEMPLATE})
```

The template must produce a token whose issuer, audience, and signing keys match the backend's Clerk configuration:

```text
CLERK_ISSUER=https://your-clerk-issuer
CLERK_AUDIENCE=eagle_api
CLERK_JWKS_URL=https://your-clerk-issuer/.well-known/jwks.json
```

The token only needs to identify the Clerk user. For `/home`, and for any
request from a user it has not seen before, the backend uses the verified Clerk
`sub` to retrieve the user through the Clerk Backend API using
`CLERK_SECRET_KEY`. Other requests use the user already saved in Firestore. The backend reads administrator-managed Clerk
`public_metadata` fields named `operator_sn` and `squadron_id`, validates them
against Firestore, and creates or updates that person's record in `users`. Firestore
remains the authorization source after that.

### 2.3 Attaching the token to requests

All frontend API calls go through `src/core/http/fetchClient.ts`. Before making a request, `apiFetch` asks the registered provider for a token. When a token is available and the caller has not already supplied an `Authorization` header, the client sends:

```http
Authorization: Bearer <access-token>
```

The token provider is cleared when the relevant auth component unmounts. This prevents a stale provider from being used after leaving the authenticated app.

## 3. Microsoft accounts and invitations

### 3.1 Signing in with Microsoft

Microsoft sign-in is a Clerk connection, not a separate integration. Enable it in the Clerk dashboard under **SSO connections** → **Microsoft**. To limit sign-in to the organisation, give the connection custom Microsoft app credentials and restrict sign-in to the organisation's email domain.

No code change is needed: the `<SignInButton mode="modal">` on `LoginPage` shows the Microsoft option once the connection is enabled.

### 3.2 Invite-only sign-up

Clerk's sign-up mode is **Restricted**, so accounts can only be created from an invitation. `LoginPage` therefore offers sign-in only; an invited user completes registration from the invitation link.

Each invitation must carry this `public_metadata`, which Clerk copies onto the new user:

| Field | Required | Meaning |
|---|---|---|
| `operator_sn` | Yes | The operator's service number; becomes the ID of their record in `users`, so it cannot contain a slash. Use capitals and no spaces, or nobody can add them as a trainee. The legacy key `service_no` is accepted as a fallback. |
| `squadron_id` | Yes | Must match the ID of a record in `squadrons` exactly, including capitals. |

The Clerk user must also have a non-empty first and last name; together they become the user's `name`.

### 3.3 What happens at sign-in

- On the first authenticated API request, the backend fetches the Clerk user, validates the metadata, and creates the user's record with the Clerk user ID in `auth_subject`.
- Each `/home` request refreshes the user's name and squadron from Clerk. The app sends one when it opens and when a new tab is added, so a squadron change applies the next time the app is opened. Other requests do not ask Clerk about a known user.
- If the metadata names a squadron that does not exist, the request is rejected with `403`.
- If the metadata's `operator_sn` is already linked to a different Clerk user, or changes for an already-linked user, the request is rejected with `403`. Relinking is an administrator action in the database.
- If two users have the same Clerk user ID, that login is rejected with `403` until an administrator fixes it. Signing in never creates a second one, so this can only come from editing the database by hand.

## 4. Backend token validation

The backend implementation is in `backend/auth.py`. Protected routers depend on `get_current_principal`, which performs the following sequence:

1. Require an HTTP Bearer token.
2. Load the Clerk issuer, audience, and JWKS URL (`503` if any is missing).
3. Reject the token with `401` if its issuer is not Clerk's, before any key lookup.
4. Download or reuse Clerk's JWKS client and find the token's signing key (`401` if the key is unknown).
5. Verify the JWT signature using an allowed asymmetric algorithm.
6. Verify the configured issuer and audience.
7. Require `exp`, `iat`, and a non-empty `sub` claim.
8. Find the user whose `auth_subject` is `sub` with `UserService.resolve` and convert the result into a `Principal`. `resolve` asks Clerk only about a user it has not seen before. `/home` depends on `get_refreshed_principal` instead, which calls `UserService.refresh` and always asks Clerk.

Step 3 reads the token's issuer before verification, but only to reject a token from another issuer early; without it, that token's unknown signing key would force a key refetch. Nothing read from an unverified token is ever used to accept it.

### 4.1 Failure responses

Authentication failures use standard HTTP semantics:

- `401 Unauthorized`: missing, malformed, expired, wrong-issuer, unknown-signing-key, invalid-signature, or invalid-audience token.
- `403 Forbidden`: a valid token exists, but it is not mapped to the required squadron or operator.
- `503 Service Unavailable`: the server is missing Clerk configuration, cannot reach Clerk's JWKS endpoint, or cannot reach the Clerk Backend API when it needs the user's profile.

The backend logs rejection reasons without logging token contents.

## 5. The application principal

After validation, the backend represents the caller with the immutable `Principal` dataclass:

```python
Principal(
    subject="user_2abc...",  # Clerk user ID
    squadron_id="123 VGS",
    operator_sn="SGT-2005",
)
```

Every principal is one person: `operator_sn` and `squadron_id` come from the user record found with the Clerk `sub`. Authorization checks compare the requested squadron, winch, and operator against these values.

`Principal` also has a `bypass_authorization` flag, `False` by default. Only the test dependency override in `backend/conftest.py` sets it; a principal built from a real token never does.

## 6. Route protection

The day-log, launch and winch routers attach `Depends(get_current_principal)` at router level, so every endpoint under `/winches/{winch_id}` requires a bearer token. `/home` and the development reset each have one endpoint, which asks for the principal itself.

Endpoints also receive the principal explicitly and pass it to their service. This keeps authentication and authorization separate:

- Router dependency: “Is there a valid authenticated principal?”
- `AuthorizationService`, called by the service: “Can this principal access this exact resource?”

The `/health` endpoint is intentionally separate and needs no token. It only says that the API is running. It does not use the database, because anyone can call it and each read counts towards the bill.

## Development reset authorization

The `POST /dev/reset-testvgs` endpoint is protected by both authentication and
an explicit administrator allow-list. Configure the backend with:

```text
ENVIRONMENT=preview
ADMIN_OPERATOR_SERVICE_NOS=OFF-1001
```

The endpoint is available only when `ENVIRONMENT` is `local` or `preview`;
`production` is always denied server-side. The frontend reset control
is separately rendered only when `VITE_ENVIRONMENT` is one of those
development values. Configure production explicitly as
`ENVIRONMENT=production` and do not configure administrator service numbers
there.

## 7. Resource-level authorization rules

These checks are methods of `AuthorizationService` in
`backend/domain/auth/service.py`. Services call the ones that read records
inside their own transaction, so the check and the work see the same data.

### Winches

`winch` loads the winch and checks its squadron:

- Individual-operator principals may access only winches in the resolved
  operator's squadron.

Every endpoint under `/winches/{winch_id}` makes this check. An undo looks for the launch only in that winch's day, so another winch's launch is refused with `409`. A new remark or repair does the same, and answers `404`. A repair is looked for only on that winch, and answers `404` too.

Anyone who passes this check may add a repair, and sign one as its worker or its supervisor. Only the person who added a repair can delete it, and only while nobody else has signed it. Anyone else gets `403`. A signature is always the caller's own, and one person cannot sign as both. EAGLE does not know who is a supervisor until #130.

### Users

`user` ensures the requested operator exists and matches the caller's authorization:

- An individual-operator principal may act only as the operator represented by its token.
- No endpoint lists the operators in a squadron. A winch's day names only the
  operator signed on to it, with just the service number of their trainee, and
  whoever has signed a repair. One repair also names who added it. An
  export names only the people in that day's records.
- `GET /people/{service_no}` gives only the initials of someone in the caller's
  squadron, so an operator can check a trainee's number. Every other number gets
  the same `404`, which does not say whether it belongs to another squadron.

`launch_operator` decides who a launch may be recorded under. Once
someone has signed on to the winch that day, only the latest person to sign on
may record, under their own service number or their trainee's. Before that, the
caller may record only under their own.

Requests do not name the caller or the squadron. The backend takes the caller from the token and the squadron from the winch, so neither can be made up. The people a request does name are checked: the driver of a launch as above, and a trainee must be in the winch's squadron.

### Administrators

`require_admin` allows only the operators listed in
`ADMIN_OPERATOR_SERVICE_NOS`. It protects the development reset.

## 8. Configuration responsibilities

### Backend

The backend requires all four Clerk settings. If one is missing, protected requests fail with `503` rather than silently skipping validation:

```text
CLERK_ISSUER=...
CLERK_AUDIENCE=...
CLERK_JWKS_URL=...
CLERK_SECRET_KEY=...
```

`CORS_ALLOWED_ORIGINS` is a comma-separated allowlist. If set, it replaces the local default list. Production deployments should set it explicitly to the deployed frontend origin.

### Frontend

The frontend needs:

```text
VITE_CLERK_JWT_TEMPLATE=eagle_api
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=...
VITE_API_URL=...
```

Each Clerk user must have an individual account. Each invitation must set
`public_metadata.operator_sn` and `public_metadata.squadron_id` (see §3.2);
the first authenticated API request then creates the user's record with
the Clerk user ID in `auth_subject`. Existing
users are refreshed from the Clerk profile when the app is opened. Shared squadron
credentials are not supported after cutover, and the frontend no longer asks
the user to select an operator.

## 9. CORS versus authentication

CORS is a browser-origin policy, not an authentication mechanism. It controls which browser origins may read responses from the API. A non-browser client can still send requests without CORS being involved, so every protected API route must continue to validate its bearer token.

The backend's built-in defaults now allow only the local Vite origin:

```text
http://localhost:5173
http://127.0.0.1:5173
```

The deployed frontend origin should be supplied through `CORS_ALLOWED_ORIGINS`; it is not hard-coded into the application defaults.

## 10. End-to-end request sequence

A protected request follows this sequence:

```text
Invited user signs in to Clerk (email or Microsoft)
        |
        v
Clerk session is available in the React app
        |
        v
getToken({ template: "eagle_api" })
        |
        v
apiFetch adds Authorization: Bearer <JWT>
        |
        v
FastAPI HTTPBearer extracts the token
        |
        v
backend loads the Clerk issuer, audience and JWKS configuration
        |
        v
JWT signature, issuer, audience, exp, iat, and sub are verified
        |
        v
the backend finds the user linked to the Clerk subject
        |
        v
the service checks squadron/winch/operator ownership
        |
        v
repository reads or writes Firestore
```

At no point does the backend trust browser-selected operator, squadron, or
client-side profile data as proof of authorization. Provider identity is resolved
server-side to the saved user and squadron records.

Browsers cannot reach Firestore themselves. `backend/firestore.rules` refuses every
read and write that does not come from the API.

## 11. Operational checklist

Before deploying the authenticated stack:

1. Configure the backend Clerk issuer, audience, JWKS URL, and secret key.
2. Configure the frontend API URL and the Clerk publishable key.
3. Ensure the Clerk JWT template's audience matches `CLERK_AUDIENCE`.
4. Invite each operator with `public_metadata.operator_sn` and
   `public_metadata.squadron_id` set on the invitation.
5. Enable the Microsoft connection in Clerk and set sign-up to Restricted
   (invite-only).
6. Set `CORS_ALLOWED_ORIGINS` to the exact deployed frontend origin.
7. Confirm the frontend sends an `Authorization` header to a protected endpoint.
8. Confirm requests without a token receive `401`.
9. Confirm a valid user from another squadron receives `403` for the protected resource.
10. Keep `/health` available for platform health checks, but do not use it as proof that the database answers or that protected routes work.
