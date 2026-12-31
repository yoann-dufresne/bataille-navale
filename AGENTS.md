# Projet bataille-navale

Jeu de bataille navale à deux joueurs dans le navigateur, en pair à pair avec WebRTC, sur une page statique.

Les regles communes a tous les projets sont dans `/etc/agents/REGLES.md` ; chaque agent
les lit deja. Ce fichier ne contient que ce qui est propre a ce projet.

## Organisation

- Code : `index.html`, `style.css`, `js/` (modules ES, sans compilation), `vendor/` (PeerJS, ne pas modifier).
  Voir le tableau du `README.md`.
- Donnees : aucune.
- Tests : `tests/lancer.sh` (Docker, Internet). Regles seules :
  `docker run --rm -v "$PWD":/jeu:ro -w /jeu node:24-alpine sh -c 'node --test tests/*.test.mjs'`.
  `CAPTURES=/un/dossier tests/lancer.sh` garde des copies d'ecran.

## Regles propres a ce projet

- La page est publiee telle quelle par GitHub Pages depuis `main` : liens relatifs seulement.
- Aucun serveur a nous et aucun secret : tout ce qui est dans le depot est public.
- La politique de securite de `index.html` (CSP) interdit les scripts et styles en ligne : la garder.
- Les deux joueurs s'echangent leur etat complet, pas des evenements (`js/partie.js`) : garder ce principe,
  c'est lui qui rattrape les messages perdus.
