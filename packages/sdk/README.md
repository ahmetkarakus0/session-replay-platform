# @errorreplay/sdk

Browser SDK. Records the DOM (via rrweb), clicks, and errors (`error`, `unhandledrejection`, `console.error`) and sends them to the ingest service. From the dashboard, the user session at the moment of the error can be watched like a video.

The SDK is distributed as a **single IIFE file** (`sdk.js`) and loaded via a `<script>` tag. It is not published as an npm package; therefore in React and Next.js the same script is loaded — only the loading method changes.

## Contents

- [How it works](#how-it-works)
- [Requirements](#requirements)
- [Vanilla JS](#vanilla-js)
- [React (Vite / CRA)](#react-vite--cra)
- [Next.js — App Router](#nextjs--app-router)
- [Next.js — Pages Router](#nextjs--pages-router)
- [Global API](#global-api)
- [Testing your setup](#testing-your-setup)
- [Privacy / masking](#privacy--masking)
- [Troubleshooting](#troubleshooting)
- [Development](#development)

## How it works

The script starts itself as soon as it loads; there is no separate `init()` call. Configuration is read from the attributes of the `<script>` tag that loads it:

| Attribute | Required | Description |
|---|---|---|
| `data-key` | yes | The project's public key (`pk_...`). Obtained from the project page in the dashboard. |
| `data-endpoint` | no | Ingest URL. If omitted, `{script origin}/ingest` is used. |

If `data-key` is missing, the SDK does not start (only a `console.debug` message appears in the console).

Once the script loads successfully, the `window.ErrorReplay` global is created ([Global API](#global-api)).

## Requirements

1. A URL that serves the SDK. In local development the API serves it at `GET http://localhost:4000/sdk.js` (run `yarn build` inside `packages/sdk` first).
2. The project's public key.
3. The site's origin (e.g. `http://localhost:3000`) must be on the project's **`allowed_origins`** list. Otherwise ingest returns `403`.

The examples below use these values; replace them for your environment:

```
SDK URL:  http://localhost:4000/sdk.js
Endpoint: http://localhost:4000/ingest
Key:      pk_xxx
```

---

## Vanilla JS

### Option 1 — Static `<script>` tag (recommended)

Add it in `index.html`, preferably at the top of `<head>` so page errors are also caught:

```html
<!doctype html>
<html>
  <head>
    <script
      src="http://localhost:4000/sdk.js"
      data-key="pk_xxx"
      data-endpoint="http://localhost:4000/ingest"
      async
    ></script>
  </head>
  <body>
    ...
  </body>
</html>
```

> If you use `async`, errors that occur before the SDK loads are not caught. If early errors matter, load it without `async` at the start of `<head>`.

### Option 2 — Dynamic loading

When you need to set the key at runtime (e.g. a `?key=` param, environment-based key):

```html
<script>
  (function () {
    var s = document.createElement("script");
    s.src = "http://localhost:4000/sdk.js";
    s.async = true;
    // attributes must be set BEFORE the script is added to the DOM
    s.setAttribute("data-key", "pk_xxx");
    s.setAttribute("data-endpoint", "http://localhost:4000/ingest");
    document.head.appendChild(s);
  })();
</script>
```

### User identity and manual errors

```html
<script>
  // After the SDK has loaded
  window.ErrorReplay?.identify("user_123");

  try {
    riskyThing();
  } catch (err) {
    window.ErrorReplay?.captureException(err, { feature: "checkout" });
  }
</script>
```

---

## React (Vite / CRA)

The SDK is not imported as a package; you load the script.

### Option 1 — `index.html` (simplest)

Add the tag from [Vanilla JS Option 1](#option-1--static-script-tag-recommended) to the root `index.html` (Vite) or `public/index.html` (CRA). No React code changes needed.

To supply the key from env, Vite supports `%VITE_ER_KEY%` placeholders in `index.html`:

```html
<script
  src="%VITE_ER_SDK_URL%"
  data-key="%VITE_ER_KEY%"
  data-endpoint="%VITE_ER_ENDPOINT%"
></script>
```

```bash
# .env
VITE_ER_SDK_URL=http://localhost:4000/sdk.js
VITE_ER_KEY=pk_xxx
VITE_ER_ENDPOINT=http://localhost:4000/ingest
```

### Option 2 — Load via component

`src/ErrorReplay.tsx`:

```tsx
import { useEffect } from "react";

type Props = {
  publicKey: string;
  sdkUrl: string;
  endpoint?: string;
};

export function ErrorReplay({ publicKey, sdkUrl, endpoint }: Props) {
  useEffect(() => {
    // In StrictMode the effect runs twice; don't add the script again.
    if (document.querySelector(`script[src="${sdkUrl}"]`)) return;

    const s = document.createElement("script");
    s.src = sdkUrl;
    s.async = true;
    s.setAttribute("data-key", publicKey);
    if (endpoint) s.setAttribute("data-endpoint", endpoint);
    document.head.appendChild(s);

    // Do NOT remove the script on cleanup: the SDK keeps recording and
    // cannot be restarted because of window.__ER_LOADED__.
  }, [publicKey, sdkUrl, endpoint]);

  return null;
}
```

Render once at the app root (`src/main.tsx`):

```tsx
import { createRoot } from "react-dom/client";
import { ErrorReplay } from "./ErrorReplay";
import App from "./App";

createRoot(document.getElementById("root")!).render(
  <>
    <ErrorReplay
      publicKey={import.meta.env.VITE_ER_KEY}
      sdkUrl={import.meta.env.VITE_ER_SDK_URL}
      endpoint={import.meta.env.VITE_ER_ENDPOINT}
    />
    <App />
  </>,
);
```

> In CRA, use `process.env.REACT_APP_*` instead of `import.meta.env.VITE_*`.

### TypeScript types

For `window.ErrorReplay`, add `src/er.d.ts`:

```ts
export {};

declare global {
  interface Window {
    ErrorReplay?: {
      identify: (userId: string) => void;
      captureException: (err: unknown, meta?: Record<string, unknown>) => void;
    };
  }
}
```

### Identifying the user and Error Boundary

React render errors may not reach `window.onerror` (Error Boundary catches them). Report them manually inside the boundary:

```tsx
import { Component, type ErrorInfo, type ReactNode } from "react";

export class AppErrorBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    window.ErrorReplay?.captureException(error, {
      componentStack: info.componentStack,
    });
  }

  render() {
    return this.state.failed ? <p>Something went wrong.</p> : this.props.children;
  }
}
```

To attach the user after login:

```tsx
useEffect(() => {
  if (user?.id) window.ErrorReplay?.identify(user.id);
}, [user?.id]);
```

---

## Next.js — App Router

Add it to the root layout with `next/script`. `data-*` attributes are passed through to the `<script>` tag as-is.

### Env variables

```bash
# .env.local
NEXT_PUBLIC_ER_SDK_URL=http://localhost:4000/sdk.js
NEXT_PUBLIC_ER_KEY=pk_xxx
NEXT_PUBLIC_ER_ENDPOINT=http://localhost:4000/ingest
```

### `app/layout.tsx`

```tsx
import Script from "next/script";
import type { ReactNode } from "react";

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        {children}
        <Script
          id="error-replay"
          src={process.env.NEXT_PUBLIC_ER_SDK_URL}
          data-key={process.env.NEXT_PUBLIC_ER_KEY}
          data-endpoint={process.env.NEXT_PUBLIC_ER_ENDPOINT}
          strategy="afterInteractive"
        />
      </body>
    </html>
  );
}
```

- `layout.tsx` is a Server Component; `next/script` works fine here — no `"use client"` needed.
- The layout does not remount on route changes; the script loads once and recording continues across SPA navigations.
- `strategy="afterInteractive"` loads after hydration. To load earlier, use `"beforeInteractive"`, but that strategy only works in the root layout with the App Router.

### Usage from Client Components

`app/providers/identify.tsx`:

```tsx
"use client";

import { useEffect } from "react";

export function Identify({ userId }: { userId: string }) {
  useEffect(() => {
    window.ErrorReplay?.identify(userId);
  }, [userId]);
  return null;
}
```

Error page `app/error.tsx` (for route segment errors):

```tsx
"use client";

import { useEffect } from "react";

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    window.ErrorReplay?.captureException(error, { digest: error.digest });
  }, [error]);

  return <button onClick={reset}>Try again</button>;
}
```

Add the `er.d.ts` file from the React section to your project for `window.ErrorReplay` types.

---

## Next.js — Pages Router

### Env variables

Same as App Router (`.env.local`, `NEXT_PUBLIC_*`).

### `pages/_app.tsx`

```tsx
import type { AppProps } from "next/app";
import Script from "next/script";

export default function MyApp({ Component, pageProps }: AppProps) {
  return (
    <>
      <Component {...pageProps} />
      <Script
        id="error-replay"
        src={process.env.NEXT_PUBLIC_ER_SDK_URL}
        data-key={process.env.NEXT_PUBLIC_ER_KEY}
        data-endpoint={process.env.NEXT_PUBLIC_ER_ENDPOINT}
        strategy="afterInteractive"
      />
    </>
  );
}
```

> Do **not** put the `next/script` component in `_document.tsx`; with Pages Router it is recommended in `_app.tsx`. The `beforeInteractive` strategy, however, only works in `_document.tsx`.

### Identifying the user

```tsx
// In pages/_app.tsx, inside a component that has session info
import { useEffect } from "react";

useEffect(() => {
  if (user?.id) window.ErrorReplay?.identify(user.id);
}, [user?.id]);
```

### Manual error reporting

In Pages Router, `pages/_error.tsx` handles server and client errors:

```tsx
import type { NextPageContext } from "next";

function ErrorPage({ statusCode }: { statusCode?: number }) {
  return <p>{statusCode ? `Error ${statusCode}` : "Client error"}</p>;
}

ErrorPage.getInitialProps = ({ res, err }: NextPageContext) => {
  if (typeof window !== "undefined" && err) {
    window.ErrorReplay?.captureException(err);
  }
  return { statusCode: res?.statusCode ?? err?.statusCode };
};

export default ErrorPage;
```

---

## Global API

Accessed via `window.ErrorReplay` after the script loads. Because `window.ErrorReplay` is `undefined` before the SDK loads (or during SSR), always call with `?.`.

| Method | Description |
|---|---|
| `identify(userId: string)` | Attaches a user reference to subsequent sends. Empty/invalid values are ignored; overly long values are truncated. Pass an internal user ID, not PII. |
| `captureException(err: unknown, meta?: Record<string, unknown>)` | Reports an error manually (`kind: "manual"`). |

Automatically captured: `window.onerror`, `unhandledrejection`, `console.error`. Resource/image load errors and `console.warn` are not captured. The same error within 1s is deduplicated; at most 30 errors are sent per minute.

Errors inside the SDK are swallowed; they are never thrown to the host page.

## Testing your setup

### 1. Prepare

1. Start the API (`yarn dev` in `apps/api`) and build the SDK (`yarn build` in `packages/sdk`).
2. Create a project in the dashboard and copy its public key (`pk_...`).
3. Add the origin you will open the test page from to the project's **allowed origins**. Origins are matched exactly: `http://127.0.0.1:5500` and `http://localhost:5500` are **different** origins, and a page opened from disk (`file://`) has the origin `null`, which is rejected. Serve the page over HTTP (VS Code Live Server, `npx serve`, `python -m http.server`). The API caches project data for up to 30s, so wait a moment after changing the list.
4. Open the page, then check **DevTools → Network** for `POST /ingest` returning `200 {"ok":true}`.

### 2. Test page: one button per error type

The SDK captures four error kinds: `js`, `promise`, `console` and `manual`. Pick the example for your stack ([Vanilla JS](#2a-vanilla-js), [React](#2b-react-vite), [Next.js](#2c-nextjs-app-router)); all of them produce the same errors, so the table in [step 3](#3-what-you-should-see) applies to each.

#### 2a. Vanilla JS

Save this as `test/index.html`, replace `pk_xxx`, and serve it from an allowed origin:

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <title>ErrorReplay SDK test</title>
    <script
      src="http://localhost:4000/sdk.js"
      data-key="pk_xxx"
      data-endpoint="http://localhost:4000/ingest"
    ></script>
  </head>
  <body>
    <h1>ErrorReplay SDK test</h1>

    <p>
      <label>Name (masked in replay): <input id="name" /></label>
      <label>Password (masked): <input id="pw" type="password" /></label>
    </p>

    <!-- kind: "js" — uncaught exception → window "error" event -->
    <button onclick="throw new Error('Uncaught js error')">js: throw</button>

    <!-- kind: "js" — runtime TypeError (browser-generated, not thrown by you) -->
    <button onclick="null.foo()">js: TypeError</button>

    <!-- kind: "promise" — unhandledrejection with an Error -->
    <button onclick="Promise.reject(new Error('Unhandled promise rejection'))">
      promise: reject(Error)
    </button>

    <!-- kind: "promise" — rejection with a non-Error value -->
    <button onclick="Promise.reject({ code: 'E_PAYMENT', orderId: 42 })">
      promise: reject(object)
    </button>

    <!-- kind: "promise" — async function that throws and is never awaited/caught -->
    <button
      onclick="(async () => { await fetch('http://localhost:4000/nope'); throw new Error('async failed'); })()"
    >
      promise: async throw
    </button>

    <!-- kind: "console" — console.error(...) -->
    <button onclick="console.error('Console error', { userId: 7 })">console: error</button>
    <button onclick="console.error(new Error('Error passed to console.error'))">
      console: error(Error)
    </button>

    <!-- kind: "manual" — ErrorReplay.captureException(err, meta) -->
    <button
      onclick="try { JSON.parse('{bad json'); } catch (e) { ErrorReplay.captureException(e, { feature: 'settings' }); }"
    >
      manual: captureException
    </button>
    <button onclick="ErrorReplay.captureException('just a string', { step: 3 })">
      manual: string
    </button>

    <!-- NOT captured (by design) -->
    <button onclick="console.warn('warnings are ignored')">console.warn (ignored)</button>
    <img src="/does-not-exist.png" alt="broken image (ignored)" />

    <script>
      ErrorReplay?.identify("user_123"); // optional: attach a user to the session
    </script>
  </body>
</html>
```

> The SDK script has no `async` here so it is ready before the buttons are clicked. `ErrorReplay` is only defined once the script has loaded and `data-key` is present; use `ErrorReplay?.` in real pages.

#### 2b. React (Vite)

Load the script as described in [React (Vite / CRA)](#react-vite--cra) (the `index.html` tag is enough), then add this component. It is a plain React component with no SDK import; it only uses the `window.ErrorReplay` global (typed by `er.d.ts` from the React section).

`src/ErrorTester.tsx`:

```tsx
import { Component, useState, type ReactNode } from "react";

/** Catches render errors and reports them manually (kind: "manual"). */
class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: Error) {
    window.ErrorReplay?.captureException(error, { source: "ErrorBoundary" });
  }
  render() {
    return this.state.failed ? (
      <p>
        Render error reported. <button onClick={() => this.setState({ failed: false })}>Reset</button>
      </p>
    ) : (
      this.props.children
    );
  }
}

function Bomb() {
  throw new Error("Render error from <Bomb />");
}

export function ErrorTester() {
  const [explode, setExplode] = useState(false);

  return (
    <Boundary>
      <h1>ErrorReplay SDK test</h1>

      <p>
        <label>Name (masked): <input /></label>{" "}
        <label>Password (masked): <input type="password" /></label>
      </p>

      {/* kind: "js" — thrown inside an event handler reaches window "error" */}
      <button
        onClick={() => {
          throw new Error("Uncaught js error");
        }}
      >
        js: throw in handler
      </button>

      {/* kind: "promise" */}
      <button onClick={() => void Promise.reject(new Error("Unhandled promise rejection"))}>
        promise: reject(Error)
      </button>
      <button
        onClick={() => {
          void (async () => {
            await fetch("/does-not-exist");
            throw new Error("async handler failed");
          })();
        }}
      >
        promise: async throw
      </button>

      {/* kind: "console" */}
      <button onClick={() => console.error("Console error", { userId: 7 })}>
        console: error
      </button>

      {/* kind: "manual" */}
      <button
        onClick={() => {
          try {
            JSON.parse("{bad json");
          } catch (err) {
            window.ErrorReplay?.captureException(err, { feature: "settings" });
          }
        }}
      >
        manual: captureException
      </button>

      {/* render error → Error Boundary → manual */}
      <button onClick={() => setExplode(true)}>manual: render error (boundary)</button>
      {explode && <Bomb />}
    </Boundary>
  );
}
```

Render `<ErrorTester />` inside `<App />` (for example under a `/test` route).

Notes:
- Errors thrown in event handlers and unhandled promise rejections are **not** caught by an Error Boundary, but they do reach `window`, so the SDK records them automatically (`js` / `promise`).
- Render errors are caught by the boundary, so they never reach `window.onerror`; this is why the boundary calls `captureException` (`manual`). React itself may also log the caught error with `console.error`, which can add an extra `console` entry next to the `manual` one. In `npm run dev`, React Strict Mode and the Vite overlay can duplicate or surface errors differently than a production build; use `vite build && vite preview` for a clean check.

#### 2c. Next.js (App Router)

Load the script in `app/layout.tsx` as described in [Next.js — App Router](#nextjs--app-router), then create a test page. The SDK runs only in the browser, so the buttons live in a Client Component.

`app/test-er/ErrorTester.tsx`:

```tsx
"use client";

import { useState } from "react";

function Bomb(): never {
  throw new Error("Render error from <Bomb />");
}

export function ErrorTester() {
  const [explode, setExplode] = useState(false);

  return (
    <div>
      <h1>ErrorReplay SDK test</h1>

      <p>
        <label>Name (masked): <input /></label>{" "}
        <label>Password (masked): <input type="password" /></label>
      </p>

      {/* kind: "js" */}
      <button
        onClick={() => {
          throw new Error("Uncaught js error");
        }}
      >
        js: throw in handler
      </button>

      {/* kind: "promise" */}
      <button onClick={() => void Promise.reject(new Error("Unhandled promise rejection"))}>
        promise: reject(Error)
      </button>
      <button
        onClick={() => {
          void (async () => {
            await fetch("/api/does-not-exist");
            throw new Error("async handler failed");
          })();
        }}
      >
        promise: async throw
      </button>

      {/* kind: "console" */}
      <button onClick={() => console.error("Console error", { userId: 7 })}>
        console: error
      </button>

      {/* kind: "manual" */}
      <button
        onClick={() => {
          try {
            JSON.parse("{bad json");
          } catch (err) {
            window.ErrorReplay?.captureException(err, { feature: "settings" });
          }
        }}
      >
        manual: captureException
      </button>

      {/* render error → nearest error.tsx → manual (see below) */}
      <button onClick={() => setExplode(true)}>manual: render error (error.tsx)</button>
      {explode && <Bomb />}
    </div>
  );
}
```

`app/test-er/page.tsx`:

```tsx
import { ErrorTester } from "./ErrorTester";

export default function Page() {
  return <ErrorTester />;
}
```

Open `http://127.0.0.1:3000/test-er` (the origin must be on `allowed_origins`).

For the render-error button, add the `app/error.tsx` from [Next.js — App Router](#usage-from-client-components); it calls `captureException(error, { digest })`, so the render error shows up as `manual`. Without `error.tsx`, a render error unmounts the page and is only recorded if it also reaches `window`.

Notes:
- Errors that happen on the **server** (Server Components, route handlers, `getServerSideProps`) are never seen by the SDK. Only code running in the browser is captured.
- `next dev` shows its own error overlay and re-renders in Strict Mode, which can duplicate logs. Check a production build (`next build && next start`) when the numbers matter.
- If `window.ErrorReplay` is `undefined`, the script has not loaded yet. With `strategy="afterInteractive"` it loads shortly after hydration, so click the buttons a second after the page opens.
- Pages Router: use the same `ErrorTester` (without `"use client"`) in `pages/test-er.tsx`, and report render errors from `pages/_error.tsx` as shown in [Next.js — Pages Router](#manual-error-reporting).

### 3. What you should see

Click a few buttons, type something into the inputs, wait ~1–2 seconds (errors flush after a 1s debounce), then open the project's **Errors** list in the dashboard.

| Button | `kind` in dashboard | Message / notes |
|---|---|---|
| `js: throw` | `js` | `Uncaught js error`, with stack, plus `filename` / `lineno` / `colno` in meta |
| `js: TypeError` | `js` | Browser message such as `Cannot read properties of null (reading 'foo')` |
| `promise: reject(Error)` | `promise` | `Unhandled promise rejection`, with stack |
| `promise: reject(object)` | `promise` | The object is JSON-serialized: `{"code":"E_PAYMENT","orderId":42}`, no stack |
| `promise: async throw` | `promise` | `async failed`, with stack |
| `console: error` | `console` | Arguments joined into the message, serialized args in meta; the replay also shows a console entry |
| `console: error(Error)` | `console` | Error message, stack taken from the Error argument |
| `manual: captureException` | `manual` | The `SyntaxError` message and stack, with `{ "feature": "settings" }` in meta |
| `manual: string` | `manual` | `just a string`, no stack |
| React / Next.js `render error` | `manual` | `Render error from <Bomb />`, with `source: "ErrorBoundary"` (React) or `digest` (Next.js) in meta |

The React and Next.js examples use the same wording for the buttons they share (`js: throw in handler`, `promise: reject(Error)`, `promise: async throw`, `console: error`, `manual: captureException`), so the rows above apply to them as well.

Open any error and press the replay button: the session should play from the page load up to the moment of the error. The typed name and password appear as `*` characters (inputs are always masked).

### 4. Limits that can look like "missing errors"

- The same `kind` + message + stack within **1 second** is recorded once. Clicking one button rapidly produces a single error.
- At most **30 errors per minute** are accepted; extra ones are dropped silently.
- Resource load failures (broken `<img>`/`<script>`) and `console.warn` are not captured.
- Errors thrown **before** the SDK script has loaded (for example when it is loaded with `async`) are not captured.
- Errors with the same normalized message and first stack frame are grouped into one error group; the count increases instead of a new row appearing.

### 5. Starting from a clean state

The SDK keeps its session in `sessionStorage` under the key `er_session` (id + next `seq`). If you reset the database, change the key, or fix the allowed origins after failed attempts, clear it, otherwise the SDK keeps sending a `seq` the API has never seen and gets `400 bad_request`:

```js
sessionStorage.removeItem("er_session"); // then reload the page
```

Closing the tab also clears it.

## Privacy / masking

By default all inputs are recorded **masked** (including passwords), and this cannot be relaxed. Extra controls via HTML attributes:

```html
<div data-no-record>This area never enters the recording (blocked)</div>
<p data-mask>This text is masked in the recording</p>
```

Same in JSX: `<div data-no-record>...</div>`.

> Text of `<option>` tags is not masked; do not put sensitive info in option labels.

## Troubleshooting

| Symptom | Cause / fix |
|---|---|
| Nothing is sent; console shows `missing data-key` (debug level) | `data-key` is empty or the env var is undefined. In Next.js, confirm the env starts with `NEXT_PUBLIC_` and restart the dev server. |
| Ingest `403` (`origin_not_allowed`) | The site's origin is not on the project's `allowed_origins` list. The match is exact (`localhost` ≠ `127.0.0.1`, port included); `file://` pages send origin `null` and are always rejected. |
| Ingest `400` (`bad_request`) with `"seq"` > 0 | Stale session: the API does not know this session (first request failed, or the DB was reset). Remove `er_session` from Session Storage and reload. See [Testing your setup](#5-starting-from-a-clean-state). |
| `invalid public key` warning | Wrong key or the project was deleted. The SDK stops sending for that session. |
| `quota_exceeded` | Project quota is full; batches are dropped and not retried. |
| `window.ErrorReplay` is `undefined` | Script has not loaded yet or `data-key` is missing. Always use `?.`. |
| Double init in React StrictMode | SDK is guarded by `window.__ER_LOADED__`; do not remove the script in effect cleanup. |
| Script `404` | Run `yarn build` in `packages/sdk`; the API serves `dist/sdk.js` from `SDK_DIST_PATH`. |
| CSP blocking | Add the SDK and ingest origin to `script-src` and `connect-src`. |

## Development

```bash
yarn build        # produces dist/sdk.js (minified IIFE) and prints size
yarn dev          # tsup --watch
yarn test         # node:test (tsx --test)
yarn type-check   # tsc --noEmit
yarn demo         # http://localhost:8080 — ?key=pk_...&endpoint=http://localhost:4000/ingest
```

See [`CLAUDE.md`](./CLAUDE.md) for detailed architecture notes.
