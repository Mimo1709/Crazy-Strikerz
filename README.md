# ⚽ Crazy Strikerz

🇬🇧 English · [🇫🇷 Version française](README.fr.md)

**A goofy 3D football game with fire shots, brick walls and no referee.**

[![Watch the trailer](images/trailer.jpg)](https://mohamed-erraji.github.io/crazy-strikerz-trailer.mp4)

<p align="center"><b><a href="https://mohamed-erraji.github.io/crazy-strikerz-trailer.mp4">▶ Watch the 45-second trailer</a></b></p>

`TypeScript` `Three.js` `Colyseus` `Real-time multiplayer` `PostgreSQL` `Electron`

**Contents:** [The game](#the-game) · [Screenshots](#screenshots) · [Ultimates](#ultimates) · [The clash](#the-clash) · [How it works](#how-it-works) · [Technologies](#technologies) · [Status](#status)

## The game

![Gameplay: beach, snow, fire shot, banana](images/gameplay.gif)

Short matches, from 1v1 to 3v3, against bots or with friends. There is no goalkeeper and tackles are never punished, so things get messy fast.

- **4 stadiums**: the park, the beach, the snow and a rooftop at night
- **4 ultimates** that you charge by playing well, never by waiting
- **Fiesta mode**, with items to pick up on the pitch, like bananas and lightning
- **Online, on the same Wi-Fi, or alone against bots** with three difficulty levels
- **Keyboard and mouse or gamepad**, and every control can be changed
- In the **browser**, or as an app for **Windows and Mac**

## Screenshots

| | |
|---|---|
| ![Fire shot on the rooftop](images/fire-shot.jpg) | ![Tackle in the snow](images/tackle.jpg) |
| ![Lightning strikes a player](images/lightning.jpg) | ![A brick wall on the beach](images/wall.jpg) |
| ![Celebration, three against three](images/three-vs-three.jpg) | ![The rooftop stadium at night](images/stadiums.jpg) |

<sub>The captions in the pictures are in French, like the game.</sub>

## Ultimates

| | What it does | How to stop it |
|---|---|---|
| 🔥 **Fire shot** | The ball flies towards the goal and knocks over everyone in its way | Win the clash |
| ⚡ **Lightning dribble** | Three zigzags, and you land 20 metres further with the ball | Wait at the landing spot, or win the clash |
| 🧱 **Wall** | A wall that sends the ball back harder than it came | Go around it: it blocks teammates too |
| ❄️ **Freeze** | A blizzard that slows down everybody else, teammates included | Protect the ball and wait |

## The clash

![The clash: both players type the same letters](images/clash.jpg)

Someone launches an ultimate right next to you, and yours is ready? You can answer. The game stops, both players type the same five letters, and the one who makes fewer mistakes wins. The other one falls over.

## How it works

**One simulation, three places.** The rules of the game live in their own module, without any display. The same code runs in the browser against bots, on a PC for a local match, and on the server for an online one.

**The server decides.** Each player only sends keys and mouse movements. The server computes the match at 60 steps per second and sends back the result, which keeps everyone in sync and makes cheating harder.

**It holds on a bad connection.** The game can simulate lag and lost messages, and automatic tests play a real network match with both.

**Everything is homemade.** The physics of the ball, the sounds and the music are made for the game, without any outside asset.

## Technologies

| Tool | What it is for |
|---|---|
| **TypeScript** | The whole project: game, display and server |
| **Three.js** | The 3D |
| **Colyseus** | Online rooms and matchmaking |
| **PostgreSQL** | Accounts, levels and stats |
| **Electron** | The Windows and Mac app |
| **Vitest, GitHub Actions** | Automatic tests on every change |

## Status

The game is still in development, as part of my studies at EPITECH. The source code is not here yet: this page shows the project while I finish it.

You can also find it in my portfolio: **[mohamed-erraji.github.io](https://mohamed-erraji.github.io/)**
