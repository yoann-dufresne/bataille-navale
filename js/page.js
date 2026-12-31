// L'interface : ecrans, grilles, et branchement de la partie sur la liaison.

import { NAVIRES, TAILLE, cases, flotteAleatoire, flotteComplete, navire, navireEn, nomCase, peutPlacer } from './regles.js';
import {
  auTourDe, autre, creerPartie, declarerPret, demanderRevanche, enBataille, etatPublic, gagnant, recevoir, tirer,
} from './partie.js';
import { ouvrirLiaison } from './liaison.js';

const CLE = 'bataille-navale'; // sessionStorage : survit au rechargement, propre a l'onglet
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // sans les signes qui se confondent
const LONGUEUR_CODE = 6;

const $ = (id) => document.getElementById(id);

let session = null; // { role, code, jeton, invite, dejaRelie, partie }
let liaison = null;
let relie = false;
let probleme = null;
let arret = null; // 'complet' ou 'hote-parti' : la partie ne peut plus continuer
let avis = ''; // message ponctuel
let choisi = NAVIRES[0].id; // navire en cours de placement
let horizontal = true;
let survol = null;

// ---------- Session ----------

function hasard(n) {
  return [...crypto.getRandomValues(new Uint32Array(n))];
}

const nouveauCode = () => hasard(LONGUEUR_CODE).map((v) => ALPHABET[v % ALPHABET.length]).join('');
const nouveauJeton = () => hasard(4).map((v) => v.toString(36)).join('');

// Accepte un code seul ou un lien d'invitation entier.
function lireCode(texte) {
  const brut = texte.trim().split('#partie=').pop().toUpperCase().replace(/[\s-]/g, '');
  const valide = brut.length === LONGUEUR_CODE && [...brut].every((c) => ALPHABET.includes(c));
  return valide ? brut : null;
}

function sauver() {
  if (session) sessionStorage.setItem(CLE, JSON.stringify(session));
}

function sauvegarde() {
  try {
    return JSON.parse(sessionStorage.getItem(CLE));
  } catch {
    return null;
  }
}

function demarrer(nouvelle) {
  session = nouvelle;
  relie = false;
  probleme = null;
  arret = null;
  avis = '';
  sauver();
  history.replaceState(null, '', `#partie=${session.code}`);
  liaison = ouvrirLiaison({
    role: session.role,
    code: session.code,
    jeton: session.jeton,
    invite: session.invite,
    options: window.BATAILLE_CONFIG?.peer, // pour les essais
    surRelie({ invite, nouveau }) {
      relie = true;
      avis = '';
      // Un autre joueur prend la place en cours de partie : on repart de zero.
      if (nouveau && session.partie.journal.length) {
        session.partie = creerPartie('h', session.code, session.partie.manche + 1);
        avis = 'Un nouvel adversaire a rejoint : nouvelle partie.';
      }
      session.invite = invite;
      session.dejaRelie = true;
      envoyerEtat();
      actualiser();
    },
    surPerdu() {
      relie = false;
      actualiser();
    },
    surMessage(message) {
      if (message.type === 'etat') {
        const manche = session.partie.manche;
        if (recevoir(session.partie, message)) envoyerEtat();
        if (session.partie.manche !== manche) avis = '';
      } else if (message.type === 'complet') {
        arreter('complet');
      } else if (message.type === 'quitter') {
        adversaireParti();
      }
      actualiser();
    },
    surProbleme(p) {
      probleme = p;
      actualiser();
    },
  });
  actualiser();
}

function envoyerEtat() {
  sauver();
  liaison?.envoyer(etatPublic(session.partie));
}

function adversaireParti() {
  if (session.role === 'g') {
    arreter('hote-parti');
    return;
  }
  relie = false;
  liaison.oublierInvite();
  session.invite = null;
  session.dejaRelie = false;
  session.partie = creerPartie('h', session.code, session.partie.manche + 1);
  avis = 'Votre adversaire a quitté la partie. Le même lien permet d\'en inviter un autre.';
}

function arreter(raison) {
  arret = raison;
  relie = false;
  liaison.fermer();
  sessionStorage.removeItem(CLE);
}

function quitter() {
  liaison?.fermer({ type: 'quitter' });
  liaison = null;
  session = null;
  sessionStorage.removeItem(CLE);
  history.replaceState(null, '', location.pathname);
  actualiser();
}

// ---------- Grilles ----------

function creerGrille(element, surClic) {
  const boutons = [];
  element.append(document.createElement('span'));
  for (let x = 0; x < TAILLE; x += 1) element.append(entete(nomCase(x, 0)[0]));
  for (let y = 0; y < TAILLE; y += 1) {
    element.append(entete(String(y + 1)));
    boutons.push([]);
    for (let x = 0; x < TAILLE; x += 1) {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.case = nomCase(x, y);
      b.addEventListener('click', () => surClic(x, y));
      boutons[y].push(b);
      element.append(b);
    }
  }
  return boutons;
}

function entete(texte) {
  const e = document.createElement('span');
  e.textContent = texte;
  e.setAttribute('aria-hidden', 'true');
  return e;
}

const DESCRIPTIONS = {
  navire: 'navire', eau: 'à l\'eau', touche: 'touché', coule: 'coulé', attente: 'tir en cours', revele: 'navire non trouvé',
};

function peindre(boutons, etats, actif) {
  for (let y = 0; y < TAILLE; y += 1) {
    for (let x = 0; x < TAILLE; x += 1) {
      const etat = etats.get(`${x},${y}`) ?? '';
      const b = boutons[y][x];
      b.className = etat;
      b.disabled = !actif(x, y, etat);
      const description = DESCRIPTIONS[etat.split(' ')[0]];
      b.setAttribute('aria-label', description ? `${nomCase(x, y)}, ${description}` : nomCase(x, y));
    }
  }
}

function marquerTirs(etats, tirs) {
  for (const t of tirs) etats.set(`${t.x},${t.y}`, t.res === 'eau' ? 'eau' : 'touche');
  for (const t of tirs.filter((u) => u.res === 'coule')) {
    for (const [x, y] of t.cases) etats.set(`${x},${y}`, 'coule');
  }
}

function etatsDeMaGrille() {
  const { partie } = session;
  const etats = new Map();
  for (const [id, position] of Object.entries(partie.flotte)) {
    for (const [x, y] of cases(id, position)) etats.set(`${x},${y}`, 'navire');
  }
  marquerTirs(etats, partie.journal.filter((t) => t.de !== partie.role));
  if (!partie.pret && survol && !partie.flotte[choisi] && choisi && !navireEn(partie.flotte, ...survol)) {
    const position = ajuster(choisi, ...survol);
    const bon = peutPlacer(partie.flotte, choisi, position);
    for (const [x, y] of cases(choisi, position)) {
      etats.set(`${x},${y}`, `${etats.get(`${x},${y}`) ?? ''} ${bon ? 'apercu' : 'impossible'}`.trim());
    }
  }
  return etats;
}

function etatsAdverses() {
  const { partie } = session;
  const etats = new Map();
  if (partie.flotteAdverse) {
    for (const [id, position] of Object.entries(partie.flotteAdverse)) {
      for (const [x, y] of cases(id, position)) etats.set(`${x},${y}`, 'revele');
    }
  }
  marquerTirs(etats, partie.journal.filter((t) => t.de === partie.role));
  if (partie.enAttente) etats.set(`${partie.enAttente.x},${partie.enAttente.y}`, 'attente');
  return etats;
}

// ---------- Placement ----------

// Ramene le navire dans la grille quand on vise trop pres du bord.
function ajuster(id, x, y) {
  const max = TAILLE - navire(id).taille;
  return { x: horizontal ? Math.min(x, max) : x, y: horizontal ? y : Math.min(y, max), horizontal };
}

const prochainLibre = () => NAVIRES.find((n) => !session.partie.flotte[n.id])?.id ?? null;

function cliquerMaGrille(x, y) {
  const { partie } = session;
  if (partie.pret) return;
  const occupant = navireEn(partie.flotte, x, y);
  avis = '';
  if (occupant) { // reprendre un navire deja pose
    horizontal = partie.flotte[occupant].horizontal;
    delete partie.flotte[occupant];
    choisi = occupant;
  } else if (choisi && !partie.flotte[choisi]) {
    const position = ajuster(choisi, x, y);
    if (peutPlacer(partie.flotte, choisi, position)) {
      partie.flotte[choisi] = position;
      choisi = prochainLibre();
    } else {
      avis = 'Pas assez de place ici.';
    }
  }
  sauver();
  actualiser();
}

function tourner() {
  horizontal = !horizontal;
  actualiser();
}

// ---------- Tirs ----------

function cliquerAdversaire(x, y) {
  if (!relie || !tirer(session.partie, x, y)) return;
  avis = '';
  envoyerEtat();
  actualiser();
}

// ---------- Affichage ----------

function messagePrincipal() {
  const { partie, role, dejaRelie } = session;
  if (arret === 'complet') return 'Cette partie a déjà deux joueurs.';
  if (arret === 'hote-parti') return 'Votre adversaire a quitté la partie.';
  if (probleme === 'incompatible') return 'Ce navigateur ne permet pas la liaison WebRTC.';
  if (!relie) {
    if (probleme === 'courtier') return 'Service de mise en relation injoignable, nouvel essai...';
    if (probleme === 'occupe') return 'Ce code est encore occupé (partie ouverte dans un autre onglet ?), nouvel essai...';
    if (probleme === 'bloque') {
      return 'La liaison directe n\'aboutit pas, nouvel essai... Certains réseaux (entreprise, université, mobile) la bloquent : essayez-en un autre.';
    }
    if (dejaRelie) {
      return role === 'h'
        ? 'Adversaire déconnecté. La partie est gardée, on attend son retour.'
        : 'Adversaire déconnecté. La partie est gardée, reconnexion en cours...';
    }
    if (role === 'h') return 'En attente d\'un adversaire : envoyez-lui le lien ci-dessous.';
    return probleme === 'introuvable'
      ? 'Partie introuvable : vérifiez le code, et que votre adversaire a toujours la page ouverte. Nouvel essai...'
      : 'Connexion à la partie...';
  }
  const vainqueur = gagnant(partie);
  if (vainqueur) {
    const texte = vainqueur === role ? 'Victoire ! Toute la flotte adverse est coulée.' : 'Défaite : votre flotte est coulée.';
    if (partie.revanche) return `${texte} En attente de l'adversaire pour la revanche.`;
    return partie.adversaireRevanche ? `${texte} Votre adversaire propose une revanche.` : texte;
  }
  if (!partie.pret) {
    return partie.adversairePret ? 'Votre adversaire est prêt. Placez vos navires.' : 'Placez vos navires.';
  }
  if (!partie.adversairePret) return 'Vous êtes prêt. Votre adversaire place ses navires...';
  return auTourDe(partie) === role ? 'À vous de tirer !' : 'Au tour de l\'adversaire...';
}

function dernierTir() {
  const { partie, role } = session;
  const t = partie.journal.at(-1);
  if (!t) return '';
  const moi = t.de === role;
  const debut = `${moi ? 'Vous tirez' : 'L\'adversaire tire'} en ${nomCase(t.x, t.y)} : `;
  if (t.res === 'eau') return `${debut}à l'eau.`;
  if (t.res === 'touche') return `${debut}touché !`;
  return `${debut}coulé ! (${navire(t.navire).nom.toLowerCase()} ${moi ? 'adverse' : 'à vous'})`;
}

function listeNavires(element, coules) {
  element.replaceChildren(...NAVIRES.map((n) => {
    const li = document.createElement('li');
    li.textContent = `${n.nom} (${n.taille})`;
    li.className = coules.has(n.id) ? 'perdu' : '';
    return li;
  }));
}

function boutonsDeFlotte(partie) {
  $('navires').replaceChildren(...NAVIRES.map((n) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = `${n.nom} (${n.taille})`;
    b.className = `${n.id === choisi ? 'choisi' : ''} ${partie.flotte[n.id] ? 'pose' : ''}`.trim();
    b.setAttribute('aria-pressed', String(n.id === choisi));
    b.addEventListener('click', () => {
      delete partie.flotte[n.id];
      choisi = n.id;
      sauver();
      actualiser();
    });
    return b;
  }));
}

function actualiser() {
  $('accueil').hidden = session !== null;
  $('partie').hidden = session === null;
  if (!session) return;
  const { partie, role, code } = session;
  const vainqueur = gagnant(partie);
  const placement = !partie.pret;

  $('message').textContent = messagePrincipal();
  $('message').className = !relie ? 'alerte' : (enBataille(partie) && auTourDe(partie) === role ? 'a-moi' : '');
  $('liaison').textContent = relie ? 'Relié à l\'adversaire' : 'Non relié';
  $('liaison').className = relie ? 'ok' : 'ko';
  $('avis').textContent = avis || dernierTir();

  $('invitation').hidden = !(role === 'h' && !relie && !arret);
  $('lien').value = `${location.origin}${location.pathname}#partie=${code}`;
  $('code').textContent = code;

  $('placement').hidden = !placement || Boolean(arret);
  if (placement) {
    if (choisi && partie.flotte[choisi]) choisi = prochainLibre();
    else choisi ??= prochainLibre();
    boutonsDeFlotte(partie);
    $('tourner').textContent = `Sens : ${horizontal ? 'horizontal' : 'vertical'}`;
    $('pret').disabled = !flotteComplete(partie.flotte);
  }

  peindre(maGrille, etatsDeMaGrille(), () => placement && !arret);
  peindre(grilleAdverse, etatsAdverses(), (x, y, etat) =>
    relie && enBataille(partie) && auTourDe(partie) === role && !partie.enAttente && (etat === ''));
  $('zone-adverse').hidden = placement;

  const coulesPar = (de) => new Set(partie.journal.filter((t) => t.de === de && t.res === 'coule').map((t) => t.navire));
  $('mes-navires').hidden = placement;
  listeNavires($('mes-navires'), coulesPar(autre(role)));
  listeNavires($('navires-adverses'), coulesPar(role));

  $('revanche').hidden = !vainqueur || Boolean(arret);
  $('revanche').disabled = !relie || partie.revanche;
  $('quitter').textContent = arret ? 'Retour à l\'accueil' : 'Quitter la partie';
}

// ---------- Branchements ----------

const maGrille = creerGrille($('ma-grille'), cliquerMaGrille);
const grilleAdverse = creerGrille($('grille-adverse'), cliquerAdversaire);

maGrille.forEach((ligne, y) => ligne.forEach((b, x) => {
  b.addEventListener('pointerenter', (e) => {
    if (e.pointerType !== 'mouse' || !session || session.partie.pret) return;
    survol = [x, y];
    peindre(maGrille, etatsDeMaGrille(), () => true);
  });
}));
$('ma-grille').addEventListener('pointerleave', () => {
  if (!survol) return;
  survol = null;
  actualiser();
});

$('creer').addEventListener('click', () => {
  const code = nouveauCode();
  demarrer({ role: 'h', code, jeton: nouveauJeton(), invite: null, dejaRelie: false, partie: creerPartie('h', code) });
});

function rejoindre(code) {
  demarrer({ role: 'g', code, jeton: nouveauJeton(), invite: null, dejaRelie: false, partie: creerPartie('g', code) });
}

$('rejoindre').addEventListener('submit', (e) => {
  e.preventDefault();
  const code = lireCode($('saisie').value);
  $('erreur-code').textContent = code ? '' : 'Code invalide : 6 lettres ou chiffres.';
  if (code) rejoindre(code);
});

$('copier').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText($('lien').value);
    $('copier').textContent = 'Copié';
  } catch {
    $('lien').select();
    $('copier').textContent = 'Copiez le lien';
  }
  setTimeout(() => { $('copier').textContent = 'Copier'; }, 2000);
});

$('partager').hidden = !navigator.share;
$('partager').addEventListener('click', () => {
  navigator.share({ title: 'Bataille navale', url: $('lien').value }).catch(() => {});
});

$('tourner').addEventListener('click', tourner);
document.addEventListener('keydown', (e) => {
  if (e.key.toLowerCase() === 'r' && !e.ctrlKey && !e.metaKey && session && !session.partie.pret) tourner();
});
$('aleatoire').addEventListener('click', () => {
  session.partie.flotte = flotteAleatoire();
  choisi = null;
  avis = '';
  sauver();
  actualiser();
});
$('effacer').addEventListener('click', () => {
  session.partie.flotte = {};
  choisi = NAVIRES[0].id;
  sauver();
  actualiser();
});
$('pret').addEventListener('click', () => {
  if (!declarerPret(session.partie)) return;
  avis = '';
  survol = null;
  envoyerEtat();
  actualiser();
});
$('revanche').addEventListener('click', () => {
  demanderRevanche(session.partie);
  choisi = NAVIRES[0].id;
  envoyerEtat();
  actualiser();
});
$('quitter').addEventListener('click', () => {
  const enCours = !arret && relie && !gagnant(session.partie) && session.partie.journal.length;
  if (!enCours || window.confirm('Abandonner la partie en cours ?')) quitter();
});

// Un autre lien d'invitation ouvert dans ce meme onglet.
window.addEventListener('hashchange', () => location.reload());

const demande = location.hash.startsWith('#partie=') ? lireCode(location.hash.slice('#partie='.length)) : null;
const gardee = sauvegarde();
if (gardee && (!demande || gardee.code === demande)) demarrer(gardee);
else if (demande) rejoindre(demande);
else actualiser();
