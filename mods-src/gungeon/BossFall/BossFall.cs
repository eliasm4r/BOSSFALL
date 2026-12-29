using System.Collections.Generic;
// BOSSFALL for Enter the Gungeon (BepInEx 5 plugin).
// The app writes BepInEx/plugins/BossFall/request.json = {"boss": "...", "until": unixSeconds[, "autotest": "win"|"lose"]}.
// From the Breach / main menu, the plugin starts a run with a random character on the game's own Boss Rush floor of
// that boss (BossManager is told which boss to pick), gives a random loadout balanced for the floor, and blocks every
// save and save deletion while it runs: the player's files never change. Win / lose is written to
// result.json = {"done": boss} / {"lost": boss}, then the game closes.
using System;
using System.Collections;
using System.IO;
using System.Text.RegularExpressions;
using BepInEx;
using Dungeonator;
using HarmonyLib;
using UnityEngine;

namespace BossFall
{
	[BepInPlugin("bossfall.gungeon", "BOSSFALL", "1.0.0")]
	public class Plugin : BaseUnityPlugin
	{
		internal static bool Active;   // a BOSSFALL fight is set up: saving is off
		internal static Fight fight;
		static string boss, autotest;
		static Plugin inst;
		bool started, armed, reported, sawBoss, hurt, testing;
		float wait;
		bool died; float quiet; // a boss was seen dying; how long none has been left standing

		// Characters every save has (the Bullet and the Robot need unlocking).
		static readonly string[] Characters = { "PlayerRogue", "PlayerMarine", "PlayerConvict", "PlayerGuide" };

		string Dir { get { return Path.Combine(Paths.PluginPath, "BossFall"); } }

		int seed; // from the app: the same gear for a whole attempt
		void Seed() { if (seed != 0) UnityEngine.Random.InitState(seed); }

		void Awake()
		{
			inst = this;
			string req = Path.Combine(Dir, "request.json");
			if (!File.Exists(req)) return;
			string json = File.ReadAllText(req);
			File.Delete(req); // consumed once
			boss = Str(json, "boss");
			autotest = Str(json, "autotest");
			int.TryParse(Num(json, "seed"), out seed);
			if (autotest != null) { // self-test: silent from the very first frame (Wwise ignores Unity's AudioListener)
				AudioListener.volume = 0f;
				new Harmony("bossfall.gungeon.mute").PatchAll(typeof(Mute));
			}
			long until;
			if (long.TryParse(Num(json, "until"), out until) && Now() > until) { Logger.LogInfo("request expired"); return; }
			if (boss == null || !Fights.All.TryGetValue(boss, out fight)) { Logger.LogWarning("unknown boss " + boss); return; }
			Active = true;
			if (Num(json, "noAchievements") == "1") Logger.LogInfo("achievements blocked: " + NoAchievements.Block());
			new Harmony("bossfall.gungeon").PatchAll(typeof(Hooks));
			Logger.LogInfo("request " + boss + (autotest != null ? " autotest=" + autotest : ""));
		}

		static long Now() { return (long)(DateTime.UtcNow - new DateTime(1970, 1, 1)).TotalSeconds; }
		// A second after arriving: the gun must show and the player must be able to move (the elevator bug froze both).
		System.Collections.IEnumerator CheckPlayer(PlayerController p)
		{
			yield return new WaitForSeconds(3f);
			var gun = p ? p.CurrentGun : null;
			Logger.LogInfo("check: " + (p.inventory?.AllGuns?.Count ?? -1) + " guns: " + string.Join(", ", (p.inventory?.AllGuns ?? new List<Gun>()).ConvertAll(g => g.name).ToArray()));
			var r = gun ? gun.GetSprite() : null;
			Logger.LogInfo("check: gun " + (gun ? gun.name : "none") + " visible=" + (r != null && r.renderer.enabled) + ", input=" + p.CurrentInputState + ", overridden=" + p.IsInputOverridden);
		}

		static string Str(string j, string k) { var m = Regex.Match(j, "\"" + k + "\"\\s*:\\s*\"((?:[^\"\\\\]|\\\\.)*)\""); return m.Success ? Regex.Unescape(m.Groups[1].Value) : null; }
		static string Num(string j, string k) { var m = Regex.Match(j, "\"" + k + "\"\\s*:\\s*(-?\\d+)"); return m.Success ? m.Groups[1].Value : null; }

		void Update()
		{
			if (autotest != null) { AudioListener.volume = 0f; if (AkSoundEngine.IsInitialized()) AkSoundEngine.Suspend(); } // self-test runs in silence
			if (!Active) return;
			var gm = GameManager.Instance;
			if (gm == null || gm.IsLoadingLevel) { wait = 0f; return; }
			wait += Time.unscaledDeltaTime;
			if (!started) {
				if (!gm.IsFoyer || wait < 2f) return; // the Breach / main menu has finished loading
				started = true;
				StartCoroutine(StartRun());
				return;
			}
			if (reported || gm.IsFoyer || gm.PrimaryPlayer == null || gm.Dungeon == null || wait < 1f) return;
			var p = gm.PrimaryPlayer;
			// The floor starts with the elevator arrival, which hides the gun and locks input until it plays out:
			// warping before that left the player frozen with an invisible gun. Wait for it (10 s at most).
			if (!armed && p.IsInputOverridden && wait < 10f) return;
			if (!armed) {
				armed = true;
				Seed();
				Loadout.Give(p, fight.Stage);
				UnityEngine.Random.InitState(Environment.TickCount); // the fight itself stays random
				p.OnRealPlayerDeath += _ => Report(false);
				// Start in the room just before the boss door, not at the floor's elevator.
				foreach (var r in gm.Dungeon.data.rooms)
					if (r.GetRoomName() == "Boss Foyer") { p.WarpToPoint(r.GetCenterCell().ToVector2()); Logger.LogInfo("in Boss Foyer"); break; }
				// Whatever the elevator left hidden or locked comes back, as at the end of a normal arrival.
				p.ClearInputOverride("elevator arrival");
				// The Breach's character-select pose (no gun, special shader) is normally undone by Foyer.OnDepartedFoyer, which this start skips.
				p.inventory.ForceNoGun = false;
				if (p.CurrentGun == null && p.inventory.AllGuns.Count > 0) p.inventory.ChangeGun(1);
				if (p.CurrentGun) p.CurrentGun.gameObject.SetActive(true);
				p.ProcessHandAttachment(); p.ClearOverrideShader(); p.AlternateCostumeLibrary = null;
				p.ToggleGunRenderers(true, string.Empty); p.ToggleHandRenderers(true, string.Empty);
				p.ToggleShadowVisiblity(true); p.ToggleFollowerRenderers(true);
				p.CurrentInputState = PlayerInputState.AllInput;
				Logger.LogInfo("player ready: input " + (p.IsInputOverridden ? "still locked" : "free") + ", after " + wait.ToString("0.0") + " s");
				StartCoroutine(CheckPlayer(p));
				if (autotest != null && !testing) { testing = true; StartCoroutine(SelfTest()); }
			}
			if (fight.Flow == null) return; // the rat: the boxing match decides (Hooks)
			// Win once the boss we saw is dead (both of the Trigger Twins). High Dragun: the Dragun acts as if the
			// baby Dragun were there, so it turns gold near death, and only the gold one counts.
			bool alive = false, high = boss == "High Dragun"; Dungeonator.RoomHandler arena = null;
			foreach (var h in StaticReferenceManager.AllHealthHavers) {
				if (!h || !h.IsBoss || h.IsSubboss) continue;
				// The game keeps spare copies of the boss, switched off and at full HP, that never die: only what shows counts.
				if (!h.gameObject.activeInHierarchy) continue;
				var d = high ? h.GetComponent<DraGunController>() : null;
				if (d && !d.isAdvanced) { d.HasConvertedBaby = true; continue; }
				sawBoss = true; if (!h.IsDead) { alive = true; if (h.aiActor) arena = h.aiActor.ParentRoom; }
				if (h.GetCurrentHealth() < h.GetMaxHealth()) hurt = true;
				if (h.IsDead && (boss != "Lich" || h.name.StartsWith("Infinilich"))) died = true; // the Lich comes back twice
			}
			if (boss != "Lich") BackInside(p, arena); // the Lich moves the fight to other rooms
			// None left standing for 1.5 s after one was seen dying (a boss may hide for a moment, or a load may empty the list).
			quiet = alive ? 0f : quiet + Time.deltaTime;
			if (sawBoss && hurt && died && quiet > 1.5f) Report(true);
		}

		// Same steps as the game's Quick Start, with a random character, then the boss's Boss Rush floor.
		IEnumerator StartRun()
		{
			var gm = GameManager.Instance;
			Seed();
			string who = Characters[UnityEngine.Random.Range(0, Characters.Length)];
			Logger.LogInfo("starting " + who + " on " + fight.Flow);
			GameManager.PlayerPrefabForNewGame = (GameObject)BraveResources.Load(who);
			// Same speed and rules for every player: always Turbo, never Rainbow. Never saved (Hooks), so the player finds their own back.
			GameStatsManager.Instance.isTurboMode = true; GameStatsManager.Instance.rainbowRunToggled = false;
			gm.GlobalInjectionData.PreprocessRun();
			yield return null;
			GameStatsManager.Instance.BeginNewSession(GameManager.PlayerPrefabForNewGame.GetComponent<PlayerController>());
			var go = UnityEngine.Object.Instantiate(GameManager.PlayerPrefabForNewGame, Vector3.zero, Quaternion.identity);
			GameManager.PlayerPrefabForNewGame = null;
			go.SetActive(true);
			var p = go.GetComponent<PlayerController>();
			p.PlayerIDX = 0;
			gm.PrimaryPlayer = p;
			gm.FlushMusicAudio();
			gm.IsSelectingCharacter = false;
			gm.IsFoyer = false;
			Foyer.DoIntroSequence = false;
			Foyer.DoMainMenu = false;
			BossManager.PriorFloorSelectedBossRoom = null;
			if (fight.Flow == null) { gm.CurrentGameMode = GameManager.GameMode.NORMAL; gm.LoadCustomLevel(fight.Scene); yield break; }
			// The Boss Rush floors only fit together in Boss Rush mode (the boss room keeps its exit to the next elevator).
			gm.CurrentGameMode = GameManager.GameMode.BOSSRUSH;
			gm.LoadCustomFlowForDebug(fight.Flow, fight.Prefab, fight.Scene);
		}

		// The boss room's doors closing can push the player into its wall, out of the fight: brought back after a second.
		float outside; bool entered; // entered: not while still in the room before the boss
		void BackInside(PlayerController p, Dungeonator.RoomHandler arena)
		{
			var data = GameManager.Instance.Dungeon.data; var at = p.CenterPosition.ToIntVector2(VectorConversions.Floor);
			if (arena == null || p.IsInputOverridden || p.healthHaver.IsDead) { outside = 0f; return; }
			bool inside = data.CheckInBoundsAndValid(at) && data[at].type != Dungeonator.CellType.WALL && !data[at].isExitCell && data[at].parentRoom == arena;
			if (inside) entered = true;
			if (!entered) return;
			outside = inside ? 0f : outside + Time.deltaTime;
			if (outside < 1f) return;
			outside = 0f;
			var free = arena.GetNearestAvailableCell(p.CenterPosition, new IntVector2(3, 3), Dungeonator.CellTypes.FLOOR, false,
				c => !data.CheckInBoundsAndValid(c) || data[c].parentRoom != arena || data[c].isExitCell || data[c].HasWallNeighbor()); // true: refused
			Logger.LogInfo("player out of the arena at " + at + ", back to " + free);
			if (free.HasValue) p.WarpToPoint(free.Value.ToVector2() + Vector2.one);
		}

		// The app's self-test: walks into the boss room, then kills the boss (win) or dies (lose).
		IEnumerator SelfTest()
		{
			yield return new WaitForSeconds(3f);
			var p = GameManager.Instance.PrimaryPlayer;
			var ratRoom = fight.Flow == null ? GameManager.Instance.Dungeon.data.rooms.Find(r => r.GetRoomName() == "ResourcefulRatRoom01") : null;
			if (ratRoom != null) p.WarpToPoint(ratRoom.area.UnitBottomLeft + new Vector2(17f, 5f));
			else foreach (var r in GameManager.Instance.Dungeon.data.rooms)
				if (r.area.PrototypeRoomCategory == PrototypeDungeonRoom.RoomCategory.BOSS) { p.WarpToPoint(r.GetCenterCell().ToVector2()); break; }
			yield return new WaitForSecondsRealtime(6f); // boss intros stop the clock
			if (autotest == "wall") { // pushed into the wall: must come back
				while (p.IsInputOverridden || Time.deltaTime == 0f) yield return null; // the intro
				yield return new WaitForSecondsRealtime(1f);
				var a = p.CurrentRoom; var d = GameManager.Instance.Dungeon.data; var c = p.CenterPosition.ToIntVector2(VectorConversions.Floor);
				while (d.CheckInBoundsAndValid(c) && d[c].type != Dungeonator.CellType.WALL) c.x++;
				p.WarpToPoint(c.ToVector2() + new Vector2(1.5f, 0f));
				Logger.LogInfo("in the wall at " + p.CenterPosition); yield return new WaitForSecondsRealtime(3f);
				Logger.LogInfo("then at " + p.CenterPosition + (p.CurrentRoom == a ? ", in the arena" : ", still out"));
			}
			Logger.LogInfo("autotest " + autotest + " in " + (p.CurrentRoom != null ? p.CurrentRoom.GetRoomName() : "?"));
			for (int i = 0; i < (ratRoom != null ? 60 : 30) && !reported; i++) {
				if (ratRoom != null && autotest == "win") { // down the grate, then the match
					var match = FindObjectOfType<PunchoutController>();
					if (match) { Logger.LogInfo("boxing match reached"); yield return new WaitForSeconds(4f); match.DoWinFade(true); yield break; }
					if (p.CurrentRoom == ratRoom && !StaticReferenceManager.AllHealthHavers.Exists(h => h && h.IsBoss && h.aiActor && h.aiActor.ParentRoom == ratRoom)) p.WarpToPoint(ratRoom.area.UnitBottomLeft + new Vector2(18f, 12f));
				}
				if (autotest == "lose") p.healthHaver.ApplyDamage(100f, Vector2.zero, "autotest", CoreDamageTypes.None, DamageCategory.Unstoppable, true, null, true);
				else foreach (var h in StaticReferenceManager.AllHealthHavers.ToArray())
					if (h && h.IsBoss && !h.IsDead && h.gameObject.activeInHierarchy && (ratRoom == null || h.aiActor && h.aiActor.ParentRoom == p.CurrentRoom)) { Logger.LogInfo("hit " + h.name); h.ApplyDamage(1e6f, Vector2.zero, "autotest", CoreDamageTypes.None, DamageCategory.Unstoppable, true, null, true); }
				yield return new WaitForSeconds(2f);
			}
		}

		internal void Report(bool won)
		{
			if (reported) return;
			reported = true;
			Directory.CreateDirectory(Dir);
			File.WriteAllText(Path.Combine(Dir, "result.json"), "{\"" + (won ? "done" : "lost") + "\": \"" + boss.Replace("\"", "\\\"") + "\"}");
			Logger.LogInfo((won ? "won " : "lost ") + boss);
			StartCoroutine(Quit());
		}

		IEnumerator Quit()
		{
			yield return new WaitForSecondsRealtime(3f);
			Application.Quit();
		}

		// Self-test only: no Wwise sound is ever started, and the sound engine stays suspended.
		static class Mute
		{
			static System.Collections.Generic.IEnumerable<System.Reflection.MethodBase> TargetMethods()
			{
				foreach (var m in typeof(AkSoundEngine).GetMethods())
					if (m.Name == "PostEvent" && m.ReturnType == typeof(uint)) yield return m;
			}
			[HarmonyPrefix] static bool Prefix(ref uint __result) { __result = 0; return false; }
		}

		static class Hooks
		{
			// Its speech waits for a key, and is longer for who never met it.
			[HarmonyPatch(typeof(ResourcefulRatIntroDoer), "DoRatTalk"), HarmonyPrefix]
			static bool Quiet(ref IEnumerator __result) { __result = new object[0].GetEnumerator(); return !Active; }

			// The rat only counts as beaten once knocked out; its bomb or a lost match is a loss.
			[HarmonyPatch(typeof(PunchoutController), "DoWinFade"), HarmonyPostfix] static void RatOut() { if (Active) inst.Report(true); }
			[HarmonyPatch(typeof(PunchoutController), "DoLoseFade"), HarmonyPostfix] static void RatWon() { if (Active) inst.Report(false); }
			[HarmonyPatch(typeof(PunchoutController), "DoBombFade"), HarmonyPostfix] static void RatBomb() { if (Active) inst.Report(false); }

			// The boss's floor picks the boss we were asked for (the game then picks one of its rooms).
			[HarmonyPatch(typeof(BossManager), "SelectBossTable"), HarmonyPrefix]
			static bool PickBoss(BossManager __instance, ref GenericRoomTable __result)
			{
				if (!Active || fight.Table == null) return true;
				BossManager.HasOverriddenCoreBoss = true; // no Boss Door Mimic in its place
				foreach (var f in __instance.BossFloorData) foreach (var b in f.Bosses)
					if (b.TargetRoomTable && string.Equals(b.TargetRoomTable.name, fight.Table, StringComparison.OrdinalIgnoreCase)) {
						__result = b.TargetRoomTable;
						Debug.Log("[BOSSFALL] boss table " + __result.name);
						return false;
					}
				Debug.LogWarning("[BOSSFALL] no boss table matches " + fight.Table);
				foreach (var f in __instance.BossFloorData) foreach (var b in f.Bosses) Debug.LogWarning("[BOSSFALL] table available: " + f.Annotation + " / " + (b.TargetRoomTable ? b.TargetRoomTable.name : "null"));
				return true;
			}

			// Boss Rush mode lets the floor pick its own boss: keep asking BossManager, which picks ours.
			[HarmonyPatch(typeof(DungeonFlowNode), "UsesGlobalBossData", MethodType.Getter), HarmonyPrefix]
			static bool GlobalBoss(DungeonFlowNode __instance, ref bool __result)
			{
				if (!Active || fight.Table == null) return true;
				__result = __instance.roomCategory == PrototypeDungeonRoom.RoomCategory.BOSS; // even a fixed room (Abbey floor: High Priest)
				return false;
			}

			// The game keeps the boss room it picked for every new try: if that room never fits the floor's layout,
			// it retries forever. Forget it after a failed try so another room of the same boss is picked.
			[HarmonyPatch(typeof(Dungeonator.LoopDungeonGenerator), "GetNewFlowForIteration"), HarmonyPrefix]
			static void Retry()
			{
				if (!Active) return;
				var r = BossManager.PriorFloorSelectedBossRoom;
				if (r != null) Debug.Log("[BOSSFALL] boss room " + r.name + " did not fit, picking another");
				BossManager.PriorFloorSelectedBossRoom = null;
			}

			// While a BOSSFALL run is on, nothing is written to or deleted from the player's saves.
			[HarmonyPatch(typeof(GameStatsManager), "Save"), HarmonyPrefix] static bool Stats(ref bool __result) { __result = true; return !Active; }
			// The options (keys, sound) are saved as usual: nothing of the run is in them.
			[HarmonyPatch(typeof(GameManager), "DoMidgameSave"), HarmonyPrefix] static bool Midgame() { return !Active; }
			[HarmonyPatch(typeof(GameManager), "InvalidateMidgameSave"), HarmonyPrefix] static bool Invalidate() { return !Active; }
			[HarmonyPatch(typeof(GameManager), "RevalidateMidgameSave"), HarmonyPrefix] static bool Revalidate() { return !Active; }
			[HarmonyPatch(typeof(SaveManager), "DeleteCurrentSlotMidGameSave"), HarmonyPrefix] static bool DeleteMidgame() { return !Active; }
			[HarmonyPatch(typeof(SaveManager), "DeleteAllBackups"), HarmonyPrefix] static bool DeleteBackups() { return !Active; }
		}
	}
}
