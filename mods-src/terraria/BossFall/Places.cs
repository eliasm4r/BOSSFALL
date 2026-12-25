using System.Collections.Generic;
using Microsoft.Xna.Framework;
using Terraria;
using Terraria.ID;

namespace BossFall
{
	// Finds a standing spot (tile coords of the feet) in the biome a boss needs, so it neither flees nor enrages.
	public static class Places
	{
		static bool Solid(int x, int y) { var t = Framing.GetTileSafely(x, y); return t.HasTile && Main.tileSolid[t.TileType] && !Main.tileSolidTop[t.TileType]; }
		static bool Free(int x, int y) { var t = Framing.GetTileSafely(x, y); return (!t.HasTile || !Main.tileSolid[t.TileType]) && t.LiquidAmount == 0; }

		// Room for the player (2 wide, 3 tall) with solid ground under it.
		static bool Standable(int x, int y) =>
			Solid(x, y + 1) && Solid(x + 1, y + 1) && Free(x, y) && Free(x + 1, y) && Free(x, y - 1) && Free(x + 1, y - 1) && Free(x, y - 2) && Free(x + 1, y - 2);

		static int SurfaceY(int x)
		{
			for (int y = 40; y < Main.worldSurface + 60; y++) if (Solid(x, y) || Framing.GetTileSafely(x, y).LiquidAmount > 0) return y - 1;
			return (int)Main.worldSurface;
		}

		static Point? SurfaceWhere(params int[] tiles)
		{
			var set = new HashSet<int>(tiles);
			var found = new List<Point>();
			for (int x = 200; x < Main.maxTilesX - 200; x += 3) {
				int y = SurfaceY(x);
				if (set.Contains(Framing.GetTileSafely(x, y + 1).TileType) && Standable(x, y)) found.Add(new Point(x, y));
			}
			return found.Count > 0 ? found[found.Count / 2] : null;
		}

		static Point? Scan(int y0, int y1, System.Func<int, int, bool> ok)
		{
			var found = new List<Point>();
			for (int x = 100; x < Main.maxTilesX - 100; x += 4)
				for (int y = y0; y < y1; y += 2)
					if (Standable(x, y) && ok(x, y)) found.Add(new Point(x, y));
			return found.Count > 0 ? found[Main.rand.Next(found.Count)] : null;
		}

		// The most jungle-like of 400 random places to dig Plantera's room in.
		static Point? JungleHeart()
		{
			Point? best = null; int score = -1;
			for (int i = 0; i < 400; i++) {
				var p = new Point(Main.rand.Next(200, Main.maxTilesX - 200), Main.rand.Next((int)Main.rockLayer + 90, Main.maxTilesY - 220));
				int s = Arena.JungleScore(p);
				if (s > score) { score = s; best = p; }
			}
			return best;
		}

		// Golem's room is the one with the Lihzahrd altar: a random temple tile was often the entrance.
		static Point? NearAltar()
		{
			for (int x = 100; x < Main.maxTilesX - 100; x++)
				for (int y = (int)Main.rockLayer; y < Main.maxTilesY - 200; y++) {
					if (Framing.GetTileSafely(x, y).TileType != TileID.LihzahrdAltar || !Framing.GetTileSafely(x, y).HasTile) continue;
					for (int d = 4; d < 30; d++)
						for (int dy = -6; dy <= 6; dy++)
							foreach (int sx in new[] { x - d, x + d })
								if (Standable(sx, y + dy) && Framing.GetTileSafely(sx, y + dy).WallType == WallID.LihzahrdBrickUnsafe) return new Point(sx, y + dy);
					return null;
				}
			return null;
		}

		public static Point? Find(Place p)
		{
			Point? r = p switch {
				Place.Corruption => SurfaceWhere(TileID.CorruptGrass, TileID.Ebonstone, TileID.Ebonsand),
				Place.Crimson => SurfaceWhere(TileID.CrimsonGrass, TileID.Crimstone, TileID.Crimsand),
				Place.Jungle => SurfaceWhere(TileID.JungleGrass, TileID.Mud),
				Place.Hallow => SurfaceWhere(TileID.HallowedGrass, TileID.Pearlstone, TileID.Pearlsand),
				Place.UndergroundJungle => JungleHeart(),
				Place.Temple => NearAltar() ?? Scan((int)Main.rockLayer, Main.maxTilesY - 200,
					(x, y) => Framing.GetTileSafely(x, y).WallType == WallID.LihzahrdBrickUnsafe),
				Place.Underworld => new Point(400, Main.maxTilesY - 130), // the wall comes from the near edge: most of the world to run
				Place.Ocean => new Point(210, SurfaceY(210)),
				_ => null,
			};
			if (r == null && p != Place.Surface) BossFall.Log("no spot for " + p + ", staying at spawn");
			return r ?? new Point(Main.spawnTileX, SurfaceY(Main.spawnTileX));
		}
	}
}
