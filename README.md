# Bataille navale

Jeu à deux dans le navigateur, sur une page statique : <https://yoann-dufresne.github.io/bataille-navale/>

## Jouer

1. Ouvrir la page et cliquer sur « Créer une partie ».
2. Envoyer le lien d'invitation (ou le code à 6 caractères) à l'adversaire.
3. Placer ses navires, cliquer sur « Je suis prêt », puis tirer chacun son tour.

Flotte : porte-avions (5 cases), croiseur (4), contre-torpilleur (3), sous-marin (3), torpilleur (2).
Les navires peuvent se toucher. Un tir par tour, même après un « touché ».

## Comment les deux navigateurs se trouvent

Une page statique n'a pas de serveur à elle, or WebRTC a besoin d'un intermédiaire au début pour que
les deux navigateurs échangent leurs coordonnées. Le jeu utilise le courtier public et gratuit de
[PeerJS](https://peerjs.com) : il suffit d'un lien, sans compte. Ensuite, les messages du jeu vont
directement d'un joueur à l'autre.

Ce que cela implique :

- si le courtier de PeerJS est en panne, on ne peut pas créer ni rejoindre de partie ;
- chaque joueur peut connaître l'adresse IP de l'autre ;
- il n'y a pas de serveur relais (TURN) : certains réseaux (entreprise, université, partage de
  connexion mobile) empêchent la liaison directe. La page le signale au bout de quelques secondes.

## Déconnexions

Chaque page garde sa partie tant que l'onglet reste ouvert, rechargement compris. Si un joueur
disparaît, l'autre est prévenu (tout de suite, ou en une dizaine de secondes pour une coupure de
réseau) et la partie reprend à son retour. Si un joueur ferme son onglet, sa partie est perdue ;
quand c'est l'invité, il peut rouvrir le lien pour en commencer une nouvelle.

## Limites connues

Le jeu fait confiance aux deux pages : un joueur qui modifie la sienne peut mentir sur ses résultats.

## Code

| Fichier | Rôle |
| --- | --- |
| `index.html`, `style.css` | la page |
| `js/regles.js` | grille, flotte, tirs |
| `js/partie.js` | état d'une partie et synchronisation entre les deux joueurs |
| `js/liaison.js` | liaison WebRTC, détection des coupures, reconnexion |
| `js/page.js` | interface |
| `vendor/` | PeerJS 1.5.5 copié depuis npm (MIT), avec les licences |

Aucune compilation. Les fichiers sont servis tels quels.

## Essais

`tests/lancer.sh` (Docker) joue les essais des règles puis des parties entre Chromium, Firefox et
WebKit, avec le vrai courtier : il faut Internet.
