import assert from "node:assert/strict";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { FavoriteButton } from "../components/favorite-button";

test("offers sign-in to visitors instead of a favorite action", () => {
  const html = renderToStaticMarkup(<FavoriteButton listingId={1} signedIn={false} isFavorite={false} />);
  assert.match(html, /href="\/accedi"/);
  assert.doesNotMatch(html, /<form/);
});

test("renders the appropriate action for a saved or unsaved listing", () => {
  for (const isFavorite of [false, true]) {
    const html = renderToStaticMarkup(<FavoriteButton listingId={42} signedIn isFavorite={isFavorite} />);
    assert.match(html, /name="listingId" value="42"/);
    assert.match(html, new RegExp(`name="operation" value="${isFavorite ? "remove" : "add"}"`));
    assert.match(html, isFavorite ? /Rimuovi dai preferiti/ : /Aggiungi ai preferiti/);
  }
});
