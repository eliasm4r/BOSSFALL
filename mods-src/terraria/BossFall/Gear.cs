using System.Collections.Generic;
using System.Linq;
using Terraria;
using Terraria.ID;
using Terraria.Utilities;

namespace BossFall
{
	// Random loadout balanced for the boss: what a well equipped player has by then.
	// Stage: 0 Eye, 1 Eater/Brain/Queen Bee, 2 Skeletron, 3 Wall of Flesh, 4 mechs, 5 Plantera,
	// 6 Golem/Fishron/Empress, 7 Cultist, 8 Moon Lord.
	public static class Gear
	{
		enum Cls { Melee, Ranged, Magic, Summon }

		class Tier
		{
			public int Life, Mana, Acc, Potion, Potions;
			public Dictionary<Cls, int[]> Weapons;
			public Dictionary<Cls, int[][]> Armor;   // sets: head, body, legs
			public int[] Accessories, Wings = new int[0];
			public Dictionary<Cls, int[]> Ammo = new();
		}

		static int[] A(params int[] ids) => ids;
		static int[][] S(params int[][] sets) => sets;

		static readonly int[] PreHmAcc = A(ItemID.HermesBoots, ItemID.CloudinaBottle, ItemID.BandofRegeneration, ItemID.ShinyRedBalloon, ItemID.Aglet, ItemID.AnkletoftheWind, ItemID.LuckyHorseshoe, ItemID.FeralClaws);
		static readonly int[] HmAcc = A(ItemID.CobaltShield, ItemID.ObsidianHorseshoe, ItemID.FeralClaws, ItemID.CrossNecklace, ItemID.StarCloak, ItemID.FrozenTurtleShell, ItemID.PhilosophersStone, ItemID.BandofRegeneration, ItemID.Aglet, ItemID.AnkletoftheWind, ItemID.HermesBoots);
		static readonly int[] LateAcc = A(ItemID.AnkhShield, ItemID.FireGauntlet, ItemID.StarVeil, ItemID.CharmofMyths, ItemID.FrostsparkBoots, ItemID.MasterNinjaGear, ItemID.CelestialStone, ItemID.CrossNecklace, ItemID.FrozenTurtleShell);

		// Class accessories a player of that class would wear (emblems once the Wall of Flesh drops them).
		static readonly Dictionary<Cls, int[]>[] ClassAcc = {
			new() { [Cls.Melee] = A(ItemID.FeralClaws, ItemID.SharkToothNecklace, ItemID.ObsidianSkull), [Cls.Ranged] = A(ItemID.SharkToothNecklace, ItemID.Aglet),
				[Cls.Magic] = A(ItemID.BandofStarpower, ItemID.NaturesGift, ItemID.ManaFlower), [Cls.Summon] = A(ItemID.FeralClaws, ItemID.Aglet) },
			new() { [Cls.Melee] = A(ItemID.WarriorEmblem, ItemID.TitanGlove, ItemID.FeralClaws, ItemID.SharkToothNecklace), [Cls.Ranged] = A(ItemID.RangerEmblem, ItemID.MagicQuiver, ItemID.SharkToothNecklace),
				[Cls.Magic] = A(ItemID.SorcererEmblem, ItemID.ManaFlower, ItemID.CelestialMagnet, ItemID.BandofStarpower), [Cls.Summon] = A(ItemID.SummonerEmblem, ItemID.HerculesBeetle, ItemID.NecromanticScroll) },
			new() { [Cls.Melee] = A(ItemID.AvengerEmblem, ItemID.WarriorEmblem, ItemID.FireGauntlet, ItemID.BerserkerGlove, ItemID.DestroyerEmblem), [Cls.Ranged] = A(ItemID.AvengerEmblem, ItemID.RangerEmblem, ItemID.SniperScope, ItemID.MagicQuiver, ItemID.DestroyerEmblem),
				[Cls.Magic] = A(ItemID.AvengerEmblem, ItemID.SorcererEmblem, ItemID.ManaCloak, ItemID.CelestialEmblem, ItemID.DestroyerEmblem), [Cls.Summon] = A(ItemID.AvengerEmblem, ItemID.SummonerEmblem, ItemID.PapyrusScarab, ItemID.PygmyNecklace, ItemID.NecromanticScroll) },
		};
		static int ClassAccBand(int stage) => stage < 4 ? 0 : stage < 6 ? 1 : 2;

		static readonly int[] Gold = A(ItemID.GoldHelmet, ItemID.GoldChainmail, ItemID.GoldGreaves);
		static readonly int[] Platinum = A(ItemID.PlatinumHelmet, ItemID.PlatinumChainmail, ItemID.PlatinumGreaves);
		static readonly int[] Silver = A(ItemID.SilverHelmet, ItemID.SilverChainmail, ItemID.SilverGreaves);
		static readonly int[] Tungsten = A(ItemID.TungstenHelmet, ItemID.TungstenChainmail, ItemID.TungstenGreaves);
		static readonly int[] Jungle = A(ItemID.JungleHat, ItemID.JungleShirt, ItemID.JunglePants);
		static readonly int[] Meteor = A(ItemID.MeteorHelmet, ItemID.MeteorSuit, ItemID.MeteorLeggings);
		static readonly int[] Fossil = A(ItemID.FossilHelm, ItemID.FossilShirt, ItemID.FossilPants);
		static readonly int[] Shadow = A(ItemID.ShadowHelmet, ItemID.ShadowScalemail, ItemID.ShadowGreaves);
		static readonly int[] Crimson = A(ItemID.CrimsonHelmet, ItemID.CrimsonScalemail, ItemID.CrimsonGreaves);
		static readonly int[] Bee = A(ItemID.BeeHeadgear, ItemID.BeeBreastplate, ItemID.BeeGreaves);
		static readonly int[] Molten = A(ItemID.MoltenHelmet, ItemID.MoltenBreastplate, ItemID.MoltenGreaves);
		static readonly int[] Necro = A(ItemID.NecroHelmet, ItemID.NecroBreastplate, ItemID.NecroGreaves);
		static readonly int[] Cobalt = A(ItemID.CobaltHelmet, ItemID.CobaltBreastplate, ItemID.CobaltLeggings);
		static readonly int[] Palladium = A(ItemID.PalladiumHelmet, ItemID.PalladiumBreastplate, ItemID.PalladiumLeggings);
		static readonly int[] Mythril = A(ItemID.MythrilHelmet, ItemID.MythrilChainmail, ItemID.MythrilGreaves);
		static readonly int[] Orichalcum = A(ItemID.OrichalcumHelmet, ItemID.OrichalcumBreastplate, ItemID.OrichalcumLeggings);
		static readonly int[] Adamantite = A(ItemID.AdamantiteHelmet, ItemID.AdamantiteBreastplate, ItemID.AdamantiteLeggings);
		static readonly int[] Titanium = A(ItemID.TitaniumHelmet, ItemID.TitaniumBreastplate, ItemID.TitaniumLeggings);
		static readonly int[] MythrilMage = A(ItemID.MythrilHood, ItemID.MythrilChainmail, ItemID.MythrilGreaves);
		static readonly int[] AdamantiteMage = A(ItemID.AdamantiteHeadgear, ItemID.AdamantiteBreastplate, ItemID.AdamantiteLeggings);
		static readonly int[] AdamantiteRanged = A(ItemID.AdamantiteMask, ItemID.AdamantiteBreastplate, ItemID.AdamantiteLeggings);
		static readonly int[] Spider = A(ItemID.SpiderMask, ItemID.SpiderBreastplate, ItemID.SpiderGreaves);
		static readonly int[] Hallowed = A(ItemID.HallowedHelmet, ItemID.HallowedPlateMail, ItemID.HallowedGreaves);
		static readonly int[] HallowedRanged = A(ItemID.HallowedMask, ItemID.HallowedPlateMail, ItemID.HallowedGreaves);
		static readonly int[] HallowedMage = A(ItemID.HallowedHeadgear, ItemID.HallowedPlateMail, ItemID.HallowedGreaves);
		static readonly int[] HallowedSummon = A(ItemID.HallowedHood, ItemID.HallowedPlateMail, ItemID.HallowedGreaves);
		static readonly int[] Chlorophyte = A(ItemID.ChlorophyteHelmet, ItemID.ChlorophytePlateMail, ItemID.ChlorophyteGreaves);
		static readonly int[] Frost = A(ItemID.FrostHelmet, ItemID.FrostBreastplate, ItemID.FrostLeggings);
		static readonly int[] Forbidden = A(ItemID.AncientBattleArmorHat, ItemID.AncientBattleArmorShirt, ItemID.AncientBattleArmorPants);
		static readonly int[] Turtle = A(ItemID.TurtleHelmet, ItemID.TurtleScaleMail, ItemID.TurtleLeggings);
		static readonly int[] Shroomite = A(ItemID.ShroomiteHelmet, ItemID.ShroomiteBreastplate, ItemID.ShroomiteLeggings);
		static readonly int[] Spectre = A(ItemID.SpectreHood, ItemID.SpectreRobe, ItemID.SpectrePants);
		static readonly int[] Spooky = A(ItemID.SpookyHelmet, ItemID.SpookyBreastplate, ItemID.SpookyLeggings);
		static readonly int[] Tiki = A(ItemID.TikiMask, ItemID.TikiShirt, ItemID.TikiPants);
		static readonly int[] Beetle = A(ItemID.BeetleHelmet, ItemID.BeetleScaleMail, ItemID.BeetleLeggings);
		static readonly int[] Solar = A(ItemID.SolarFlareHelmet, ItemID.SolarFlareBreastplate, ItemID.SolarFlareLeggings);
		static readonly int[] Vortex = A(ItemID.VortexHelmet, ItemID.VortexBreastplate, ItemID.VortexLeggings);
		static readonly int[] Nebula = A(ItemID.NebulaHelmet, ItemID.NebulaBreastplate, ItemID.NebulaLeggings);
		static readonly int[] Stardust = A(ItemID.StardustHelmet, ItemID.StardustBreastplate, ItemID.StardustLeggings);

		static readonly Dictionary<Cls, int[]> EarlyAmmo = new() { [Cls.Ranged] = A(ItemID.FlamingArrow, ItemID.MusketBall) };
		static readonly Dictionary<Cls, int[]> HmAmmo = new() { [Cls.Ranged] = A(ItemID.JestersArrow, ItemID.MusketBall, ItemID.PoisonDart) };
		static readonly Dictionary<Cls, int[]> LateAmmo = new() { [Cls.Ranged] = A(ItemID.ChlorophyteArrow, ItemID.ChlorophyteBullet, ItemID.CursedDart, ItemID.StyngerBolt) };

		static readonly Tier[] Tiers = {
			new Tier { // 0: Eye of Cthulhu
				Life = 200, Mana = 60, Acc = 2, Potion = ItemID.HealingPotion, Potions = 10, Accessories = PreHmAcc, Ammo = EarlyAmmo,
				Weapons = new() {
					[Cls.Melee] = A(ItemID.GoldBroadsword, ItemID.PlatinumBroadsword, ItemID.EnchantedBoomerang, ItemID.Trident),
					[Cls.Ranged] = A(ItemID.GoldBow, ItemID.PlatinumBow, ItemID.FlintlockPistol),
					[Cls.Magic] = A(ItemID.SapphireStaff, ItemID.RubyStaff),
					[Cls.Summon] = A(ItemID.SlimeStaff, ItemID.BabyBirdStaff) },
				Armor = new() { [Cls.Melee] = S(Gold, Platinum), [Cls.Ranged] = S(Gold, Platinum),
					[Cls.Magic] = S(Gold, Platinum), [Cls.Summon] = S(Gold, Platinum) } },
			new Tier { // 1: Eater of Worlds, Brain of Cthulhu, Queen Bee
				Life = 260, Mana = 100, Acc = 3, Potion = ItemID.HealingPotion, Potions = 15, Accessories = PreHmAcc, Ammo = EarlyAmmo,
				Weapons = new() {
					[Cls.Melee] = A(ItemID.Starfury, ItemID.BladeofGrass, ItemID.Trimarang),
					[Cls.Ranged] = A(ItemID.Minishark, ItemID.Musket, ItemID.TheUndertaker),
					[Cls.Magic] = A(ItemID.Vilethorn, ItemID.MagicMissile, ItemID.CrimsonRod, ItemID.DiamondStaff),
					[Cls.Summon] = A(ItemID.SlimeStaff, ItemID.BabyBirdStaff, ItemID.VampireFrogStaff) },
				Armor = new() { [Cls.Melee] = S(Gold, Platinum, Fossil), [Cls.Ranged] = S(Gold, Platinum, Fossil),
					[Cls.Magic] = S(Gold, Platinum, Jungle), [Cls.Summon] = S(Gold, Platinum, Fossil) } },
			new Tier { // 2: Skeletron
				Life = 300, Mana = 120, Acc = 3, Potion = ItemID.HealingPotion, Potions = 10, Accessories = PreHmAcc, Ammo = EarlyAmmo,
				Weapons = new() {
					[Cls.Melee] = A(ItemID.LightsBane, ItemID.BloodButcherer, ItemID.Starfury, ItemID.BladeofGrass, ItemID.TheRottedFork, ItemID.BallOHurt),
					[Cls.Ranged] = A(ItemID.Minishark, ItemID.Musket, ItemID.BeesKnees, ItemID.DemonBow),
					[Cls.Magic] = A(ItemID.Vilethorn, ItemID.MagicMissile, ItemID.CrimsonRod, ItemID.AquaScepter, ItemID.BeeGun),
					[Cls.Summon] = A(ItemID.HornetStaff, ItemID.VampireFrogStaff) },
				Armor = new() { [Cls.Melee] = S(Shadow, Crimson, Meteor), [Cls.Ranged] = S(Shadow, Crimson, Fossil),
					[Cls.Magic] = S(Jungle, Meteor), [Cls.Summon] = S(Bee, Fossil) } },
			new Tier { // 3: Wall of Flesh
				Life = 400, Mana = 160, Acc = 4, Potion = ItemID.HealingPotion, Potions = 15, Accessories = PreHmAcc, Ammo = EarlyAmmo,
				Weapons = new() {
					[Cls.Melee] = A(ItemID.NightsEdge, ItemID.Muramasa, ItemID.FieryGreatsword, ItemID.Sunfury),
					[Cls.Ranged] = A(ItemID.PhoenixBlaster, ItemID.MoltenFury, ItemID.Minishark, ItemID.BeesKnees),
					[Cls.Magic] = A(ItemID.WaterBolt, ItemID.Flamelash, ItemID.DemonScythe, ItemID.BeeGun),
					[Cls.Summon] = A(ItemID.ImpStaff, ItemID.HornetStaff) },
				Armor = new() { [Cls.Melee] = S(Molten), [Cls.Ranged] = S(Necro, Molten),
					[Cls.Magic] = S(Jungle, Meteor), [Cls.Summon] = S(Bee) } },
			new Tier { // 4: mechanical bosses
				Life = 400, Mana = 200, Acc = 4, Potion = ItemID.GreaterHealingPotion, Potions = 15, Accessories = HmAcc, Ammo = HmAmmo,
				Wings = A(ItemID.AngelWings, ItemID.DemonWings, ItemID.FairyWings),
				Weapons = new() {
					[Cls.Melee] = A(ItemID.MythrilSword, ItemID.OrichalcumSword, ItemID.AdamantiteSword, ItemID.TitaniumSword, ItemID.DaoofPow),
					[Cls.Ranged] = A(ItemID.ClockworkAssaultRifle, ItemID.DartRifle, ItemID.OnyxBlaster, ItemID.AdamantiteRepeater, ItemID.Shotgun),
					[Cls.Magic] = A(ItemID.CrystalStorm, ItemID.CursedFlames, ItemID.GoldenShower, ItemID.MeteorStaff, ItemID.FrostStaff),
					[Cls.Summon] = A(ItemID.SpiderStaff, ItemID.PirateStaff, ItemID.SanguineStaff) },
				Armor = new() { [Cls.Melee] = S(Mythril, Orichalcum, Adamantite, Titanium),
					[Cls.Ranged] = S(AdamantiteRanged, Titanium), [Cls.Magic] = S(MythrilMage, AdamantiteMage), [Cls.Summon] = S(Spider) } },
			new Tier { // 5: Plantera
				Life = 460, Mana = 200, Acc = 5, Potion = ItemID.GreaterHealingPotion, Potions = 15, Accessories = HmAcc, Ammo = HmAmmo,
				Wings = A(ItemID.AngelWings, ItemID.DemonWings, ItemID.FlameWings, ItemID.FrozenWings, ItemID.ButterflyWings),
				Weapons = new() {
					[Cls.Melee] = A(ItemID.Excalibur, ItemID.TrueNightsEdge, ItemID.TrueExcalibur, ItemID.DeathSickle, ItemID.Gungnir, ItemID.ChlorophytePartisan),
					[Cls.Ranged] = A(ItemID.Megashark, ItemID.HallowedRepeater, ItemID.ChlorophyteShotbow),
					[Cls.Magic] = A(ItemID.RainbowRod, ItemID.MagicalHarp, ItemID.NimbusRod, ItemID.GoldenShower),
					[Cls.Summon] = A(ItemID.OpticStaff, ItemID.SanguineStaff) },
				Armor = new() { [Cls.Melee] = S(Hallowed, Chlorophyte, Frost), [Cls.Ranged] = S(HallowedRanged, Frost),
					[Cls.Magic] = S(HallowedMage, Forbidden), [Cls.Summon] = S(HallowedSummon) } },
			new Tier { // 6: Golem, Duke Fishron, Empress of Light
				Life = 500, Mana = 200, Acc = 5, Potion = ItemID.GreaterHealingPotion, Potions = 20, Accessories = LateAcc, Ammo = LateAmmo,
				Wings = A(ItemID.BatWings, ItemID.SpookyWings, ItemID.TatteredFairyWings, ItemID.FrozenWings, ItemID.BeeWings),
				Weapons = new() {
					[Cls.Melee] = A(ItemID.TheHorsemansBlade, ItemID.Keybrand, ItemID.PaladinsHammer, ItemID.Seedler, ItemID.TerraBlade),
					[Cls.Ranged] = A(ItemID.VenusMagnum, ItemID.SniperRifle, ItemID.TacticalShotgun, ItemID.Stynger),
					[Cls.Magic] = A(ItemID.ShadowbeamStaff, ItemID.SpectreStaff, ItemID.InfernoFork, ItemID.BatScepter, ItemID.MagnetSphere),
					[Cls.Summon] = A(ItemID.RavenStaff, ItemID.StaffoftheFrostHydra, ItemID.DeadlySphereStaff) },
				Armor = new() { [Cls.Melee] = S(Turtle, Chlorophyte), [Cls.Ranged] = S(Shroomite, Chlorophyte),
					[Cls.Magic] = S(Spectre), [Cls.Summon] = S(Spooky, Tiki) } },
			new Tier { // 7: Lunatic Cultist
				Life = 500, Mana = 200, Acc = 5, Potion = ItemID.GreaterHealingPotion, Potions = 20, Accessories = LateAcc, Ammo = LateAmmo,
				Wings = A(ItemID.BeetleWings, ItemID.SpookyWings, ItemID.TatteredFairyWings, ItemID.FishronWings, ItemID.SteampunkWings),
				Weapons = new() {
					[Cls.Melee] = A(ItemID.TerraBlade, ItemID.InfluxWaver, ItemID.TheEyeOfCthulhu, ItemID.Flairon),
					[Cls.Ranged] = A(ItemID.ChainGun, ItemID.Xenopopper, ItemID.Tsunami, ItemID.ElectrosphereLauncher),
					[Cls.Magic] = A(ItemID.LaserMachinegun, ItemID.ChargedBlasterCannon, ItemID.RazorbladeTyphoon, ItemID.BlizzardStaff),
					[Cls.Summon] = A(ItemID.XenoStaff, ItemID.TempestStaff, ItemID.StaffoftheFrostHydra) },
				Armor = new() { [Cls.Melee] = S(Beetle, Turtle), [Cls.Ranged] = S(Shroomite),
					[Cls.Magic] = S(Spectre), [Cls.Summon] = S(Spooky, Tiki) } },
			new Tier { // 8: Moon Lord
				Life = 500, Mana = 200, Acc = 5, Potion = ItemID.SuperHealingPotion, Potions = 20, Accessories = LateAcc, Ammo = LateAmmo,
				Wings = A(ItemID.WingsSolar, ItemID.WingsVortex, ItemID.WingsNebula, ItemID.WingsStardust),
				Weapons = new() {
					[Cls.Melee] = A(ItemID.DayBreak, ItemID.SolarEruption),
					[Cls.Ranged] = A(ItemID.Phantasm, ItemID.VortexBeater),
					[Cls.Magic] = A(ItemID.NebulaArcanum, ItemID.NebulaBlaze),
					[Cls.Summon] = A(ItemID.StardustCellStaff, ItemID.StardustDragonStaff) },
				Armor = new() { [Cls.Melee] = S(Solar), [Cls.Ranged] = S(Vortex), [Cls.Magic] = S(Nebula), [Cls.Summon] = S(Stardust) } },
		};

		// Grappling hooks a player could have at each stage (one is given half the time).
		static readonly int[][] Hooks = {
			A(ItemID.GrapplingHook, ItemID.AmethystHook, ItemID.TopazHook),
			A(ItemID.GrapplingHook, ItemID.SapphireHook, ItemID.EmeraldHook, ItemID.RubyHook),
			A(ItemID.RubyHook, ItemID.DiamondHook, ItemID.AmberHook, ItemID.WebSlinger),
			A(ItemID.DiamondHook, ItemID.WebSlinger, ItemID.SquirrelHook),
			A(ItemID.DualHook, ItemID.IlluminantHook, ItemID.WormHook, ItemID.TendonHook),
			A(ItemID.DualHook, ItemID.IlluminantHook, ItemID.QueenSlimeHook),
			A(ItemID.ThornHook, ItemID.AntiGravityHook, ItemID.SpookyHook, ItemID.ChristmasHook),
			A(ItemID.AntiGravityHook, ItemID.SpookyHook, ItemID.ChristmasHook, ItemID.ThornHook),
			A(ItemID.LunarHook),
		};

		static Item Make(int type, int stack = 1, bool prefix = false)
		{
			var it = new Item();
			it.SetDefaults(type);
			it.stack = stack;
			// random modifier, never a bad one (those lower the price)
			for (int i = 0; prefix && i < 30; i++) { it.SetDefaults(type); int plain = it.value; it.Prefix(-1); if (it.value > plain) break; }
			return it;
		}

		// Every build has a double jump, in the extra accessory slot of Expert when the others are taken (user's rule).
		static readonly int[] EarlyJump = A(ItemID.CloudinaBottle, ItemID.BlizzardinaBottle, ItemID.SandstorminaBottle);
		static readonly int[] LateJump = A(ItemID.CloudinaBalloon, ItemID.BlizzardinaBalloon, ItemID.SandstorminaBalloon);

		public static void Give(Player p, Fight f, UnifiedRandom rand)
		{
			var t = Tiers[f.Stage];
			var cls = (Cls)rand.Next(4);
			var used = new HashSet<int>();
			int Pick(int[] from) { var left = from.Where(i => !used.Contains(i)).ToArray(); int v = left[rand.Next(left.Length)]; used.Add(v); return v; }

			for (int i = 0; i < p.inventory.Length; i++) p.inventory[i] = new Item();
			for (int i = 0; i < p.armor.Length; i++) p.armor[i] = new Item();

			int slot = 0;
			// 3 weapons of the drawn class (topped up from the others if it has fewer), plus 1 or 2 of other classes (user's rule).
			var others = t.Weapons.Where(kv => kv.Key != cls).SelectMany(kv => kv.Value).ToArray();
			int weapons = 3 + 1 + rand.Next(2);
			for (int w = 0; w < weapons; w++) {
				var pool = w < 3 && t.Weapons[cls].Any(i => !used.Contains(i)) ? t.Weapons[cls] : others;
				p.inventory[slot++] = Make(Pick(pool), 1, true);
			}
			// Ammo whenever one of the weapons shoots some, mana potions whenever one uses mana.
			bool needsAmmo = false, needsMana = false;
			for (int i = 0; i < weapons; i++) { needsAmmo |= p.inventory[i].useAmmo > 0; needsMana |= p.inventory[i].mana > 0; }
			if (needsAmmo && t.Ammo.TryGetValue(Cls.Ranged, out var ammo)) for (int i = 0; i < ammo.Length; i++) p.inventory[54 + i] = Make(ammo[i], 999);
			p.inventory[slot++] = Make(t.Potion, t.Potions);
			if (needsMana) p.inventory[slot++] = Make(f.Stage >= 4 ? ItemID.GreaterManaPotion : ItemID.ManaPotion, cls == Cls.Magic ? 99 : 40);
			p.inventory[slot++] = Make(ItemID.IronskinPotion, 3);
			p.inventory[slot++] = Make(ItemID.RegenerationPotion, 3);
			p.inventory[slot++] = Make(ItemID.SwiftnessPotion, 3);
			p.inventory[slot++] = Make(ItemID.EndurancePotion, 3);
			p.inventory[slot++] = Make(ItemID.WrathPotion, 3);
			if (f.Stage >= 4) p.inventory[slot++] = Make(ItemID.LifeforcePotion, 3);
			if (f.Place == Place.Underworld) p.inventory[slot++] = Make(ItemID.ObsidianSkinPotion, 3);

			var set = t.Armor[cls][rand.Next(t.Armor[cls].Length)];
			for (int i = 0; i < 3; i++) p.armor[i] = Make(set[i]);
			int acc = 3;
			// Every build: Shield of Cthulhu and at least Hermes Boots (Frostspark late) (user's rule). Then class accessories, then any.
			p.armor[acc++] = Make(ItemID.EoCShield, 1, true);
			int boots = f.Stage >= 6 ? ItemID.FrostsparkBoots : ItemID.HermesBoots;
			used.UnionWith(new int[] { ItemID.HermesBoots, ItemID.FrostsparkBoots, ItemID.EoCShield, ItemID.CobaltShield, ItemID.AnkhShield, ItemID.CloudinaBottle });
			p.armor[acc++] = Make(boots, 1, true);
			int end = System.Math.Min(8, acc + t.Acc); // the tier's accessory count on top of shield and boots
			if (t.Wings.Length > 0 && acc < end) p.armor[acc++] = Make(Pick(t.Wings), 1, true);
			var mine = ClassAcc[ClassAccBand(f.Stage)][cls];
			for (int i = 0; i < 2 && acc < end; i++) p.armor[acc++] = Make(Pick(mine), 1, true);
			while (acc < end && t.Accessories.Any(i => !used.Contains(i))) p.armor[acc++] = Make(Pick(t.Accessories), 1, true);

			var jump = f.Stage >= 4 ? LateJump : EarlyJump;
			p.extraAccessory = acc == 8;
			p.armor[acc++] = Make(jump[rand.Next(jump.Length)], 1, true);

			// Max life / mana are rebuilt every tick from the crystals and fruits "eaten".
			p.ConsumedLifeCrystals = (System.Math.Min(t.Life, 400) - 100) / 20;
			p.ConsumedLifeFruit = System.Math.Max(0, t.Life - 400) / 5;
			p.ConsumedManaCrystals = (t.Mana - 20) / 20;
			p.statLifeMax = t.Life; p.statLife = t.Life;
			p.statManaMax = t.Mana; p.statMana = t.Mana;
			// miscEquips[4] is the grappling hook slot.
			p.miscEquips[4] = rand.NextBool(2) ? Make(Hooks[f.Stage][rand.Next(Hooks[f.Stage].Length)]) : new Item();
			BossFall.Log($"gear: {cls}, {weapons} weapons {string.Join(",", p.inventory.Take(weapons).Select(i => i.type))}, mana {needsMana}, armor {set[0]}, acc {string.Join(",", p.armor.Skip(3).Take(6).Select(i => i.type))}, life {t.Life}, hook {p.miscEquips[4].type}");
		}
	}
}
