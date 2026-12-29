// BOSSFALL for Hollow Knight: Silksong (BepInEx 5 plugin).
// The app writes BepInEx/plugins/BossFall/request.json = {"boss": "...", "until": unixSeconds[, "autotest": "win"|"lose"]}.
// At the title screen the plugin starts a throwaway game (fresh PlayerData, random loadout balanced for the boss)
// that wakes up at the door of the boss arena. Every save is blocked while it runs: the player's files never change.
// Win / lose is written to result.json = {"done": boss} / {"lost": boss}, then the game closes.
using System;
using System.Collections;
using System.IO;
using System.Text.RegularExpressions;
using BepInEx;
using HarmonyLib;
using UnityEngine;

namespace BossFall
{
	[BepInPlugin("bossfall.silksong", "BOSSFALL", "1.0.0")]
	public class Plugin : BaseUnityPlugin
	{
		internal static bool Active;   // a BOSSFALL fight is set up: saving is off
		internal static Fight fight;
		static string boss, autotest;
		bool entered;
		internal static Plugin inst;
		bool finished, started, arrived, reported, testing;
		HealthManager body;
		int startHp, lastHp; float arrivedAt, nextHud; // the boss only counts as beaten if its HP went down while we watched
		float nextLog;

		string Dir => Path.Combine(Paths.PluginPath, "BossFall");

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
			if (long.TryParse(Num(json, "until"), out long until) && Now() > until) { Logger.LogInfo("request expired"); return; }
			if (boss == null || !Fights.All.TryGetValue(boss, out fight)) { Logger.LogWarning("unknown boss " + boss); return; }
			Active = true;
			if (Num(json, "noAchievements") == "1") Logger.LogInfo("achievements blocked: " + NoAchievements.Block());
			new Harmony("bossfall.silksong").PatchAll(typeof(Hooks));
			Logger.LogInfo("request " + boss + (autotest != null ? " autotest=" + autotest : ""));
		}

		static long Now() => (long)(DateTime.UtcNow - new DateTime(1970, 1, 1)).TotalSeconds;
		static string Str(string j, string k) { var m = Regex.Match(j, "\"" + k + "\"\\s*:\\s*\"((?:[^\"\\\\]|\\\\.)*)\""); return m.Success ? Regex.Unescape(m.Groups[1].Value) : null; }
		static string Num(string j, string k) { var m = Regex.Match(j, "\"" + k + "\"\\s*:\\s*(-?\\d+)"); return m.Success ? m.Groups[1].Value : null; }

		void Update()
		{
			if (!Active) return;
			if (autotest != null) AudioListener.volume = 0f; // self-test runs in silence
			var gm = GameManager.instance;
			if (autotest != null && Time.realtimeSinceStartup > nextLog) { nextLog = Time.realtimeSinceStartup + 5f; Logger.LogInfo("state " + (gm == null ? "no gm" : gm.GameState + " " + gm.sceneName + " transition=" + gm.IsInSceneTransition + " ts=" + Time.timeScale)); }
			if (gm == null) return;
			if (!started) {
				// MAIN_MENU in a real game; the windowless self-test never gets past INACTIVE on the title scene.
				if (gm.sceneName != "Menu_Title" || gm.IsInSceneTransition || Time.timeSinceLevelLoad < 2f) return;
				if (gm.GameState != GlobalEnums.GameState.MAIN_MENU && autotest == null) return;
				started = true;
				gm.playerData = PlayerData.CreateNewSingleton(false);
				Seed();
				Loadout.Give(gm.playerData, boss);
				UnityEngine.Random.InitState(Environment.TickCount); // the fight itself stays random
				if (boss == "Lost Lace") gm.playerData.EncounteredLostLace = true; // the first meeting is a long scene; the rematch starts at once
				Logger.LogInfo("loading " + fight.Scene + " @" + fight.Gate);
				gm.ContinueGame(); // respawn point is redirected to the arena door (Hooks.Respawn)
				return;
			}
			if (reported) return;
			if (!arrived) {
				if (gm.IsInSceneTransition || !string.Equals(gm.sceneName, fight.Scene, StringComparison.OrdinalIgnoreCase)) return;
				arrived = true; arrivedAt = Time.realtimeSinceStartup;
				Logger.LogInfo("arrived " + gm.sceneName);
			}
			// Skipping the title flow sometimes leaves the HUD slid out: bring it back during the first 20 s.
			var cams = GameCameras.instance;
			if (cams != null && !gm.IsInSceneTransition && Time.realtimeSinceStartup - arrivedAt > 2f && Time.realtimeSinceStartup - arrivedAt < 20f
				&& !cams.IsHudVisible && Time.realtimeSinceStartup > nextHud) { nextHud = Time.realtimeSinceStartup + 2f; cams.HUDIn(); Logger.LogInfo("HUD was hidden: shown"); }
			// Lost Lace waits for the word the arena's real door sends once Hornet has landed.
			if (boss == "Lost Lace" && !entered && !gm.IsInSceneTransition && Time.realtimeSinceStartup - arrivedAt > 3f) { entered = true; PlayMakerFSM.BroadcastEvent("HORNET ENTERED"); }
			// Win: the game sets the boss flag, or the boss we saw is dead or gone (some kills never set the flag, e.g. Bell Beast), as long as
			// Hornet is still in the arena AND the boss lost HP meanwhile: a sleeping/intro copy that the game swaps out is not a kill.
			if (body != null && !body.isDead) lastHp = body.hp;
			bool gone = !ReferenceEquals(body, null) && (body == null || body.isDead);
			if (gone && lastHp >= startHp) { Logger.LogInfo("boss object gone without damage: looking again"); body = null; gone = false; }
			if ((fight.Flag != null && gm.playerData.GetBool(fight.Flag)) || (gone && !gm.IsInSceneTransition && string.Equals(gm.sceneName, fight.Scene, StringComparison.OrdinalIgnoreCase))) { Report(true); return; }
			if (ReferenceEquals(body, null) && (body = Find()) != null) { startHp = lastHp = body.hp; Logger.LogInfo("boss found, hp " + startHp); }
			if (autotest != null && !testing && Time.timeSinceLevelLoad > 4f) { testing = true; StartCoroutine(SelfTest()); }
		}

		static GameManager gm0() => GameManager.instance;

		HealthManager Find()
		{
			foreach (var h in Resources.FindObjectsOfTypeAll<HealthManager>())
				if (h.name == fight.Body && h.gameObject.scene.IsValid() && !h.isDead) return h;
			return null;
		}

		// The app's self-test: wins (kills the boss, again and again until the game counts it) or loses on its own.
		IEnumerator SelfTest()
		{
			yield return new WaitForSeconds(6f);
			var h0 = HeroController.instance; var gate = GameObject.Find(fight.Gate);
			Logger.LogInfo("hero at " + h0.transform.position + " gate " + (gate ? gate.transform.position.ToString() : "?") + " input=" + h0.acceptingInput + " control=" + !h0.controlReqlinquished + " pause=" + gm0().playerData.disablePause);
			Logger.LogInfo("autotest " + autotest + " body=" + (body != null ? body.name + " active=" + body.gameObject.activeInHierarchy : "none"));
			if (autotest == "lose") {
				gm0().playerData.health = 0;
				HeroController.instance.CheckDeathCatch();
				yield break;
			}
			// A win test checks that the boss's death is counted: Hornet must not die first.
			CheatManager.Invincibility = CheatManager.InvincibilityStates.FullInvincible;
			if (body == null) {
				var names = new System.Collections.Generic.List<string>();
				foreach (var h in Resources.FindObjectsOfTypeAll<HealthManager>()) if (h.gameObject.scene.IsValid() && h.hp > 100) names.Add(h.name + "(" + h.hp + ")");
				Logger.LogInfo("big enemies here: " + string.Join(", ", names.ToArray()));
			}
			// Walk into the arena so the fight starts: a boss killed before its fight began does not count.
			var bb = body ?? Find();
			if (bb != null) { h0.transform.position = bb.transform.position + new Vector3(-3f, 1f, 0f); yield return new WaitForSeconds(8f); }
			if (body != null && body.hp > 1) { body.hp -= 1; yield return new WaitForSeconds(0.5f); } // a first hit, as in a real fight (a kill needs the boss's HP to have gone down)
			for (int i = 0; i < 60 && !reported; i++) {
				var b = body ?? Find();
				Logger.LogInfo("loop " + i + (b != null ? " special=" + b.hasSpecialDeath + " state=" + (b.GetComponent<PlayMakerFSM>()?.ActiveStateName) : "") + " body=" + (ReferenceEquals(body, null) ? "never" : body == null ? "DESTROYED" : body.isDead + "/" + body.hp + "/" + body.gameObject.activeInHierarchy) + " flag=" + (fight.Flag != null && gm0().playerData.GetBool(fight.Flag)));
				if (b != null && i % 5 == 0) DumpFsm(b.gameObject);
				if (b != null && i < 3) Wake(b.gameObject);
				if (b != null && !b.isDead && (b.hp > 0 || !b.hasSpecialDeath || i % 10 == 9) && b.gameObject.activeInHierarchy) { finished = false; b.hp = 0; b.Die(null, AttackTypes.Generic, true); } // HP at 0 for bosses that watch it; a special death under way is only re-triggered every 20 s (Phantom needs time, Lost Lace a new ZERO HP)
				else if (b != null && !b.gameObject.activeInHierarchy) b.gameObject.SetActive(true);
				if (b != null && b.hasSpecialDeath && b.hp <= 0) { Press(b.gameObject, "PARRY"); Press(b.gameObject, "TOOK DAMAGE"); } // as the player would: Phantom's final parry, hits that move Grand Mother Silk's phases
				if (b != null && b.hasSpecialDeath && b.hp <= 0 && !finished) { finished = true; FinishDeath(b.gameObject); } // once: re-sending restarts the death scene
				yield return new WaitForSecondsRealtime(2f);
			}
		}

		// Self-test: a special death plays out in a "Death" FSM that waits for what the player does next (Phantom: the
		// clash, BLOCKED HIT). Send only that: sending everything it waits for skips Lost Lace's phases.
		void FinishDeath(GameObject go)
		{
			foreach (var f in go.transform.root.GetComponentsInChildren<PlayMakerFSM>(true)) {
				if (f.FsmName.IndexOf("Death", StringComparison.OrdinalIgnoreCase) < 0 || f.Fsm.ActiveState == null) continue;
				foreach (var t in f.Fsm.ActiveState.Transitions) if (t.EventName == "BLOCKED HIT") { Logger.LogInfo("death fsm " + f.gameObject.name + " <- " + t.EventName); f.SendEvent(t.EventName); }
			}
		}

		// Self-test: sends a player action to every boss FSM whose current state waits for it.
		void Press(GameObject go, string ev)
		{
			foreach (var f in go.transform.root.GetComponentsInChildren<PlayMakerFSM>(true))
				if (f.Fsm.ActiveState != null) foreach (var t in f.Fsm.ActiveState.Transitions)
					if (t.EventName == ev) { Logger.LogInfo("press " + ev + " -> " + f.gameObject.name + "/" + f.FsmName); f.SendEvent(ev); break; }
		}

		// Self-test diagnostic: which state each boss FSM sits in and which events it waits for.
		void DumpFsm(GameObject go)
		{
			foreach (var f in go.transform.root.GetComponentsInChildren<PlayMakerFSM>(true)) {
				var s = f.Fsm.ActiveState; var evs = new System.Collections.Generic.List<string>();
				if (s != null) foreach (var t in s.Transitions) evs.Add(t.EventName);
				Logger.LogInfo("fsm " + f.gameObject.name + "/" + f.FsmName + (f.enabled && f.Fsm.Started ? "" : " OFF") + " @" + f.ActiveStateName + " waits [" + string.Join(",", evs.ToArray()) + "]");
			}
			if (dumped) return;
			dumped = true;
			var hm = go.GetComponent<HealthManager>(); var tr0 = Traverse.Create(hm);
			Logger.LogInfo("death: special=" + tr0.Field("hasSpecialDeath").GetValue() + " override=" + tr0.Field("zeroHPEventOverride").GetValue() + " invincible=" + hm.IsInvincible);
			foreach (var f in go.GetComponents<PlayMakerFSM>()) foreach (var t in f.Fsm.GlobalTransitions) Logger.LogInfo("global " + f.FsmName + ": " + t.EventName + ">" + t.ToState);
			foreach (var f in go.GetComponents<PlayMakerFSM>())
				foreach (var st in f.FsmStates) {
					var acts = new System.Collections.Generic.List<string>(); var tr = new System.Collections.Generic.List<string>();
					foreach (var a in st.Actions) acts.Add(a.GetType().Name);
					foreach (var t in st.Transitions) tr.Add(t.EventName + ">" + t.ToState);
					Logger.LogInfo("graph " + f.FsmName + "." + st.Name + " {" + string.Join(" ", acts.ToArray()) + "} " + string.Join(", ", tr.ToArray()));
				}
		}
		bool dumped;

		// Self-test only: a teleported Hornet skips the arena trigger, so start the fight by hand: the boss's and the arena's
		// ("Boss Scene") FSMs get the fight-start events they wait for. Only those: other events (HORNET DEATH, BOSS DEFEATED...)
		// would switch the death check off or fake the end.
		static readonly Regex StartEvent = new Regex("START|ENTER|WAKE|CONVO_END|^READY$|^BEGIN$");
		static void Wake(GameObject go)
		{
			var fsms = new System.Collections.Generic.List<PlayMakerFSM>(go.GetComponents<PlayMakerFSM>());
			foreach (var f in go.transform.root.GetComponentsInChildren<PlayMakerFSM>(true)) if (f.gameObject.name == "Boss Scene") fsms.Add(f);
			foreach (var f in fsms) {
				var s = f.Fsm.ActiveState; if (s == null) continue;
				foreach (var t in s.Transitions) if (StartEvent.IsMatch(t.EventName)) {
					f.Fsm.Event(t.FsmEvent);
					Debug.Log("[BOSSFALL] wake " + f.gameObject.name + "/" + f.FsmName + " " + s.Name + " -" + t.EventName + "-> " + f.ActiveStateName);
				}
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
	}

	static class Hooks
	{
		// While a BOSSFALL fight runs, nothing is ever written to the player's save files.
		[HarmonyPatch(typeof(GameManager), "SaveGame", new[] { typeof(int), typeof(Action<bool>), typeof(bool), typeof(AutoSaveName) }), HarmonyPrefix]
		static bool Save(Action<bool> ogCallback) { if (!Plugin.Active) return true; ogCallback?.Invoke(true); return false; }
		[HarmonyPatch(typeof(GameManager), "SaveGameData"), HarmonyPrefix]
		static bool SaveData(Action<bool> ogCallback) { if (!Plugin.Active) return true; ogCallback?.Invoke(true); return false; }

		// The throwaway game "continues" at the arena door.
		[HarmonyPatch(typeof(GameManager), "GetRespawnInfo"), HarmonyPrefix]
		static bool Respawn(ref string scene, ref string marker)
		{
			if (!Plugin.Active) return true;
			scene = Plugin.fight.Scene; marker = Plugin.fight.Gate;
			return false;
		}

		// Doors are not respawn markers: wake Hornet up a few steps inside the room from the door
		// (on the door itself she would walk straight back out).
		[HarmonyPatch(typeof(HeroController), "LocateSpawnPoint"), HarmonyPostfix]
		static void Spawn(ref Transform __result)
		{
			if (!Plugin.Active || __result != null) return;
			var gate = GameObject.Find(Plugin.fight.Gate);
			if (gate == null) { Debug.LogWarning("[BOSSFALL] door not found: " + Plugin.fight.Gate); return; }
			string g = Plugin.fight.Gate.ToLowerInvariant();
			float dx = g.StartsWith("left") ? 5f : g.StartsWith("right") ? -5f : 0f, dy = g.StartsWith("top") ? -5f : g.StartsWith("bot") ? 4f : 0f;
			var spot = new GameObject("BossFall Spawn");
			spot.transform.position = Plugin.fight.X != 0f ? new Vector3(Plugin.fight.X, Plugin.fight.Y, gate.transform.position.z) : gate.transform.position + new Vector3(dx, dy, 0f);
			__result = spot.transform;
		}

		// A trigger tracker left over from the title screen throws while Hornet is placed, which would abort
		// her wake-up and leave her without control: ignore that error.
		[HarmonyPatch(typeof(TrackTriggerObjects), "OnHeroInPosition"), HarmonyFinalizer]
		static Exception Tracker(Exception __exception) => Plugin.Active ? null : __exception;

		// Hornet dies for real (not a hazard respawn, not a non-lethal knock-out): the fight is lost. Caught at the start
		// of HeroController.Die, which can throw before it reaches GameManager.PlayerDead (seen without graphics).
		[HarmonyPatch(typeof(HeroController), "Die"), HarmonyPrefix]
		static void Dying(bool nonLethal) { if (Plugin.Active && !nonLethal) Plugin.inst.Report(false); }

		// Hornet died: the fight is lost.
		[HarmonyPatch(typeof(GameManager), "PlayerDead"), HarmonyPrefix]
		static void Dead() { if (Plugin.Active) Plugin.inst.Report(false); }
	}
}
