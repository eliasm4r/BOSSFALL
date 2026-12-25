using System;
using System.Collections.Generic;
using System.Linq;
using Terraria;
using Terraria.ID;

namespace BossFall
{
	public enum Place { Surface, Corruption, Crimson, Jungle, UndergroundJungle, Underworld, Temple, Ocean, Hallow }

	public class Fight
	{
		public string Name;
		public int Stage;          // gear tier, see Gear
		public int Evil;           // template world: 0 corruption, 1 crimson
		public bool Hardmode;
		public Place Place;
		public int[] Parts;        // NPC types that belong to the boss (for the self-test kill)
		public Action<Player> Spawn;
		public Func<bool> Downed;  // vanilla "boss defeated" flag

		public bool IsPart(NPC n) => Parts.Contains(n.type);
	}

	public static class Fights
	{
		static void On(Player p, int type) => NPC.SpawnOnPlayer(p.whoAmI, type);
		// Bosses whose vanilla spawn isn't "on the player" (Golem: altar, Duke: fishing bobber), or that flee when it lands too far (Skeletron, 2000 px): placed next to them.
		static void Near(Player p, int type, int dx, int dy) => NPC.NewNPC(NPC.GetBossSpawnSource(p.whoAmI), (int)p.Center.X + dx, (int)p.Center.Y + dy, type);

		// Names must match src/bosses.json (Terraria).
		public static readonly Dictionary<string, Fight> All = new[] {
			new Fight { Name = "Eye of Cthulhu", Stage = 0, Place = Place.Surface,
				Parts = new int[] { NPCID.EyeofCthulhu }, Spawn = p => On(p, NPCID.EyeofCthulhu), Downed = () => NPC.downedBoss1 },
			new Fight { Name = "Eater of Worlds", Stage = 1, Place = Place.Corruption,
				Parts = new int[] { NPCID.EaterofWorldsHead, NPCID.EaterofWorldsBody, NPCID.EaterofWorldsTail },
				Spawn = p => On(p, NPCID.EaterofWorldsHead), Downed = () => NPC.downedBoss2 },
			new Fight { Name = "Brain of Cthulhu", Stage = 1, Evil = 1, Place = Place.Crimson,
				Parts = new int[] { NPCID.BrainofCthulhu, NPCID.Creeper }, Spawn = p => On(p, NPCID.BrainofCthulhu), Downed = () => NPC.downedBoss2 },
			new Fight { Name = "Queen Bee", Stage = 1, Place = Place.Jungle,
				Parts = new int[] { NPCID.QueenBee }, Spawn = p => On(p, NPCID.QueenBee), Downed = () => NPC.downedQueenBee },
			new Fight { Name = "Skeletron", Stage = 2, Place = Place.Surface,
				Parts = new int[] { NPCID.SkeletronHead, NPCID.SkeletronHand }, Spawn = p => Near(p, NPCID.SkeletronHead, 700, -400), Downed = () => NPC.downedBoss3 },
			new Fight { Name = "Wall of Flesh", Stage = 3, Place = Place.Underworld,
				Parts = new int[] { NPCID.WallofFlesh, NPCID.WallofFleshEye }, Spawn = p => NPC.SpawnWOF(p.Center), Downed = () => Main.hardMode },
			new Fight { Name = "The Twins", Stage = 4, Hardmode = true, Place = Place.Surface,
				Parts = new int[] { NPCID.Retinazer, NPCID.Spazmatism },
				Spawn = p => { On(p, NPCID.Retinazer); On(p, NPCID.Spazmatism); }, Downed = () => NPC.downedMechBoss2 },
			new Fight { Name = "The Destroyer", Stage = 4, Hardmode = true, Place = Place.Surface,
				Parts = new int[] { NPCID.TheDestroyer, NPCID.TheDestroyerBody, NPCID.TheDestroyerTail },
				Spawn = p => On(p, NPCID.TheDestroyer), Downed = () => NPC.downedMechBoss1 },
			new Fight { Name = "Skeletron Prime", Stage = 4, Hardmode = true, Place = Place.Surface,
				Parts = new int[] { NPCID.SkeletronPrime, NPCID.PrimeCannon, NPCID.PrimeSaw, NPCID.PrimeVice, NPCID.PrimeLaser },
				Spawn = p => On(p, NPCID.SkeletronPrime), Downed = () => NPC.downedMechBoss3 },
			new Fight { Name = "Plantera", Stage = 5, Hardmode = true, Place = Place.UndergroundJungle,
				Parts = new int[] { NPCID.Plantera }, Spawn = p => Near(p, NPCID.Plantera, 600, -300), Downed = () => NPC.downedPlantBoss },
			new Fight { Name = "Golem", Stage = 6, Hardmode = true, Place = Place.Temple,
				Parts = new int[] { NPCID.Golem, NPCID.GolemHead, NPCID.GolemFistLeft, NPCID.GolemFistRight, NPCID.GolemHeadFree },
				Spawn = p => Near(p, NPCID.Golem, 400, -40), Downed = () => NPC.downedGolemBoss },
			new Fight { Name = "Duke Fishron", Stage = 6, Hardmode = true, Place = Place.Ocean,
				Parts = new int[] { NPCID.DukeFishron }, Spawn = p => Near(p, NPCID.DukeFishron, 500, -150), Downed = () => NPC.downedFishron },
			new Fight { Name = "Empress of Light", Stage = 6, Hardmode = true, Place = Place.Hallow,
				Parts = new int[] { NPCID.HallowBoss }, Spawn = p => On(p, NPCID.HallowBoss), Downed = () => NPC.downedEmpressOfLight },
			new Fight { Name = "Lunatic Cultist", Stage = 7, Hardmode = true, Place = Place.Surface,
				Parts = new int[] { NPCID.CultistBoss }, Spawn = p => On(p, NPCID.CultistBoss), Downed = () => NPC.downedAncientCultist },
			new Fight { Name = "Moon Lord", Stage = 8, Hardmode = true, Place = Place.Surface,
				Parts = new int[] { NPCID.MoonLordCore, NPCID.MoonLordHead, NPCID.MoonLordHand },
				Spawn = p => On(p, NPCID.MoonLordCore), Downed = () => NPC.downedMoonlord },
		}.ToDictionary(f => f.Name);
	}
}
