# Crazy Strikerz — Architecture du projet

## 1. Principes

1. **La logique de jeu est séparée de l'affichage.** Tout ce qui décide de ce qui se passe (physique, tirs, tacles, buts, ultis, bots…) vit dans `shared/`, sans Three.js ni navigateur. Le client ne fait qu'**afficher** l'état et **envoyer les touches**.
2. **Une seule simulation, trois endroits.** La même fonction `step(état, entrées, dt)` tourne :
   - dans le navigateur en solo (et contre les bots) ;
   - sur le PC hôte en LAN (`npm run lan`) ;
   - sur le serveur en ligne.
   Rien n'est réécrit quand on passe au réseau.
3. **Serveur autoritaire.** En réseau, les clients n'envoient que leurs entrées (touches, visée) ; le serveur calcule et renvoie l'état. Ça limite la triche et garantit le même état pour tous.
4. **Simulation déterministe à pas fixe (60 ticks/s).** Mêmes entrées → même résultat. C'est ce qui rend la logique testable en TDD et les replays possibles.
5. **Une « session » cache la différence solo / réseau.** Le client parle à une interface `Session` : `LocalSession` (simulation dans le navigateur) ou `NetworkSession` (serveur Colyseus). Le reste du client ne sait pas lequel il utilise.
6. **Navigateur d'abord.** Le client reste 100 % web ; l'application .exe n'est qu'un emballage Electron du même build.

```
            ┌──────────── client/ (navigateur) ────────────┐
 clavier ─▶ │ input/ ──▶ Session ──▶ état ──▶ render/ + ui/ │ ─▶ écran
 manette    │              │                                │
            └──────────────┼────────────────────────────────┘
                           │  LocalSession : appelle shared/ directement
                           │  NetworkSession : entrées ▶ serveur, ◀ état
                           ▼
            ┌──────────── server/ (Node + Colyseus) ────────┐
            │ rooms/ ──▶ shared/ step() à 60 ticks/s        │
            │ db/ (PostgreSQL) · services/ (classé, …)       │
            └───────────────────────────────────────────────┘
```

---

## 2. Choix techniques

| Choix | Pourquoi |
|---|---|
| **TypeScript** | Les types sont partagés entre client et serveur (état, messages réseau) : une erreur de protocole se voit à la compilation. Vite et Vitest le gèrent sans configuration. |
| **npm workspaces** (monorepo) | Un seul dépôt, trois paquets (`shared`, `client`, `server`) qui s'importent entre eux ; une seule commande pour tout tester. |
| **Vite** | Serveur de développement instantané et build du client pour le navigateur et Electron. |
| **Three.js** | Rendu 3D low-poly. Utilisé uniquement dans `client/render/`. |
| **Physique maison** | Ballon sphère + joueurs capsules : simple, déterministe, testable, identique côté serveur. |
| **Colyseus** | Salles de jeu, synchronisation d'état, matchmaking. Utilisé uniquement dans `server/` et `client/net/`. |
| **Vitest** | Tests unitaires (TDD sur `shared/`) et tests du serveur avec des clients simulés. |
| **PostgreSQL** | Comptes, amis, statistiques, classement, inventaire, télémétrie. |
| **Interface en HTML/CSS** | Menus et HUD superposés au canvas 3D, en TypeScript simple. |

---

## 3. Règles d'organisation

- **`shared/` n'importe jamais** `client/`, `server/`, Three.js, Colyseus ou le navigateur. Le lint le vérifie.
- **`client/` et `server/` importent `shared/`**, jamais l'un l'autre.
- **Un fichier = une responsabilité** (une ulti, un objet, un écran…). Ajouter une ulti, c'est ajouter un fichier dans `ultis/offensive/` et l'inscrire dans `registry.ts`.
- **Les tests suivent la même arborescence** que `src/` : `shared/src/player/kick.ts` ↔ `shared/tests/player/kick.test.ts`.
- **Noms de fichiers** en `kebab-case`, code et commentaires en anglais.

---

## 4. Scripts npm (à la racine)

| Commande | Effet |
|---|---|
| `npm run dev` | Lance le client en développement (Vite) |
| `npm test` | Lance tous les tests |
| `npm run lint` | Vérifie le style |
| `npm run build` | Construit la version navigateur |
| `npm run lan` | Construit le client, lance le serveur et affiche l'adresse à partager |
| `npm run server` | Lance le serveur seul (développement) |
| `npm run desktop` | Lance l'application Electron |
| `npm run dist` | Construit l'installateur .exe |
