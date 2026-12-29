// BOSSFALL for Terraria (tModLoader).
// The app writes <tModLoader save folder>/BossFall/request.json = {"boss": "...", "until": unixSeconds[, "autotest": "win"|"lose"]}.
// On the title screen this mod then creates a throwaway BOSSFALL character and plays a copy of a template world
// (generated once, so the player's own saves are never touched), gives random gear balanced for that boss,
// takes the player to the right biome, summons the boss, and writes result.json = {"done": boss} or {"lost": boss}.
// Then it closes the game. The request is consumed once and expires, so a normal launch stays normal.
using System;
using System.Collections.Generic;
using System.IO;
using System.Text.Json;
using Microsoft.Xna.Framework;
using Terraria;
using Terraria.DataStructures;
using Terraria.ID;
using Terraria.IO;
using Terraria.ModLoader;

namespace BossFall
{
	public class BossFall : Mod
	{
		internal static string Dir => Path.Combine(Main.SavePath, "BossFall");
		internal static string RequestFile => Path.Combine(Dir, "request.json");
		internal static string ResultFile => Path.Combine(Dir, "result.json");

		internal static Fight Current;     // the fight being set up / played
		internal static string Autotest;   // "win" / "lose": the app's self-test kills the boss / the player
		internal static int Seed;          // from the app: the same gear for a whole attempt
		static int menuStep, menuWait;
		static string runWorld;

		static bool quiet; // a self-test is pending: silence and minimize as early as possible
		static bool keepActive; // self-test: the game must keep running while minimized
		static readonly System.Reflection.PropertyInfo isActive = typeof(Game).GetProperty("IsActive");

		public override void Load()
		{
			Main.OnTickForThirdPartySoftwareOnly += MenuTick;
			try { quiet = File.Exists(RequestFile) && File.ReadAllText(RequestFile).Contains("\"autotest\""); } catch { }
			if (quiet) { Main.musicVolume = 0f; Main.soundVolume = 0f; Main.ambientVolume = 0f; }
			// Self-test only: the window is minimized, and Terraria pauses a solo game whenever its window is not active.
			keepActive = quiet;
		}
		public override void Unload() => Main.OnTickForThirdPartySoftwareOnly -= MenuTick;

		internal static void Log(string s) => ModContent.GetInstance<BossFall>().Logger.Info(s);

		static bool ReadRequest()
		{
			if (!File.Exists(RequestFile)) return false;
			try {
				using var doc = JsonDocument.Parse(File.ReadAllText(RequestFile));
				var r = doc.RootElement;
				File.Delete(RequestFile); // consumed once
				if (r.TryGetProperty("until", out var until) && DateTimeOffset.UtcNow.ToUnixTimeSeconds() > until.GetInt64()) return false;
				string boss = r.GetProperty("boss").GetString();
				if (!Fights.All.TryGetValue(boss, out Current)) { Log("unknown boss " + boss); return false; }
				Seed = r.TryGetProperty("seed", out var sd) ? sd.GetInt32() : 0;
				Autotest = r.TryGetProperty("autotest", out var a) ? a.GetString() : null;
				if (Autotest != null) {
					// The self-test must not disturb whoever uses the PC: silent and minimized
					// (only in memory: the game is closed with Environment.Exit, settings are not saved).
					Main.musicVolume = 0f; Main.soundVolume = 0f; Main.ambientVolume = 0f;
					SDL2.SDL.SDL_MinimizeWindow(Main.instance.Window.Handle);
				}
				if (r.TryGetProperty("noAchievements", out _)) { // both the game's own list and Steam's go through Complete
					MonoModHooks.Add(typeof(Terraria.Achievements.AchievementCondition).GetMethod("Complete"), (Action<Action<Terraria.Achievements.AchievementCondition>, Terraria.Achievements.AchievementCondition>)((orig, self) => { }));
					Log("achievements blocked");
				}
				Log("request " + boss + (Autotest != null ? " autotest=" + Autotest : ""));
				return true;
			}
			catch (Exception e) { Log("bad request: " + e.Message); return false; }
		}

		static string TemplatePath(int evil) => Path.Combine(Main.WorldPath, $"BOSSFALL_large_{evil}.wld");

		// Title screen automation, one step per tick.
		static void MenuTick()
		{
			if (keepActive && !Main.instance.IsActive) isActive.SetValue(Main.instance, true); // runs before the pause-when-inactive check
			if (quiet) { quiet = false; SDL2.SDL.SDL_MinimizeWindow(Main.instance.Window.Handle); }
			if (!Main.gameMenu) return;
			if (menuWait > 0) { menuWait--; return; }
			switch (menuStep) {
				case 0: // idle on the title screen: look for a request
					if (Main.menuMode != 0 || !ReadRequest()) { menuWait = 60; return; }
					menuStep = File.Exists(TemplatePath(Current.Evil)) ? 2 : 1;
					return;
				case 1: // first time only: generate the template world
					GenerateTemplate(Current.Evil);
					menuStep = 11;
					return;
				case 11:
					if (WorldGen.gen || !File.Exists(TemplatePath(Current.Evil))) return;
					menuWait = 60; menuStep = 2;
					return;
				case 2:
					Play();
					menuStep = 0;
					return;
			}
		}

		static void GenerateTemplate(int evil)
		{
			Log("generating template world " + evil);
			Main.maxTilesX = 8400; Main.maxTilesY = 2400; // large world: in a small one the low gravity of space starts just above the arena
			WorldGen.setWorldSize();
			Main.GameMode = GameModeID.Normal;
			WorldGen.WorldGenParam_Evil = evil;
			string name = "BOSSFALL_large_" + evil;
			Main.ActiveWorldFileData = WorldFile.CreateMetadata(name, false, GameModeID.Normal);
			Main.ActiveWorldFileData.SetSeed("bossfall" + evil);
			Main.worldName = name;
			Main.menuMode = 10;
			WorldGen.CreateNewWorld();
		}

		static void Play()
		{
			// Fresh character every time.
			var p = new Player { name = "BOSSFALL", difficulty = PlayerDifficultyID.SoftCore };
			var pdata = new PlayerFileData(Main.GetPlayerPathFromName("BOSSFALL", false), false) {
				Metadata = FileMetadata.FromCurrentSettings(FileType.Player),
				Player = p,
			};
			Player.SavePlayer(pdata);
			// Reload it from disk like the character menu does: a Player built in memory lacks
			// data the game fills on load (journey powers...) and crashes on spawn.
			Player.LoadPlayer(pdata.Path, false).SetAsActive();

			// Play a copy: autosave can never change the template.
			runWorld = Path.Combine(Main.WorldPath, "BOSSFALL_run.wld");
			File.Copy(TemplatePath(Current.Evil), runWorld, true);
			File.Delete(Path.ChangeExtension(runWorld, ".twld")); // modded data of the previous run
			var wdata = WorldFile.GetAllMetadata(runWorld, false);
			wdata.SetAsActive();
			Log("playing " + runWorld);
			Main.menuMode = 10;
			WorldGen.playWorld();
		}

		internal static void Report(bool won)
		{
			if (Current == null) return;
			Directory.CreateDirectory(Dir);
			File.WriteAllText(ResultFile, JsonSerializer.Serialize(new Dictionary<string, string> { [won ? "done" : "lost"] = Current.Name }));
			Log((won ? "won " : "lost ") + Current.Name);
			Main.NewText(won ? "BOSSFALL : boss vaincu ! Validation..." : "BOSSFALL : perdu...", won ? Color.LightGreen : Color.OrangeRed);
			Current = null;
			// 3 s to read the message, then close the game (the throwaway world is not saved).
			// A real timer, not game ticks: those stop while the game is paused (Esc menu).
			System.Threading.Tasks.Task.Delay(3000).ContinueWith(_ => Environment.Exit(0));
		}
	}

	public class FightPlayer : ModPlayer
	{
		public override void OnEnterWorld()
		{
			if (BossFall.Current != null) FightSystem.Begin(Player);
		}

		public override void Kill(double damage, int hitDirection, bool pvp, PlayerDeathReason damageSource)
		{
			BossFall.Log("death: " + damageSource.GetDeathText(Player.name) + " (" + damage + ")");
			if (BossFall.Current != null && FightSystem.Spawned) BossFall.Report(false);
		}
	}

	public class FightSystem : ModSystem
	{
		internal static bool Spawned;
		static int step, wait, missing;
		static Player plr;

		internal static void Begin(Player p)
		{
			plr = p; step = 1; wait = 30; missing = 0; Spawned = false;
		}

		public override void PostUpdateWorld()
		{
			var f = BossFall.Current;
			if (f == null || plr == null) return;
			if (wait > 0) { wait--; return; }
			switch (step) {
				case 1:
					if (f.Hardmode && !Main.hardMode) { WorldGen.StartHardmode(); step = 2; wait = 60; return; }
					step = 3;
					return;
				case 2: // wait for the hallow / evil strips of hardmode
					if (WorldGen.IsGeneratingHardMode) return;
					step = 3;
					return;
				case 3:
					Main.dayTime = false; Main.time = 0; // night: most bosses flee by day, Empress kills by day
					Main.bloodMoon = false; Main.eclipse = false;
					Main.GameMode = GameModeID.Expert; // one notch above the template's Normal (user's rule)
					var rand = Main.rand;
					if (BossFall.Seed != 0) Main.rand = new Terraria.Utilities.UnifiedRandom(BossFall.Seed); // the weapons' modifiers use Main.rand too
					Gear.Give(plr, f, Main.rand);
					Main.rand = rand;
					var spot = Places.Find(f.Place);
					// The game's own formula (Player.Update): above this row gravity gets weaker.
					int size = Main.maxTilesX / 4200, space = (int)(60 + 10 * size * size + Main.worldSurface / 6);
					if (spot.HasValue) BossFall.Log($"world {Main.maxTilesX} x {Main.maxTilesY}: floor at {spot.Value.Y}, low gravity above {space}, {spot.Value.Y - space} tiles of room");
					if (spot.HasValue) {
						Arena.Build(spot.Value, f.Place); // always an arena (user's rule)
						plr.Teleport(spot.Value.ToWorldCoordinates(8, 16) - new Vector2(0, plr.height), 1);
					}
					Main.NewText("BOSSFALL : " + f.Name + " arrive dans 5 secondes...", Color.OrangeRed);
					step = 4; wait = 300;
					return;
				case 4:
					f.Spawn(plr);
					Spawned = true;
					BossFall.Log("spawned " + f.Name);
					step = 5; wait = 240;
					return;
				case 5:
					// Self-test win: keep striking every tick (Golem's body only dies once its head is down).
					if (BossFall.Autotest == "win") foreach (var n in Main.npc) { if (n.active && f.IsPart(n)) n.StrikeInstantKill(); }
					if (BossFall.Autotest == "lose") { plr.KillMe(PlayerDeathReason.ByCustomReason("BOSSFALL test"), 9999, 0); BossFall.Autotest = null; }
					if (f.Downed()) { BossFall.Report(true); return; }
					// The vanilla spawn can find no room and silently do nothing (or the boss flees): bring it back after 3 s.
					bool there = false;
					foreach (var n in Main.npc) if (n.active && f.IsPart(n)) { there = true; break; }
					if (there) missing = 0;
					else if (++missing >= 180) { missing = 0; f.Spawn(plr); BossFall.Log("respawned " + f.Name); }
					return;
			}
		}
	}
}
