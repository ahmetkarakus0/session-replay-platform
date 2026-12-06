import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { JSDOM } from "jsdom";
import { RECORD_PRIVACY_OPTIONS } from "./privacy.js";

const CANARY = "CANARY-secret-value-xyz";

/** Install jsdom constructors rrweb-snapshot expects on globalThis. */
function installDomGlobals(win: JSDOM["window"]): () => void {
  const names = [
    "window",
    "document",
    "Node",
    "Element",
    "HTMLElement",
    "HTMLFormElement",
    "HTMLInputElement",
    "HTMLTextAreaElement",
    "HTMLSelectElement",
    "HTMLOptionElement",
    "HTMLAnchorElement",
    "HTMLImageElement",
    "HTMLCanvasElement",
    "SVGElement",
    "Document",
    "Text",
    "Comment",
    "DocumentType",
    "DocumentFragment",
    "ShadowRoot",
    "CSSStyleDeclaration",
  ] as const;

  const g = globalThis as Record<string, unknown>;
  const prev: Record<string, unknown> = {};
  for (const name of names) {
    prev[name] = g[name];
    g[name] = (win as unknown as Record<string, unknown>)[name];
  }
  return () => {
    for (const name of names) {
      if (prev[name] === undefined) delete g[name];
      else g[name] = prev[name];
    }
  };
}

describe("privacy DOM snapshot (jsdom + rrweb-snapshot)", () => {
  it("masks inputs, blocks data-no-record, masks data-mask text", async () => {
    // Note: rrweb does not mask <option> textContent; keep canaries off option labels.
    const dom = new JSDOM(
      `<!DOCTYPE html><html><body>
      <input type="text" id="t" value="${CANARY}" />
      <input type="password" id="p" value="${CANARY}" />
      <input type="email" id="e" value="${CANARY}@example.com" />
      <textarea id="ta">${CANARY}</textarea>
      <select id="s"><option selected value="choice-1">Choice</option></select>
      <div data-no-record>
        <p>Secret block ${CANARY}</p>
      </div>
      <p data-mask>Masked text ${CANARY}</p>
      <p id="plain">visible ok</p>
    </body></html>`,
      { url: "http://localhost/" },
    );

    const restore = installDomGlobals(dom.window);
    try {
      const { snapshot } = await import("rrweb-snapshot");
      const tree = snapshot(dom.window.document, {
        maskAllInputs: RECORD_PRIVACY_OPTIONS.maskAllInputs,
        blockSelector: RECORD_PRIVACY_OPTIONS.blockSelector,
        maskTextSelector: RECORD_PRIVACY_OPTIONS.maskTextSelector,
      });

      assert.ok(tree);
      const serialized = JSON.stringify(tree);
      assert.equal(serialized.includes(CANARY), false);
      assert.match(serialized, /\*+/);
      assert.equal(serialized.includes("Secret block"), false);
      assert.equal(serialized.includes("visible ok"), true);
    } finally {
      restore();
      dom.window.close();
    }
  });
});
