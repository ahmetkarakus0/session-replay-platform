# packages/sdk

Browser SDK. Used via `<script src=".../sdk.js" data-key="pk_xxx">`. Build: tsup, single minified IIFE file.

## Responsibilities
- DOM snapshot/mutation, click, scroll, input recording via rrweb
- Capture `onerror`, `unhandledrejection`, `console.error/warn`
- Batch + flush (interval, `visibilitychange`, `sendBeacon`)
- Global API: `ErrorReplay.identify(userId)`, `ErrorReplay.captureException(err)`

## Conventions
_(To be filled as development progresses)_

## Decisions / Pitfalls
_(To be filled as development progresses)_
