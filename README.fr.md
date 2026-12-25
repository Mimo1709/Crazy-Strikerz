# ⚽ Crazy Strikerz

[🇬🇧 English version](README.md) · 🇫🇷 Français

**Un jeu de foot 3D complètement barré, avec des tirs en feu, des murs de briques et zéro arbitre.**

[![Voir le trailer](images/trailer.jpg)](https://mohamed-erraji.github.io/crazy-strikerz-trailer.mp4)

<p align="center"><b><a href="https://mohamed-erraji.github.io/crazy-strikerz-trailer.mp4">▶ Voir le trailer (45 secondes)</a></b></p>

`TypeScript` `Three.js` `Colyseus` `Multijoueur en temps réel` `PostgreSQL` `Electron`

**Sommaire :** [Le jeu](#le-jeu) · [Captures](#captures) · [Les ultis](#les-ultis) · [Le clash](#le-clash) · [Comment ça marche](#comment-ça-marche) · [Technologies](#technologies) · [Le lancer chez soi](#le-lancer-chez-soi) · [Où se trouve quoi](#où-se-trouve-quoi) · [Où ça en est](#où-ça-en-est)

## Le jeu

![Extraits de match : plage, neige, frappe de feu, banane](images/gameplay.gif)

Des matchs courts, du 1v1 au 3v3, contre des bots ou entre amis. Il n'y a pas de gardien et les tacles ne sont jamais sifflés, donc ça part vite dans tous les sens.

- **4 stades** : le parc, la plage, la neige et un toit la nuit
- **4 ultis**, qui se chargent en jouant bien, jamais en attendant
- **Un mode Fiesta**, avec des objets à ramasser sur le terrain, comme la banane ou la foudre
- **En ligne, sur le même wifi, ou tout seul contre des bots**, avec trois niveaux de difficulté
- **Clavier et souris ou manette**, et chaque touche se change
- Dans le **navigateur**, ou en application pour **Windows et Mac**

## Captures

| | |
|---|---|
| ![Frappe de feu sur le toit](images/fire-shot.jpg) | ![Tacle dans la neige](images/tackle.jpg) |
| ![La foudre tombe sur un joueur](images/lightning.jpg) | ![Un mur de briques sur la plage](images/wall.jpg) |
| ![Célébration à trois contre trois](images/three-vs-three.jpg) | ![Le stade sur le toit, la nuit](images/stadiums.jpg) |

## Les ultis

| | Effet | Pour la contrer |
|---|---|---|
| 🔥 **Frappe de feu** | Le ballon part vers la cage et renverse tout le monde sur son passage | Gagner le clash |
| ⚡ **Dribble éclair** | Trois zigzags, et on arrive 20 mètres plus loin avec le ballon | L'attendre à l'arrivée, ou gagner le clash |
| 🧱 **Mur** | Un mur qui renvoie le ballon plus fort qu'il n'arrive | Le contourner : il bloque aussi les coéquipiers |
| ❄️ **Gel** | Un blizzard qui ralentit tous les autres, coéquipiers compris | Protéger le ballon et attendre |

## Le clash

![Le clash : les deux joueurs tapent les mêmes lettres](images/clash.jpg)

Quelqu'un lance une ulti juste à côté de toi, et la tienne est prête ? Tu peux répondre. Le jeu se fige, les deux joueurs tapent les cinq mêmes lettres, et celui qui fait le moins d'erreurs gagne. L'autre tombe.

## Comment ça marche

**Une seule simulation, trois endroits.** Les règles du jeu sont dans un module à part, sans affichage. Le même code tourne dans le navigateur contre les bots, sur un PC pour une partie en local, et sur le serveur pour une partie en ligne.

**C'est le serveur qui décide.** Chaque joueur envoie seulement ses touches et sa souris. Le serveur calcule le match 60 fois par seconde et renvoie le résultat : tout le monde voit la même chose, et c'est plus dur de tricher.

**Ça tient avec une mauvaise connexion.** Le jeu sait simuler du retard et des messages perdus, et des tests automatiques jouent un vrai match en réseau dans ces conditions.

**Tout est fait maison.** La physique du ballon, les sons et les musiques sont faits pour le jeu, sans aucun fichier extérieur.

## Technologies

| Outil | À quoi il sert |
|---|---|
| **TypeScript** | Tout le projet : le jeu, l'affichage et le serveur |
| **Three.js** | La 3D |
| **Colyseus** | Les parties en ligne et le matchmaking |
| **PostgreSQL** | Les comptes, les niveaux et les stats |
| **Electron** | L'application Windows et Mac |
| **Vitest, GitHub Actions** | Des tests automatiques à chaque changement |

## Le lancer chez soi

Il faut [Node.js](https://nodejs.org) 22.12 ou plus récent.

```bash
npm ci
npm run lan
```

Ensuite, ouvre http://localhost:2567. Tes amis sur le même wifi peuvent te rejoindre avec l'adresse affichée dans le terminal. Sans base de données, les comptes sont perdus quand le serveur s'arrête ; pour les garder, copie `.env.example` en `.env` et remplis-le.

| Commande | Ce qu'elle fait |
|---|---|
| `npm run dev` | Le jeu seul, contre des bots, sur http://localhost:5173 |
| `npm test` | Tous les tests automatiques |
| `npm run desktop` | L'application Windows et Mac (faire `npm ci --prefix desktop` avant) |

## Où se trouve quoi

| Dossier | Ce qu'il y a dedans |
|---|---|
| [`shared/`](shared) | Les règles du jeu : ballon, joueurs, tacles, ultis, bots |
| [`client/`](client) | La 3D, les menus, les commandes et le son |
| [`server/`](server) | Les parties en ligne, les comptes et le classement |
| [`desktop/`](desktop) | L'application Windows et Mac |
| [`docs/`](docs) | Le [guide du joueur](docs/USAGE.md) et l'[architecture](docs/ARCHITECTURE.md) |

## Où ça en est

Le jeu est encore en développement, dans le cadre de mes études à EPITECH.

Il est aussi dans mon portfolio : **[mohamed-erraji.github.io](https://mohamed-erraji.github.io/)**
