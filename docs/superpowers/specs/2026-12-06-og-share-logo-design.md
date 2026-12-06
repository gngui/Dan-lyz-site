# Design: aperçu de lien (Open Graph) — logo réel

## Problème
Quand on partage `danelyz.com` (WhatsApp, etc.), la vignette montre l’ancien logo / un fallback. Pas de `og:image` explicite.

## Solution
- Image partage **1200×630** : fond crème marque + monogramme brodé (photo fournie), slogan discret.
- Meta `og:image`, `og:url`, `twitter:card` / `twitter:image` sur l’accueil (propagées au thème via `build-theme`).
- Fichier : `images/og-share.jpg` (servi en asset thème).

## Hors scope
- Refonte du SVG header (séparé).
- Invalidation forcée du cache WhatsApp (côté apps, délai possible).
