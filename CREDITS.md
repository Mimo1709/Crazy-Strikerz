# Crédits

Tout le son et toutes les images du jeu sont faits par le projet : aucun fichier extérieur, aucune licence à suivre.

- **Effets sonores** (frappes, sifflet, tacles, ultis…) : synthétisés en direct par le jeu (`client/src/audio/sound.ts`).
- **Musiques et foule** (`client/public/audio/`) : composées et générées par `scripts/generate-audio.mjs`.
  Pour les modifier, changer le script puis lancer `node scripts/generate-audio.mjs`.

| Fichier | Rôle |
|---|---|
| `music-menu.wav` | Thème des menus : funky, 124 BPM, mélodie en onde carrée façon console (boucle de 15 s) |
| `music-match.wav` | Groove discret pendant les matchs, 104 BPM, sous la foule (boucle de 18 s) |
| `stadium-crowd.wav` | Brouhaha de stade stylisé, sans voix, avec des vagues d'excitation (boucle de 40 s) |
| `goal-cheer.wav` | But : la foule explose, fanfare de trompette et klaxon de supporter (5 s) |

- **Modèles 3D** (joueurs, ballon, public, décors, objets Fiesta, dans `client/public/models/`) : construits par le code
  avec Blender, dans `scripts/blender/`. Pour les modifier : changer le script, puis `python3 scripts/blender/character.py`
  ou `python3 scripts/blender/props.py` (demande le module Python `bpy`).
- **Sponsors des panneaux** : inventés pour le jeu.
- **Textures des effets spéciaux** (feu, éclairs, glace, symboles des ultis…) : dessinées par le code sur des canvas.
- **Police** : M PLUS Rounded 1c (The Rounded M+ Project Authors, licence SIL Open Font License, texte dans `client/src/ui/fonts/OFL.txt`), livrée avec le jeu.
