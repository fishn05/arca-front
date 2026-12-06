# arca-front

Arca's web frontend, built with TypeScript, Vite, and Tailwind CSS.
Start with [READ.md](READ.md) to get it running.

## Local development

Install dependencies and copy the example environment file before starting Vite:

```sh
pnpm install
cp .env-example .env.local
pnpm dev
```

## API setup

By default, `VITE_API_URL` is empty. The browser sends `/api` requests to Vite,
which forwards them to `http://localhost:20255`.

To use the deployed backend locally, set these values in `.env.local` and restart Vite:

```dotenv
ARCA_API_PROXY_TARGET=https://arca-backend.dcism.org
VITE_API_URL=
```

The browser still sends requests to Vite, so this works on any Vite port.

## Commands

| Command             | Purpose                                          |
| ------------------- | ------------------------------------------------ |
| `pnpm dev`          | Start the development server.                    |
| `pnpm test`         | Run the tests in `tests/`.                       |
| `pnpm build`        | Check TypeScript and build the app into `dist/`. |
| `pnpm preview`      | Preview the production build locally.            |
| `pnpm format:check` | Check formatting across the project.             |
| `pnpm format`       | Format the whole project.                        |

To format specific files, use `pnpm exec prettier --write <files>`.

## Folder layout

| Path               | Contents                                        |
| ------------------ | ----------------------------------------------- |
| `src/main.ts`      | App startup.                                    |
| `src/core/api/`    | API client, endpoint paths, and response types. |
| `src/core/auth/`   | Session handling.                               |
| `src/core/router/` | Routes and access checks.                       |
| `src/features/`    | Pages and components grouped by feature.        |
| `src/shared/`      | Shared components, handlers, and utilities.     |
| `src/style.css`    | Theme and shared styles.                        |
| `public/`          | Static assets.                                  |
| `tests/`           | Automated tests.                                |

## Authentication

Registration sends `first_name` and `last_name`. Login and token refresh use
the API's `access_token` and `refresh_token` fields. Registration returns a
message without signing the user in, so the app sends them to the sign-in page.

Password recovery starts at `/auth/forgot-password`. The reset page expects a link
in the form `/reset-password#token=<token>`. Missing or malformed tokens show a
link to request another email. Unknown routes show the 404 page.

The backend handles email verification and redirects to
`/auth/verify-email?status=success`, `?status=error`, or `?status=expired`.
The page displays the result through a toast and links to sign in. A missing or
unknown status shows an error toast. This redirect only displays a result; it
does not verify an email or create a session in the frontend.

Sign-in, sign-up, password recovery, and password reset also use the shared toast
component for success and error messages.

## Deployment

Run `pnpm build` and serve `dist/`. Configure the host to serve `index.html` for
frontend routes so direct links, including `/reset-password`, reach the app.

For API calls, either forward `/api` requests to the backend on the same origin
or set `VITE_API_URL` before building. Direct browser calls require the API to
allow the frontend's origin. Vite's development proxy does not run in production.
