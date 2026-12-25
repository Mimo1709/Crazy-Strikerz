# Crazy Strikerz : guide du jeu

Crazy Strikerz est un jeu de foot arcade en 3D, low-poly et goofy, jouable dans le navigateur. Les matchs sont courts,
en 1v1, 2v2 ou 3v3, contre des bots, entre amis ou en ligne.

## Sommaire

1. [Lancer le jeu](#1-lancer-le-jeu)
2. [Le lobby](#2-le-lobby)
3. [Les modes](#3-les-modes)
4. [Déroulé d'un match](#4-déroulé-dun-match)
5. [Commandes](#5-commandes)
6. [Techniques de jeu](#6-techniques-de-jeu)
7. [Les ultis](#7-les-ultis)
8. [Le clash](#8-le-clash)
9. [Les bots](#9-les-bots)
10. [Compte et progression](#10-compte-et-progression)
11. [Jouer à plusieurs](#11-jouer-à-plusieurs)
12. [Réglages](#12-réglages)
13. [Problèmes fréquents](#13-problèmes-fréquents)

## 1. Lancer le jeu

**En ligne :** ouvrir https://epistrikers.onrender.com. Si personne n'a joué depuis 15 minutes, le serveur met
environ 30 secondes à se réveiller.

**Application Windows ou Mac :** l'installer, puis la lancer (le système peut
afficher un avertissement au premier lancement, car l'application n'est pas signée).

**Sur son PC, depuis le code :** il faut [Node.js](https://nodejs.org) 22.12 ou plus récent. À la racine du projet :

```bash
npm ci
npm run lan
```

Puis ouvrir http://localhost:2567. `Ctrl + C` dans le terminal arrête le jeu.

Pour développer, `npm run dev` lance seulement l'affichage, sur http://localhost:5173, sans serveur de jeu. Cela
suffit pour jouer contre des bots.

## 2. Le lobby

C'est l'écran d'accueil :

| Élément | Rôle |
|---|---|
| Personnage au centre, deux places autour | Le joueur et son groupe (3 au maximum) |
| **+ Inviter** | Faire venir un ami dans son groupe |
| **Amis** et compte, en haut | Liste d'amis, profil et niveau |
| Mode, en bas à droite | Choisir à quoi jouer |
| **JOUER** | Lancer le mode choisi |
| Roue dentée | Profil, Ultis, Tutoriel, Commandes et Réglages |

Le **tutoriel**, proposé au premier lancement, compte 9 étapes : regarder, se déplacer, sprinter, sauter, passe,
tir, tête, tacle et ulti.

## 3. Les modes

| Mode | Joueurs par équipe | Terrain | Ultis |
|---|---|---|---|
| 1v1 | 1 | 50 × 32 m | Non |
| 2v2 | 2 | 62 × 40 m | Oui |
| 3v3 | 3 | 74 × 48 m | Oui |

Il n'y a pas de gardien : les cages sont réduites (7 m de large, 2,4 m de haut) et gardent la même taille partout.

- **Matchmaking :** trouver des adversaires en 1v1, 2v2 ou 3v3.
- **Contre des bots :** s'entraîner, seul ou en groupe.
- **Partie privée :** jouer dans un salon avec un code.
- **Tutoriel :** apprendre les bases.

## 4. Déroulé d'un match

1. En 2v2 et 3v3, chacun choisit son ulti au **vestiaire** (touches `1` à `4`, puis `Entrée`).
2. Un compte à rebours de 3 secondes précède chaque coup d'envoi.
3. Après un but, 3 secondes de célébration, puis les joueurs se replacent.
4. Le chrono ne tourne que lorsque le ballon est en jeu.
5. À la fin, l'équipe qui a le plus de buts gagne. Une égalité reste un match nul.

Durées proposées : 1, 3 ou 5 minutes (3 par défaut).

## 5. Commandes

| Action | Clavier et souris | Manette (noms Xbox) |
|---|---|---|
| Se déplacer | `Z Q S D` (`W A S D` en QWERTY) ou flèches | Stick gauche |
| Regarder et viser | Souris | Stick droit |
| Sprinter | `Maj` | LT |
| Sauter | `Espace` | A |
| Frapper (maintenir pour charger) | Clic gauche | RT |
| Tacler | Clic droit ou `E` | B |
| Ulti | `F` | Y |
| Messages rapides | `1` à `4` | Croix |
| Écrire dans le chat | `T` | – |
| Pause | `Échap` | Start |

Les actions se changent dans **Commandes**. La pause et les messages rapides gardent leurs touches.

## 6. Techniques de jeu

- **Passe et tir :** le ballon part là où on regarde. Un clic court fait une passe, un clic long un tir puissant (la
  puissance est au maximum après 1 seconde). Viser vers le haut donne un lob. Des points montrent la trajectoire.
- **Tête :** sauter en maintenant le bouton de frappe, près du ballon. Elle part là où on regarde.
- **Tacle :** la glissade fait tomber l'adversaire touché pendant 1,5 seconde. Il n'y a pas de faute, mais il faut
  attendre 1,2 seconde entre deux tacles.
- **Sprint :** il vide l'endurance en un peu moins de 3 secondes. Une fois épuisé, il faut remonter à 30 % pour
  sprinter de nouveau.

## 7. Les ultis

Les ultis existent en 2v2 et en 3v3.

| Ulti | Type | Effet | Contre |
|---|---|---|---|
| 🔥 **Frappe de feu** | Offensive | À 3 m du ballon ou moins, un tir de feu vers la cage renverse les adversaires sur son passage. Sûr devant le but, de plus en plus risqué de loin. | Clash |
| ⚡ **Dribble éclair** | Offensive | À 3 m du ballon ou moins, 3 zigzags, puis arrivée 20 m plus loin, ballon au pied. Impossible à tacler, et la foudre renverse les adversaires proches des virages. | L'attendre à l'arrivée, ou clash |
| 🧱 **Mur** | Défensive | Un mur de 8 m pendant 4 s, qui renvoie le ballon plus fort qu'il n'arrive. | Le contourner : il bloque aussi les coéquipiers |
| ❄️ **Gel** | Défensive | Un blizzard de 4 s ralentit de 60 % tous les autres joueurs, coéquipiers compris. | Temporiser et protéger le ballon |

### Remplir la jauge

La jauge ne se remplit jamais avec le temps, seulement par les actions. Elle est pleine à 100.

| Action | 2v2 | 3v3 |
|---|---|---|
| Tir cadré | +25 | +18,75 |
| Tacle réussi | +22 | +16,5 |
| Passe réussie | +18 | +13,5 |
| Interception | +15 | +11,25 |

### Déclencher son ulti

Jauge pleine, appuyer sur `F` (ou Y). L'ulti est **annoncée pendant 0,5 seconde** de jeu, au ralenti pour tout le
monde. Se faire tacler pendant l'annonce l'annule, et la moitié de la jauge est rendue.

## 8. Le clash

Le clash permet de contrer une ulti **offensive**. Pour le déclencher, il faut être un adversaire à 2 m ou moins du
lanceur, avoir sa propre ulti prête et appuyer sur `F` pendant l'annonce.

1. Le jeu se fige et les autres joueurs sont repoussés.
2. Les deux joueurs tapent les **5 mêmes lettres**, chacune affichée 1,5 seconde au plus. À la manette, le bouton à
   presser (A, B, X ou Y) est indiqué sous la lettre.
3. Celui qui fait **le moins d'erreurs** gagne. À égalité, le plus rapide l'emporte.
4. Le perdant tombe pendant 3 secondes et perd son ulti. Si l'attaquant gagne, son ulti continue.

## 9. Les bots

| | Facile | Normal | Difficile |
|---|---|---|---|
| Temps entre deux décisions | 0,6 s | 0,3 s | 0,25 s |
| Vitesse | 65 % | 85 % | 100 % |
| Sprint | Non | Oui | Oui |
| Passes (2v2 et 3v3) | Non | Oui | Oui |
| Têtes | Non | Oui | Oui |
| Pressing sur tout le terrain | Non | Non | Oui |

## 10. Compte et progression

Sans compte, on joue en invité. Un compte demande un pseudo de 3 à 16 caractères (lettres, chiffres, `-`, `_`, `.`,
sans espace) et un mot de passe d'au moins 6 caractères.

| XP d'un match | Gain |
|---|---|
| Match terminé | 40 |
| Victoire | +60 |
| Match nul | +25 |
| Par but marqué (5 comptés au maximum) | +10 |

Contre des bots, le total est multiplié par 0,3 (Facile), 0,5 (Normal) ou 0,7 (Difficile). Passer au niveau 2
demande 100 XP, puis chaque niveau en demande 50 de plus que le précédent.

| Rang | À partir du niveau |
|---|---|
| 🥚 Débutant | 1 |
| 👟 Amateur | 5 |
| ⚽ Semi-pro | 10 |
| 🏅 Pro | 20 |
| ⭐ Star | 35 |
| 👑 Légende | 50 |

## 11. Jouer à plusieurs

- **Amis :** les demandes se font avec l'ID du joueur, 6 caractères comme `#K7Q2PX`. 100 amis au maximum.
- **Groupe :** jusqu'à 3 joueurs. Les invités cliquent sur **PRÊT**, puis le chef sur **JOUER**. Le mode choisi doit
  pouvoir accueillir tout le groupe dans une équipe.
- **Partie privée :** Équipe 1, Équipe 2 (3 joueurs chacune) et Spectateurs (5 au maximum). L'hôte choisit la durée,
  les couleurs et les bots, puis lance le match.
- **Même wifi :** sur le PC hôte, `npm run lan` affiche l'adresse à envoyer aux amis.
- **Chat :** quatre messages rapides (« Passe ! », « Bien joué ! », « Je défends ! », « Oups… ») ou un texte de
  80 caractères au maximum.
- **Déconnexion :** en partie privée, un bot remplace le joueur, qui a 60 secondes pour revenir avec **Reprendre la
  partie**.

## 12. Réglages

Volume des effets et de la foule, volume de la musique, sensibilité de la souris, graphismes (Basse, Moyenne, Haute),
tremblements de l'écran, flashs lumineux réduits et plein écran. Les changements sont enregistrés tout de suite.

## 13. Problèmes fréquents

| Problème | Solution |
|---|---|
| La page en ligne met du temps à s'ouvrir | Attendre environ 30 secondes : le serveur se réveille |
| `npm` introuvable | Installer Node.js 22.12 ou plus récent, puis rouvrir le terminal |
| Le compte local disparaît à l'arrêt | Définir `DATABASE_URL` dans un fichier `.env` (modèle : [.env.example](../.env.example)) |
| Le multijoueur ne marche pas avec `npm run dev` | Utiliser `npm run lan`, qui lance aussi le serveur |
| Les amis du même wifi ne se connectent pas | Vérifier le pare-feu. Sous WSL, lancer plutôt le jeu depuis Windows |
| Le jeu rame | Baisser les graphismes dans les réglages |

---

Voir aussi le [README](../README.fr.md) et l'[architecture](ARCHITECTURE.md).
