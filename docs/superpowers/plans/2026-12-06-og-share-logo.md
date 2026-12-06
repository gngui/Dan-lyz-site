# Plan: OG share logo

1. Générer `images/og-share.jpg` (1200×630) depuis la photo logo.
2. Étendre `rewriteHtml` pour `content="images/…"`.
3. Étendre `HEAD_LINE` pour meta `twitter:*`.
4. Ajouter meta OG/Twitter dans `index.html` + fallback sitewide dans `theme.liquid` (build).
5. Tests build-theme + build + theme push.
