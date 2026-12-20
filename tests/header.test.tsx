import assert from "node:assert/strict";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { Header } from "../components/header";
import { authClient } from "../lib/auth-client";

test("renders the appropriate account controls for each session state", () => {
  const session = authClient.$store.atoms.session as unknown as {
    init: { data: unknown; error: unknown; isPending: boolean };
  };
  const original = session.init;

  try {
    for (const state of ["pending", "error", "anonymous", "signed-in"] as const) {
      session.init = {
        ...original,
        data: state === "signed-in" ? { user: { name: "Mario" } } : null,
        error: state === "error" ? { status: 500 } : null,
        isPending: state === "pending",
      };
      const html = renderToStaticMarkup(
        <AppRouterContext.Provider value={{} as never}>
          <Header />
        </AppRouterContext.Provider>,
      );
      const links = html.match(/href="\/accedi"[^>]*>Accedi<\/a>/g) ?? [];
      assert.equal(links.length, state === "error" || state === "anonymous" ? 2 : 0);
      assert.equal((html.match(/Impossibile verificare la sessione/g) ?? []).length, state === "error" ? 2 : 0);
      assert.equal((html.match(/href="\/preferiti"/g) ?? []).length, state === "signed-in" ? 2 : 0);
      if (state === "pending") assert.match(html, /Caricamento account/);
      if (state === "signed-in") {
        assert.match(html, /Ciao, Mario/);
        assert.match(html, />Esci<\/button>/);
      }
    }
  } finally {
    session.init = original;
  }
});
