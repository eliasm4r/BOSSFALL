<div align="center">

<img src="assets/icon.png" width="140" alt="BOSSFALL icon">

# BOSSFALL

### A boss-rush race across your whole game library

Pick the games you own, draw a run of random bosses, and race your friends to beat them first.<br>
For supported games, **Play** opens the game right in front of the boss, with random gear for that point of the
game, and BOSSFALL sees the win or the death by itself.

[![Latest release](https://img.shields.io/github/v/release/eliasm4r/BOSSFALL?include_prereleases&style=for-the-badge&label=release&color=d0021b)](https://github.com/eliasm4r/BOSSFALL/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/eliasm4r/BOSSFALL/total?style=for-the-badge&color=2e7d32)](https://github.com/eliasm4r/BOSSFALL/releases)
[![Platform](https://img.shields.io/badge/platform-Windows%2010%20%7C%2011-0078d4?style=for-the-badge)](#requirements)
[![License](https://img.shields.io/badge/license-GPL--3.0-6a3d1b?style=for-the-badge)](LICENSE)

**[Download](https://github.com/eliasm4r/BOSSFALL/releases/latest)** ·
**[Install](#install)** ·
**[How a race works](#how-a-race-works)** ·
**[Supported games](#supported-games)** ·
**[FAQ](#faq)** ·
**[Building from source](#building-from-source)**

<br>

<img src="assets/race.png" width="760" alt="A BOSSFALL race: five boss cards drawn from five games">

</div>

> [!NOTE]
> **Early version.** The app speaks English and French (it follows your Windows language, the **FR / EN** button
> switches). Only the games [listed below](#supported-games) are offered for now: each needs its own small mod, so
> new games are added one by one. Once installed, BOSSFALL [updates itself](#faq).

## Highlights

<table>
<tr>
<td width="50%"><b>🎲 Random runs</b><br>1 to 10 bosses drawn from the games you tick, never the same boss twice in a run.</td>
<td width="50%"><b>👥 Play with friends</b><br>Join a room with a code, no account and no server to host. Or play solo.</td>
</tr>
<tr>
<td><b>⚔️ Straight to the boss</b><br>Supported games open in front of the boss, on a separate save: your own saves are never touched.</td>
<td><b>🎒 Random gear</b><br>Weapons, armour, accessories and stats a player would have by then, different every time.</td>
</tr>
<tr>
<td><b>✅ Automatic result</b><br>The win or the death is detected in the game and sent to the race.</td>
<td><b>🔥 Hard and impossible bosses</b><br>Tag bosses by difficulty, race the hard ones only, and enjoy the summon when an impossible one comes up.</td>
</tr>
<tr>
<td><b>📚 13 games, over 190 bosses</b><br>With a picture for each boss. Add your own games too.</td>
<td><b>🗂️ Knows your library</b><br>Reads your Steam library to tick the games you own and find where they are installed.</td>
</tr>
<tr>
<td colspan="2"><b>🔄 Updates itself</b><br>New versions are downloaded, installed and started on their own, never in the middle of a race.</td>
</tr>
</table>

<p align="center"><img src="assets/lobby.png" width="760" alt="The BOSSFALL lobby: the game wall with ticked games and boss counts"></p>

## Install

1. Download **`BOSSFALL.exe`** from the [latest release](https://github.com/eliasm4r/BOSSFALL/releases/latest).
2. Double-click it. There is nothing to install: BOSSFALL opens and puts a shortcut on the desktop. Keep the file where you
   like; the first start takes about 20 seconds, the next ones 2.
3. Type your name, then **Play solo**, **Create a room** (give the code to your friends) or **Join**.
4. Press **Install** (bottom right of the home screen), then **Install all** once: it puts the BOSSFALL mods in the
   supported games it finds.

> [!TIP]
> **Windows says it "protected your PC"?** BOSSFALL is not signed: click *More info*, then *Run anyway*.
>
> **A game is not found?** Games are found in your Steam libraries. For a game installed elsewhere (Epic, GOG, another
> folder), open its **Bosses** window and pick its program with **Browse…**.

<details>
<summary><b>Where things go, and how to remove them</b></summary>

<br>

| What | Where |
|---|---|
| The program | `BOSSFALL.exe`, where you put it; its unpacked files in `%LOCALAPPDATA%\BOSSFALL` |
| Your settings (name, ticked games, difficulties, game paths) | `%APPDATA%\BOSSFALL\settings.json` |
| Copies of your saves, made before a save is swapped (last 5 kept) | `%APPDATA%\BOSSFALL\backups` |
| BOSSFALL mods | inside each supported game's folder (`BossFall` folder, BepInEx plugin, tModLoader mod…) |

To remove BOSSFALL: delete `BOSSFALL.exe`, its desktop shortcut and the `%LOCALAPPDATA%\BOSSFALL` folder. The mods only act when BOSSFALL starts a fight;
the rest of the time the games play as usual.

</details>

### Requirements

- Windows 10 or 11, 64-bit
- The games you want to race, any store. Steam is read to find them by itself.
- For online rooms: an internet connection (players connect to each other directly, through WebRTC)

## How a race works

- Everyone in the room races the same games by default (**Same games for everyone**), each with their own bosses.
- Bosses are fought in order. **Beaten** moves you to the next one; **Failed** starts **everything** again, with new bosses.
- The first player to clear the whole run wins.
- Before the race, every player's PC checks that the ticked games and their mods are there and puts in the missing mods. The room
  shows who lacks what; the race starts by itself once everyone is ready, or the host starts it without the missing games.
- Open a game's **Bosses** window to untick the bosses you cannot do yet (the host's choices apply to the whole room)
  and to set each boss as normal, hard or impossible.

## Supported games

These are the games BOSSFALL offers today. You can also add your own game (**+ Custom game**): you play the boss
yourself and press **Beaten** or **Failed**.

| Game | In front of the boss | Random gear | Result detected |
|---|:-:|:-:|:-:|
| Cuphead | ✅ | ✅ | ✅ |
| Enter the Gungeon | ✅ | ✅ | ✅ |
| Hollow Knight: Silksong | ✅ | ✅ | ✅ |
| Hollow Knight (Godhome arenas) | ✅ | ✅ | ✅ |
| Terraria (through tModLoader) | ✅ | ✅ | ✅ |
| The Binding of Isaac: Rebirth (Repentance) | ✅ | ✅ | ✅ |
| Elden Ring (through Mod Engine 2, offline) | ✅ | ✅ beta | ✅ |
| Elden Ring Nightreign (1.3.3, offline) | ✅ straight into the arena of day 3 | ✅ pick your Nightfarer: level 15, weapons of their kind, talismans, items | ✅ |
| Dark Souls Remastered (offline) | ✅ | ✅ | ✅ |
| Sekiro: Shadows Die Twice (offline) | ✅ | ✅ | ✅ |
| Monster Hunter: World (offline) | ✅ in the arena, or the boss's own lair | ✅ pick a weapon class, then 1 of 3 sets, worn in game, with a full pouch and a meal, plus the monster's health bar (not in exclusive fullscreen) | ✅ |
| Undertale, Deltarune | in the browser, on [deltarunesim.com](https://deltarunesim.com) | — | — |

## FAQ

<details>
<summary><b>How do updates work?</b></summary>

<br>

BOSSFALL looks for a new [release](https://github.com/eliasm4r/BOSSFALL/releases) at startup, then every 6 hours. It
shows the download, checks it, replaces `BOSSFALL.exe` and comes back in the new version about 30 seconds later. If the new
version does not start, the old one is put back. During a race or in a room it
waits until you are back on the home screen. **Play now** skips the wait: the update then installs when you close
BOSSFALL. Your settings are kept.

Versions 0.1 and 0.2 were installed with a setup and cannot update to the single file: uninstall them in *Settings → Apps*, then
download `BOSSFALL.exe` once. Your settings are kept.

</details>

<details>
<summary><b>Will it touch my saves?</b></summary>

<br>

No. The mods play a separate copy (Elden Ring, Nightreign, Dark Souls and Sekiro redirect the game to a BOSSFALL save, Hollow Knight,
Silksong and Gungeon start a throwaway run and block saving, Terraria uses a throwaway character and world, Monster Hunter reads your save but is kept from writing it). The only feature that
replaces a save file is **Start in front of the boss** in a game's **Bosses** window, which you set up yourself, and it copies
your current saves aside first.

No save in a game? Elden Ring, Nightreign, Dark Souls, Sekiro and Monster Hunter then lend you a ready character for the fight. Monster Hunter
only has to have been opened once from Steam (its first screens are yours to answer).

</details>

<details>
<summary><b>Will the fights unlock Steam achievements?</b></summary>

<br>

No, unless you untick it in **Settings**: the mods keep the game from sending achievements and statistics to Steam
during a BOSSFALL fight. Isaac is not covered (its Lua mods cannot do that), nor are the games without a mod.

</details>

<details>
<summary><b>Can I get banned?</b></summary>

<br>

Elden Ring, Nightreign, Dark Souls Remastered, Sekiro and Monster Hunter: World fights run **offline**: Nightreign starts through a small
launcher without Easy Anti-Cheat (it says it cannot go online: that is expected; Seamless Co-op is not touched), Elden Ring starts through Mod Engine 2 without
Easy Anti-Cheat, which is why it shows *"Inappropriate activity detected. Unable to use online features."* on the title
screen; that message only means online play is off for that session. Do not take a BOSSFALL save online.

</details>

<details>
<summary><b>Why is my game not supported yet?</b></summary>

<br>

Opening a game in front of a boss means writing a small mod for that game: where each boss is, how to give items,
how to see the win and the death. That work is done game by game, and each one has to be tested in the real game.
Ideas and help are welcome in the [issues](https://github.com/eliasm4r/BOSSFALL/issues).

</details>

## Building from source

```powershell
git clone https://github.com/eliasm4r/BOSSFALL
cd BOSSFALL
npm install

npm start        # run it
npm test         # self-tests (no window)
npm run dist     # build dist\BOSSFALL.exe
```

The game mods live in `mods-src/` (C# BepInEx plugins, a tModLoader mod, native C++ DLLs for Elden Ring,
Nightreign, Dark Souls, Sekiro and Monster Hunter); their built copies are shipped from `src/mods/`. `tools/*-autotest.*` run each mod against the real game,
muted and off screen.

## Legal

BOSSFALL is free software under the [GPL-3.0](LICENSE). It is not affiliated with any game, publisher or store named
here; their names and cover art are only used to show which games are in the list. You need your own copy of each game.
Bundled third-party material and its licenses: [NOTICE.txt](NOTICE.txt).
