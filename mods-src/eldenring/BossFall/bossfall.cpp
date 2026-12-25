// BOSSFALL for Elden Ring: a DLL loaded by Mod Engine 2 (offline, without Easy Anti-Cheat).
// The app writes request.txt next to this DLL, one command per line:
//   until <unix seconds>     the request expires (a normal launch stays normal)
//   flag <id> <0|1>          event flags to set once in game (respawns the boss, opens the way)
//   char <level> <flask +N> <charges>  character level and flasks set for that point of the game
//   weapon <id> <qty> <lvl>  candidate weapons: the first 2 whose stat requirements the character meets
//   item <id> <qty> <lvl>    items to give (weapons: lvl on the +25 scale, somber weapons converted)
//   warp <grace id>          site of grace to travel to, in front of the boss
//   door <map> <x> <y> <z>  where to stand after the travel (coordinates of the map files): in front of the boss's fog door
//   done <flag id>           the boss "defeated" flag: set => {"done": boss}
//   boss <name>              boss name, echoed in result.json
//   autotest <win|lose>      self-test: sets the boss "defeated" flag / the player's HP to 0 after the travel
// Saves: the game is pointed to ER0000.bf2 instead of ER0000.sl2 (the app makes that copy before launch),
// so the player's real save is never written. Log: bossfall.log next to the DLL.
#include <windows.h>
#pragma comment(lib, "user32.lib")
#include "../../shared/no_achievements.h"
#include <cstdint>
#include <cstdio>
#include <cmath>
#include <cstring>
#include <string>
#include <vector>
#include <algorithm>
#include <fstream>
#include <sstream>
#include <ctime>

static std::string g_dir;
static bool g_redirected; // never touch anything when the real save could be the one in use
static FILE* g_log;

static void Log(const char* fmt, ...) {
	if (!g_log) return;
	va_list a; va_start(a, fmt);
	SYSTEMTIME t; GetLocalTime(&t);
	fprintf(g_log, "[%02d:%02d:%02d] ", t.wHour, t.wMinute, t.wSecond);
	vfprintf(g_log, fmt, a); fputc('\n', g_log); fflush(g_log);
	va_end(a);
}

// ---------- module sections and pattern scan ----------
struct Region { uint8_t* lo; uint8_t* hi; bool has(const void* p) const { return (uint8_t*)p >= lo && (uint8_t*)p < hi; } };

static Region Section(const char* name) {
	auto base = (uint8_t*)GetModuleHandleA(nullptr);
	auto nt = (IMAGE_NT_HEADERS*)(base + ((IMAGE_DOS_HEADER*)base)->e_lfanew);
	auto s = IMAGE_FIRST_SECTION(nt);
	for (int i = 0; i < nt->FileHeader.NumberOfSections; i++, s++)
		if (!strncmp((char*)s->Name, name, 8)) return { base + s->VirtualAddress, base + s->VirtualAddress + s->Misc.VirtualSize };
	return { nullptr, nullptr };
}

// "48 8B ?? ..." -> bytes + mask
static std::vector<int> Pattern(const char* p) {
	std::vector<int> out;
	for (std::istringstream in(p); ; ) {
		std::string tok; if (!(in >> tok)) break;
		for (size_t i = 0; i + 1 < tok.size() + 1; i += 2) { // "????????" counts as several wildcards
			std::string b = tok.substr(i, 2);
			out.push_back(b[0] == '?' ? -1 : (int)strtol(b.c_str(), nullptr, 16));
		}
	}
	return out;
}

static std::vector<uint8_t*> ScanAll(const Region& r, const char* pat, size_t max = 0x4000) {
	auto p = Pattern(pat);
	std::vector<uint8_t*> hits;
	for (uint8_t* a = r.lo; a + p.size() <= r.hi; a++) {
		size_t i = 0;
		while (i < p.size() && (p[i] < 0 || a[i] == p[i])) i++;
		if (i == p.size()) { hits.push_back(a); if (hits.size() >= max) break; }
	}
	return hits;
}

static uint8_t* ScanOne(const char* pat) {
	auto h = ScanAll(Section(".text"), pat, 2);
	if (h.size() != 1) { Log("pattern %s: %zu matches", pat, h.size()); return nullptr; }
	return h[0];
}

static uint8_t* Rel(uint8_t* insn, int dispAt, int len) { return insn + len + *(int32_t*)(insn + dispAt); }

// ---------- game singletons: found through the game's own "uninitialised singleton" checks ----------
struct Singleton { std::string name; void** addr; };
static std::vector<Singleton> g_singletons;

static void FindSingletons() {
	Region text = Section(".text"), data = Section(".data"), rdata = Section(".rdata");
	auto hits = ScanAll(text, "48 8b ?? ?? ?? ?? ?? 48 85 ?? 75 2e 48 8d 0d ?? ?? ?? ?? e8 ?? ?? ?? ?? 4c 8b c8 4c 8d 05 ?? ?? ?? ?? ba ?? ?? 00 00 48 8d 0d ?? ?? ?? ?? e8");
	for (auto c : hits) {
		auto addr = Rel(c, 3, 7), meta = Rel(c, 15, 19), nameFn = Rel(c, 20, 24);
		auto file = (const char*)Rel(c, 42, 46);
		if (!data.has(addr) || !data.has(meta) || !text.has(nameFn) || !rdata.has(file)) continue;
		size_t n = strnlen(file, 256);
		if (n < 14 || n == 256 || strcmp(file + n - 14, "FD4Singleton.h")) continue;
		auto name = ((const char* (*)(void*))nameFn)(meta);
		if (!name) continue;
		const char* simple = strrchr(name, ':'); simple = simple ? simple + 1 : name;
		bool dup = false;
		for (auto& s : g_singletons) if (s.addr == (void**)addr) dup = true;
		if (!dup) g_singletons.push_back({ simple, (void**)addr });
	}
	Log("%zu singletons", g_singletons.size());
}

static void* Get(const char* name) {
	for (auto& s : g_singletons) if (s.name == name) return *s.addr;
	return nullptr;
}

template <class T> static T Rd(const void* p, size_t off) { return p ? *(T*)((uint8_t*)p + off) : T{}; }

// ---------- saves: ER0000.sl2 -> ER0000.bf2 ----------
static bool RedirectSaves() {
	int patched = 0;
	for (const char* sec : { ".rdata", ".data" }) {
		Region r = Section(sec);
		for (uint8_t* a = r.lo; a + 8 <= r.hi; a += 2) {
			if (memcmp(a, L".sl2", 8)) continue;
			DWORD old; VirtualProtect(a, 8, PAGE_READWRITE, &old);
			memcpy(a, L".bf2", 8);
			VirtualProtect(a, 8, old, &old);
			patched++;
		}
	}
	Log("save redirect: %d string(s) patched", patched);
	return patched > 0;
}

// ---------- event flags ----------
static uint8_t* FlagByte(uint32_t id, uint8_t& bit) {
	auto vm = Get("CSEventFlagMan"); if (!vm) vm = Get("CSFD4VirtualMemoryFlag");
	if (!vm) return nullptr;
	uint32_t mod = Rd<uint32_t>(vm, 0x1C); if (!mod) return nullptr;
	uint32_t block = id / mod, index = id % mod;
	auto tree = Rd<uint8_t*>(vm, 0x38); if (!tree) return nullptr;
	auto node = Rd<uint8_t*>(tree, 0x8);
	while (node && !Rd<uint8_t>(node, 0x19)) {
		uint32_t nb = Rd<uint32_t>(node, 0x20);
		if (nb < block) node = Rd<uint8_t*>(node, 0x10);
		else if (nb == block) break;
		else node = Rd<uint8_t*>(node, 0x0);
	}
	if (!node || Rd<uint32_t>(node, 0x20) != block) return nullptr;
	auto info = node + 0x28;
	uint32_t mode = Rd<uint32_t>(info, 0);
	auto addr = Rd<uint8_t*>(info, 8);
	if (mode == 1) addr = Rd<uint8_t*>(vm, 0x28) + (uint64_t)((uintptr_t)addr & 0xFFFFFFFF) * Rd<uint32_t>(vm, 0x20);
	else if (mode != 2 || !addr) return nullptr;
	bit = (uint8_t)(1 << (7 - index % 8));
	return addr + index / 8;
}

static bool SetFlag(uint32_t id, bool on) {
	uint8_t bit; auto b = FlagByte(id, bit);
	if (!b) return false;
	*b = on ? (*b | bit) : (*b & ~bit);
	return true;
}

static int GetFlag(uint32_t id) {
	uint8_t bit; auto b = FlagByte(id, bit);
	return b ? ((*b & bit) != 0) : -1;
}

// ---------- items ----------
#pragma pack(push, 4)
struct GiveEntry { int32_t id, qty, unk, gem; };
struct GiveList { int32_t count; GiveEntry e[10]; };
#pragma pack(pop)

static void* (*ItemGive)(void* mapItemMan, GiveList* list, void* out, int unk);
static void (*GetWeaponParam)(void* out, int id, int, int);

// Somber weapons (no +25 path) go up to +10: same conversion as the game's own upgrade scale.
static int WeaponLevel(int id, int lvl) {
	if (!GetWeaponParam) return 0;
	alignas(16) uint8_t out[0x100] = {};
	GetWeaponParam(out, id, 0, 0);
	auto row = Rd<uint8_t*>(out, 8);
	if (!row) return 0;
	if (Rd<int32_t>(row, 0x64) == -1) return 0;                 // cannot be upgraded
	if (Rd<int32_t>(row, 0x250) == -1) return (int)((lvl + 0.5f) / 2.5f); // somber
	return lvl;
}

// Returns the id the item has in the inventory (weapons carry their upgrade level), 0 if not given.
static int Give(int id, int qty, int lvl) {
	auto mim = Get("MapItemMan");
	if (!ItemGive || !mim) return 0;
	alignas(16) uint8_t out[0x1000] = {}; // the game writes its report here: too small, it broke the stack and the mod crashed at the end of the fight
	GiveList list = {};
	list.count = 1;
	bool weapon = (uint32_t)id < 0x10000000;
	int full = weapon ? id + WeaponLevel(id, lvl) : id;
	list.e[0] = { full, qty, -1, -1 };
	ItemGive(mim, &list, out, 0);
	return full;
}

// Equipping, as the TGA table's equipItem does: ChangeEquipment(EquipGameData, slot, &handle, inventory index + tail, 1, 1, 0).
// The handle is the bag slot's, not the item id: half of the weapon ids look like a valid handle, and the game then crashed.
// Slots: 1 / 3 right hand 1 and 2, 12-15 head / chest / arms / legs, 17-20 talismans.
static uint8_t** g_gameDataMan; // GameDataMan is not among the named singletons: found by code pattern (TGA table)
static int (*EquipGear)(void* equipGameData, int slot, uint32_t* handle, int idx, int a, int b, int c);
// A wrong address for this game version must not take the game down: the fault is caught, the item stays in the bag.
static bool SafeEquip(void* egd, int slot, uint32_t* handle, int idx) {
	__try { EquipGear(egd, slot, handle, idx, 1, 1, 0); return true; }
	__except (EXCEPTION_EXECUTE_HANDLER) { Log("equip slot %d: crashed (code %08lx)", slot, GetExceptionCode()); return false; }
}
// Stat requirements (EquipParamWeapon properStrength.. at 0xF2-0xF5, properLuck 0x195) against the character's
// Strength/Dexterity/Intelligence/Faith/Arcane (PlayerGameData 0x48-0x58). Unknown: assume it fits.
static int Shortfall(int id) {
	auto pgd = g_gameDataMan ? Rd<uint8_t*>(*g_gameDataMan, 0x8) : nullptr;
	if (!GetWeaponParam || !pgd) return 0;
	alignas(16) uint8_t out[0x100] = {};
	GetWeaponParam(out, id, 0, 0);
	auto row = Rd<uint8_t*>(out, 8);
	if (!row) return 0;
	int req[5] = { Rd<uint8_t>(row, 0xF2), Rd<uint8_t>(row, 0xF3), Rd<uint8_t>(row, 0xF4), Rd<uint8_t>(row, 0xF5), Rd<uint8_t>(row, 0x195) }, miss = 0;
	for (int i = 0; i < 5; i++) miss += (std::max)(0, req[i] - Rd<int32_t>(pgd, 0x48 + 4 * i));
	Log("weapon %x needs %d/%d/%d/%d/%d, short by %d", id, req[0], req[1], req[2], req[3], req[4], miss);
	return miss;
}

// ---------- character level and flasks (TGA table: Soul Level, Set Flask Level, Add charge to flask) ----------
static void (*ActivateBonfire)(int lv);
static void (*ReplaceTool)(void* egd, int cur, int rep, int one);
static void (*EstusAlloc)(int type, int qty);
static uint8_t* g_bonfireLv;

// Stats (PlayerGameData 0x3C..0x58: vigor, mind, endurance, strength, dexterity, intelligence, faith, arcane; level at 0x68)
// moved to the target level: Vigor then Endurance first, the rest into the character's two main stats; down from the highest.
static void SetLevel(int target) {
	auto pgd = g_gameDataMan ? Rd<uint8_t*>(*g_gameDataMan, 0x8) : nullptr;
	if (!pgd || target <= 0) return;
	int* st = (int*)(pgd + 0x3C), sum = 0;
	for (int i = 0; i < 8; i++) sum += st[i];
	int from = sum - 79, vig = (std::min)(60, 12 + target / 3), end = (std::min)(40, 10 + target * 15 / 100);
	int main1 = 3, main2 = 4; // the two highest of strength..arcane
	for (int i = 3; i < 8; i++) if (st[i] > st[main1]) main1 = i;
	for (int i = 3; i < 8; i++) if (i != main1 && (main2 == main1 || st[i] > st[main2])) main2 = i;
	for (int n = from; n < target; n++) {
		int* s = st[0] < vig ? &st[0] : st[2] < end ? &st[2] : st[main1] <= st[main2] ? &st[main1] : &st[main2];
		if (*s >= 99) s = &st[0];
		if (*s >= 99) break;
		++*s;
	}
	for (int n = from; n > target; n--) {
		int hi = 1;
		for (int i = 1; i < 8; i++) if (st[i] > st[hi]) hi = i;
		if (st[0] > vig || st[hi] <= 8) hi = 0;
		if (st[hi] <= 8) break;
		--st[hi];
	}
	sum = 0; for (int i = 0; i < 8; i++) sum += st[i];
	*(int*)(pgd + 0x68) = sum - 79;
	Log("level %d -> %d: %d/%d/%d/%d/%d/%d/%d/%d", from, sum - 79, st[0], st[1], st[2], st[3], st[4], st[5], st[6], st[7]);
}

static void SetFlasks(int lv, int charges) {
	auto pgd = g_gameDataMan ? Rd<uint8_t*>(*g_gameDataMan, 0x8) : nullptr;
	if (!pgd || lv < 0) return;
	__try {
		if (ActivateBonfire && ReplaceTool && g_bonfireLv && *g_bonfireLv >= 1 && *g_bonfireLv <= 13) {
			int cur = *g_bonfireLv - 1; lv = (std::min)(lv, 12);
			for (int id : { 1000, 1001, 1050, 1051 }) if (cur != lv) ReplaceTool(pgd + 0x2B0, id + cur * 2, id + lv * 2, 1);
			ActivateBonfire(lv + 1);
			Log("flasks +%d -> +%d", cur, lv);
		} else Log("flask level: functions not found");
		if (EstusAlloc && charges > 0) {
			auto st = (int*)(pgd + 0x3C); // casters get more blue flasks
			int mp = (st[5] >= 20 || st[6] >= 20) ? charges / 2 : (std::max)(1, charges / 4);
			EstusAlloc(0, charges - mp); EstusAlloc(1, mp);
			Log("flask charges %d red + %d blue (now %d/%d)", charges - mp, mp, Rd<uint8_t>(pgd, 0x101), Rd<uint8_t>(pgd, 0x102));
		}
	} __except (EXCEPTION_EXECUTE_HANDLER) { Log("flasks: crashed (code %08lx)", GetExceptionCode()); }
}

// Bag slots (handle, item id): an item given lands in a slot that changes, which also tells where to equip it from.
struct BagSlot { uint32_t handle; int32_t id; bool operator!=(const BagSlot& o) const { return handle != o.handle || id != o.id; } };
static std::vector<BagSlot> Bag() {
	std::vector<BagSlot> v;
	auto pgd = g_gameDataMan ? Rd<uint8_t*>(*g_gameDataMan, 0x8) : nullptr;
	auto list = Rd<uint8_t*>(Rd<uint8_t*>(pgd, 0x5D0), 0x10);
	for (int i = 0; list && i < 2688; i++) v.push_back({ Rd<uint32_t>(list, i * 0x18), Rd<int32_t>(list, i * 0x18 + 4) });
	return v;
}
// The flasks as the boss deserves them: in the bag (a new character has none), filled with the charges just allotted (the bag
// otherwise keeps the save's own number), and in the quick items. Layout: PlayerGameData + 0x538 = EquipItemData (10 quick slots
// { handle, index } at + 8, item ids at + 0x90 -> [22], selected slot at + 0xA0); goods: handle 0xB0000000 | id, item 0x40000000 | id.
static void HaveFlasks(int lv) {
	auto pgd = g_gameDataMan ? Rd<uint8_t*>(*g_gameDataMan, 0x8) : nullptr;
	if (!pgd) return;
	for (int n = 0; n < 2; n++) {
		const int base = 0x40000000 | (n ? 1050 : 1000), want = (std::max)(1, (int)Rd<uint8_t>(pgd, 0x101 + n));
		int at = -1;
		auto find = [&] { auto bag = Bag(); for (int i = 0; at < 0 && i < (int)bag.size(); i++) if (bag[i].handle && bag[i].id >= base && bag[i].id < base + 26) at = i; };
		find();
		const bool had = at >= 0;
		if (!had) { Give(base + 1 + lv * 2, want, 0); Sleep(300); find(); }
		if (at < 0) { Log("%s flask: could not be given", n ? "blue" : "red"); continue; }
		auto entry = Rd<uint8_t*>(Rd<uint8_t*>(pgd, 0x5D0), 0x10) + at * 0x18;
		const int was = *(int*)(entry + 8), index = at + Rd<int32_t>(pgd, 0x408 + 0x1C);
		*(int*)(entry + 8) = want;
		struct Quick { uint32_t handle; int32_t index; } *quick = (Quick*)(pgd + 0x540);
		int slot = -1;
		for (int i = 0; slot < 0 && i < 10; i++) if (quick[i].handle && quick[i].index == index) slot = i;
		const bool there = slot >= 0;
		for (int i = 0; slot < 0 && i < 10; i++) if (!quick[i].handle || quick[i].index < 0) slot = i;
		if (slot < 0) slot = n;
		if (!there) {
			quick[slot] = { *(uint32_t*)entry, index };
			if (auto ids = Rd<int*>(pgd, 0x5C8)) ids[22 + slot] = *(int*)(entry + 4);
			if (!n) *(int*)(pgd + 0x5D8) = slot;
		}
		Log("%s flask %d: %s, %d -> %d charges, quick item %d%s", n ? "blue" : "red", *(int*)(entry + 4) & 0xFFFFFF, had ? "in the bag" : "NONE, given", was, want, slot, there ? "" : " (added)");
	}
}
static bool Equip(uint32_t handle, int idx, int slot) {
	auto pgd = g_gameDataMan ? Rd<uint8_t*>(*g_gameDataMan, 0x8) : nullptr;
	if (!EquipGear || !pgd) return false;
	return SafeEquip(pgd + 0x2B0, slot, &handle, idx + Rd<int32_t>(pgd, 0x408 + 0x1C));
}
static int SlotFor(int id, int& weapons, int& talismans) {
	uint32_t type = (uint32_t)id >> 28;
	if (type == 0) return weapons++ == 0 ? 1 : 3;
	if (type == 1) return 12 + (id & 0xFFFFFFF) % 1000 / 100; // protector ids: x00 head, x100 chest, x200 arms, x300 legs
	if (type == 2) return 17 + talismans++;
	return -1;
}

// ---------- travel ----------
static void (*LuaWarp)(void* imitation, void* proxy, int warpId);

static bool Warp(int grace) {
	auto lem = Get("CSLuaEventManager"); if (!lem) lem = Get("CSLuaEventMan");
	if (!LuaWarp || !lem) return false;
	LuaWarp(Rd<void*>(lem, 0x18), Rd<void*>(lem, 0x08), grace - 1000);
	return true;
}

// ---------- player ----------
static uint8_t* Player() {
	auto wcm = Get("WorldChrMan");
	auto arr = Rd<uint8_t*>(wcm, 0x10EF8);
	return Rd<uint8_t*>(arr, 0);
}
static int PlayerHp() {
	auto p = Player(); if (!p) return -1;
	auto modules = Rd<uint8_t*>(p, 0x190); if (!modules) return -1;
	auto data = Rd<uint8_t*>(modules, 0); if (!data) return -1;
	return Rd<int32_t>(data, 0x138);
}

// Puts the player at a place given in map file coordinates. The character knows its own (0x6C0, map id at 0x6D0); its physics
// (modules + 0x68, position at 0x70) uses another origin, WHICH THE GAME MOVES once the player is far: always step by the difference
// read just now, never back to a kept position (that ended 25 km away). Repeated for 4 s: the ground there may still load.
static bool GoTo(uint32_t map, const float* to) {
	auto p = Player(); auto ph = Rd<uint8_t*>(Rd<uint8_t*>(p, 0x190), 0x68);
	if (!ph || Rd<uint32_t>(p, 0x6D0) != map) return false;
	float* at = (float*)(p + 0x6C0), *pos = (float*)(ph + 0x70);
	auto away = [&] { float f = 0; for (int i = 0; i < 3; i++) f += (to[i] - at[i]) * (to[i] - at[i]); return sqrtf(f); };
	const float start = away();
	Log("door: from %.1f %.1f %.1f, %.0f m away", at[0], at[1], at[2], start);
	if (!(start < 250.f)) return false; // not the place expected: better stay at the grace
	int moves = 0;
	for (int n = 0; n < 40; n++) {
		if (Player() != p || Rd<uint32_t>(p, 0x6D0) != map) return false;
		const float off = away();
		if (!(off < 400.f)) { Log("door: lost the player, %.0f m away", off); return false; }
		if (off > 1.5f) { float q[3]; for (int i = 0; i < 3; i++) q[i] = pos[i] + to[i] - at[i]; memcpy(pos, q, 12); moves++; }
		Sleep(100);
	}
	Sleep(1500);
	Log("door: %d moves, now %.1f %.1f %.1f, %.1f m from it", moves, at[0], at[1], at[2], away());
	return Player() == p && away() < 5.f;
}

// ---------- request / result ----------
struct Request {
	long long until = 0; std::string boss, autotest; bool noAch = false; int warp = 0; uint32_t doorMap = 0; float door[3] = {}; uint32_t done = 0;
	std::vector<std::pair<uint32_t, int>> flags;
	int runeLevel = 0, flaskLv = -1, charges = 0; // character level and flasks for this point of the game (0 / -1: leave)
	struct It { int id, qty, lvl; }; std::vector<It> items, weapons; // weapons: candidates, the first 2 the character can wield are given
};

static bool ReadRequest(Request& r) {
	std::string f = g_dir + "\\request.txt";
	std::ifstream in(f);
	if (!in) return false;
	for (std::string line; std::getline(in, line); ) {
		std::istringstream s(line); std::string k; s >> k;
		if (k == "until") s >> r.until;
		else if (k == "boss") { std::getline(s, r.boss); r.boss.erase(0, r.boss.find_first_not_of(' ')); }
		else if (k == "warp") s >> r.warp;
		else if (k == "noachievements") r.noAch = true;
		else if (k == "autotest") s >> r.autotest;
		else if (k == "done") s >> r.done;
		else if (k == "door") s >> std::hex >> r.doorMap >> std::dec >> r.door[0] >> r.door[1] >> r.door[2];
		else if (k == "flag") { uint32_t id; int v; s >> id >> v; r.flags.push_back({ id, v }); }
		else if (k == "char") s >> r.runeLevel >> r.flaskLv >> r.charges;
		else if (k == "weapon") { std::string id; int q, l; s >> id >> q >> l; r.weapons.push_back({ (int)strtoul(id.c_str(), nullptr, 0), q, l }); }
		else if (k == "item") { std::string id; int q, l; s >> id >> q >> l; r.items.push_back({ (int)strtoul(id.c_str(), nullptr, 0), q, l }); }
	}
	in.close();
	DeleteFileA(f.c_str()); // consumed once
	return r.until >= (long long)time(nullptr);
}

static void Result(const char* key, const std::string& boss) {
	std::ofstream(g_dir + "\\result.json") << "{\"" << key << "\": \"" << boss << "\"}";
	Log("result %s %s", key, boss.c_str());
}

// Self-test only: a fake pad 0 presses A (150 ms every 600 ms) until the character is in game, so the test never
// needs the window in front. XInputGetState (xinput1_4, by name or ordinal 2) is swapped in the game's imports.
static volatile bool g_autoKeys;
static DWORD(WINAPI* g_realXGetState)(DWORD, void*);
static DWORD WINAPI FakeXGetState(DWORD user, void* st) {
	if (!g_autoKeys) return g_realXGetState(user, st);
	if (user != 0) return ERROR_DEVICE_NOT_CONNECTED;
	static DWORD packet;
	memset(st, 0, 16);
	*(DWORD*)st = ++packet;
	*(WORD*)((uint8_t*)st + 4) = GetTickCount() % 600 < 150 ? 0x1000 : 0; // XINPUT_GAMEPAD_A
	return ERROR_SUCCESS;
}
static bool HookXInput() {
	auto base = (uint8_t*)GetModuleHandleA(nullptr);
	auto nt = (IMAGE_NT_HEADERS*)(base + ((IMAGE_DOS_HEADER*)base)->e_lfanew);
	auto& dir = nt->OptionalHeader.DataDirectory[IMAGE_DIRECTORY_ENTRY_IMPORT];
	for (auto d = (IMAGE_IMPORT_DESCRIPTOR*)(base + dir.VirtualAddress); d->Name; d++) {
		if (_strnicmp((char*)base + d->Name, "XINPUT1_", 8)) continue;
		auto names = (IMAGE_THUNK_DATA*)(base + (d->OriginalFirstThunk ? d->OriginalFirstThunk : d->FirstThunk));
		auto slots = (IMAGE_THUNK_DATA*)(base + d->FirstThunk);
		for (; names->u1.AddressOfData; names++, slots++) {
			bool byOrd = IMAGE_SNAP_BY_ORDINAL(names->u1.Ordinal);
			if (byOrd ? IMAGE_ORDINAL(names->u1.Ordinal) != 2 : strcmp(((IMAGE_IMPORT_BY_NAME*)(base + names->u1.AddressOfData))->Name, "XInputGetState")) continue;
			DWORD prot; VirtualProtect(&slots->u1.Function, sizeof(void*), PAGE_READWRITE, &prot);
			g_realXGetState = (decltype(g_realXGetState))slots->u1.Function; slots->u1.Function = (ULONG_PTR)FakeXGetState;
			VirtualProtect(&slots->u1.Function, sizeof(void*), prot, &prot);
			return true;
		}
	}
	return false;
}

// Self-test only: the game believes it is in front (else it ignores the pad), and never holds or moves the player's mouse.
static HWND WINAPI FakeActive() {
	static HWND own;
	if (!own) EnumWindows([](HWND h, LPARAM) -> BOOL { DWORD pid; GetWindowThreadProcessId(h, &pid); if (pid != GetCurrentProcessId() || !IsWindowVisible(h)) return TRUE; own = h; return FALSE; }, 0);
	return own;
}
static BOOL WINAPI NoClip(const RECT*) { return TRUE; }
static BOOL WINAPI NoMove(int, int) { return TRUE; }
static void Replace(const char* name, void* to) { // for this process only
	auto fn = (uint8_t*)GetProcAddress(GetModuleHandleA("user32.dll"), name); DWORD old;
	if (!fn || !VirtualProtect(fn, 12, PAGE_EXECUTE_READWRITE, &old)) return;
	uint8_t jump[12] = { 0x48, 0xB8, 0, 0, 0, 0, 0, 0, 0, 0, 0xFF, 0xE0 }; memcpy(jump + 2, &to, 8);
	memcpy(fn, jump, 12); VirtualProtect(fn, 12, old, &old);
}

static DWORD WINAPI Main(void*) {
	Request req;
	if (!g_redirected) { Log("save not redirected: nothing is changed"); return 0; }
	if (!ReadRequest(req)) { Log("no valid request: the game runs normally"); return 0; }
	Log("request %s, warp %d, %zu flags, %zu items", req.boss.c_str(), req.warp, req.flags.size(), req.items.size());

	// Wait for the game to unpack its code, then find what we need.
	for (int i = 0; i < 600 && g_singletons.empty(); i++) { Sleep(500); FindSingletons(); }
	if (!req.autotest.empty()) { Replace("ClipCursor", NoClip); Replace("SetCursorPos", NoMove); for (auto n : { "GetForegroundWindow", "GetActiveWindow", "GetFocus" }) Replace(n, FakeActive); }
	if (!req.autotest.empty()) { g_autoKeys = HookXInput(); Log("autotest pad: %s", g_autoKeys ? "hooked" : "XInput import not found"); }
	ItemGive = (decltype(ItemGive))(ScanOne("8B 02 83 F8 0A") - 0x52);
	GetWeaponParam = (decltype(GetWeaponParam))(ScanOne("8B EA 48 8B F1 33 DB 41 83 CE FF 85 D2") - 0x22);
	if (auto e = ScanOne("?? 8b f1 ?? 8b d8 ?? 63 ea ?? 8b f9")) {
		EquipGear = (decltype(EquipGear))(e - 0x17);
		char hex[200] = {}; for (int i = 0; i < 0x30; i++) sprintf(hex + i * 3, "%02x ", e[i - 0x20]);
		Log("equip code from -0x20: %s", hex);
	}
	if (auto g = ScanOne("48 8B 05 ?? ?? ?? ?? 48 85 C0 74 05 48 8B 40 58 C3 C3")) g_gameDataMan = (uint8_t**)Rel(g, 3, 7);
	if (auto a = ScanOne("88 4c ?? ?? 53 ?? 83 ec ?? c6 44 ?? ?? 63 c6 44 ?? ?? 01 80 f9 01")) {
		ActivateBonfire = (decltype(ActivateBonfire))a;
		g_bonfireLv = a + 0x44 + *(int32_t*)(a + 0x46) + 5; // same arithmetic as the TGA table
	}
	if (auto r = ScanOne("?? 0f b6 f1 ?? 8b d8 ?? 8b f9 81 e2 ff ff ff 0f 0f ba ea ?? 89 54 ?? ?? ?? 81 c1")) ReplaceTool = (decltype(ReplaceTool))(r - 0x19);
	if (auto e = ScanOne("?? 8b ?? ?? ?? ?? ?? ?? 8b c1 ?? 8b ?? ?? ?? 85 c9 74 ?? ?? 85 c0 74 ?? ?? 83 f8 01 75 ?? 0f b6")) EstusAlloc = (decltype(EstusAlloc))e;
	if (auto w = ScanOne("C3 ?? ?? ?? ?? ?? ?? 57 48 83 EC ?? 48 8B FA 44")) LuaWarp = (decltype(LuaWarp))(w + 2);
	Log("functions: give %p, weapon param %p, equip %p, warp %p; MapItemMan %p, LuaEvent %p, Flags %p, WorldChrMan %p",
		ItemGive, GetWeaponParam, EquipGear, LuaWarp, Get("MapItemMan"), Get("CSLuaEventManager"), Get("CSEventFlagMan"), Get("WorldChrMan"));

	// The player picks "Continue" on the title screen; wait until the character stands in the world.
	bool blocked = false;
	while (PlayerHp() <= 0) { if (req.noAch && !blocked && (blocked = NoAchievements())) Log("achievements blocked"); Sleep(500); }
	g_autoKeys = false; // in game: the fake pad lets go
	Sleep(3000);
	Log("in game, hp %d", PlayerHp());

	int set = 0;
	for (auto& f : req.flags) set += SetFlag(f.first, f.second != 0);
	Log("flags set %d/%zu", set, req.flags.size());
	int given = 0;
	// What really arrived: the bag before and after each gift (a weapon may be refused at its level: then +0).
	struct Got { int id, idx; uint32_t handle; };
	std::vector<Got> got;
	SetLevel(req.runeLevel);
	SetFlasks(req.flaskLv, req.charges);
	if (req.flaskLv >= 0) HaveFlasks((std::min)(req.flaskLv, 12));
	// Weapons the character can wield (user: unusable ones were given); if fewer than 2 fit, the closest ones.
	if (!req.weapons.empty()) {
		std::vector<std::pair<int, Request::It>> ranked;
		for (auto& w : req.weapons) ranked.push_back({ Shortfall(w.id), w });
		std::stable_sort(ranked.begin(), ranked.end(), [](auto& a, auto& b) { return a.first < b.first; });
		for (size_t i = 0; i < 2 && i < ranked.size(); i++) req.items.insert(req.items.begin() + i, ranked[i].second);
	}
	for (auto& it : req.items) {
		auto before = Bag();
		int full = Give(it.id, it.qty, it.lvl);
		bool weapon = (uint32_t)it.id < 0x10000000;
		// only a slot that now holds this very item (a weapon: same weapon, any level) counts as the gift
		auto arrived = [&]() -> bool {
			Sleep(300); auto after = Bag();
			for (size_t i = 0; i < after.size() && i < before.size(); i++)
				if (after[i] != before[i] && (weapon ? after[i].id >= 0 && after[i].id / 100 == it.id / 100 : after[i].id == full)) {
					got.push_back({ after[i].id, (int)i, after[i].handle }); return true;
				}
			return false;
		};
		bool ok = arrived();
		if (!ok && weapon) { Log("weapon %x refused, trying +0", full); Give(it.id, it.qty, 0); ok = arrived(); }
		Log("give %x -> %s", full, ok ? "ok" : "NOTHING ARRIVED");
		if (ok) Log("  in bag slot %d as %x, handle %08x", got.back().idx, got.back().id, got.back().handle);
		given += ok;
	}
	Log("items given %d/%zu", given, req.items.size());
	int equipped = 0, weapons = 0, talismans = 0;
	for (auto& g : got) { int slot = SlotFor(g.id, weapons, talismans); if (slot >= 0 && Equip(g.handle, g.idx, slot)) equipped++; else Log("not equipped: %x", g.id); Sleep(100); }
	Log("equipped %d/%zu", equipped, got.size());
	if (req.warp) Log("warp %d: %s", req.warp, Warp(req.warp) ? "ok" : "FAILED");

	// Fight: the boss "defeated" flag means a win, the player at 0 HP after the travel a loss.
	Sleep(15000); // loading screen after the travel
	if (req.doorMap) {
		bool ok = false;
		for (int i = 0; i < 120 && !(ok = PlayerHp() > 0 && GoTo(req.doorMap, req.door)); i++) Sleep(500); // a slow PC may still be loading
		Log("at the door: %s", ok ? "ok" : "FAILED");
	}
	Log("after travel, hp %d", PlayerHp());
	if (req.autotest == "win") SetFlag(req.done, true);
	if (req.autotest == "lose") { auto p = Player(); auto m = Rd<uint8_t*>(p, 0x190); auto d = Rd<uint8_t*>(m, 0); if (d) *(int32_t*)(d + 0x138) = 0; }
	// A real death keeps HP at 0 for seconds ("YOU DIED"); a lone 0 read during a load or cutscene is not one.
	for (int zero = 0;;) {
		Sleep(250);
		if (req.done && GetFlag(req.done) == 1) { Result("done", req.boss); break; }
		zero = PlayerHp() == 0 ? zero + 1 : 0;
		if (zero >= 8) { Result("lost", req.boss); break; }
	}
	return 0;
}

BOOL WINAPI DllMain(HINSTANCE h, DWORD reason, void*) {
	if (reason != DLL_PROCESS_ATTACH) return TRUE;
	char path[MAX_PATH]; GetModuleFileNameA(h, path, MAX_PATH);
	g_dir = path; g_dir.resize(g_dir.find_last_of("\\/"));
	g_log = _fsopen((g_dir + "\\bossfall.log").c_str(), "w", _SH_DENYNO);
	Log("BOSSFALL loaded in %p", GetModuleHandleA(nullptr));
	// The save path must be changed before the game opens it, so this runs right away.
	g_redirected = RedirectSaves();
	CreateThread(nullptr, 0, Main, nullptr, 0, nullptr);
	return TRUE;
}
