export interface SdkConfig {
  publicKey: string;
  endpoint: string;
}

const SCRIPT_SELECTOR = 'script[data-key]';

/**
 * Resolve SDK config from the loading `<script data-key="..." data-endpoint="...">`.
 * Endpoint defaults to `{scriptOrigin}/ingest` when `data-endpoint` is omitted.
 */
export function readConfig(
  script: HTMLScriptElement | null = resolveScript(),
): SdkConfig | null {
  if (!script) return null;

  const publicKey = script.getAttribute("data-key")?.trim() ?? "";
  if (!publicKey) return null;

  const explicit = script.getAttribute("data-endpoint")?.trim();
  let endpoint: string;
  if (explicit) {
    endpoint = explicit;
  } else {
    try {
      endpoint = new URL(script.src).origin + "/ingest";
    } catch {
      return null;
    }
  }

  return { publicKey, endpoint };
}

export function resolveScript(): HTMLScriptElement | null {
  if (typeof document === "undefined") return null;

  const current = document.currentScript;
  if (current instanceof HTMLScriptElement && current.hasAttribute("data-key")) {
    return current;
  }

  const found = document.querySelector(SCRIPT_SELECTOR);
  return found instanceof HTMLScriptElement ? found : null;
}
