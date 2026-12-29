import assert from "node:assert/strict";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import Home from "../app/page";
import { FiltersForm } from "../components/filters-form";

test("the home page redirects to auctions", () => {
  assert.throws(Home, (error: unknown) =>
    typeof error === "object" && error !== null && "digest" in error &&
    error.digest === "NEXT_REDIRECT;replace;/aste;307;",
  );
});

test("listing filters submit and reset on the listings page", () => {
  const html = renderToStaticMarkup(<FiltersForm filters={{ city: "Roma" }} />);
  assert.match(html, /<form action="\/annunci" method="get"/);
  assert.match(html, /name="city"[^>]*value="Roma"/);
  assert.match(html, /href="\/annunci"[^>]*>Reset<\/a>/);
});
