// BOSSFALL for Dark Souls: Remastered, installed as dinput8.dll next to DarkSoulsRemastered.exe.
// It forwards DirectInput8Create to the system dinput8.dll and does NOTHING else unless the app left a
// valid request.txt in <game>\BossFall (same format as the Elden Ring mod):
//   until <unix seconds> / boss <name> / flag <id> <0|1> / item <category> <id> <qty> / bonfire <id> / done <flag> / autotest <win|lose>
//   equip <slot> <category> <id> (given, then worn) / char <vit att end str dex int fai level> / estus <upgrade> <charges> / fog <x y z angle>
// With a request: the save name becomes DRAKS0005.bf2 (the app copies the real .sl2 first), and once the
// player is in game the boss is brought back, stats and gear are set, and the player travels to the bonfire then to the fog gate.
// Game facts (patterns, offsets, flag layout) as documented by DSR-Gadget and SoulSplitter.
#include <windows.h>
#include "../../shared/no_achievements.h"
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <string>
#include <vector>
#include <fstream>
#include <sstream>
#include <ctime>

// The app recognises its own dinput8.dll by this text (it never replaces another mod's).
extern "C" __declspec(dllexport) const char BossFallMarker[] = "BOSSFALL for Dark Souls";

// ---------- dinput8 forwarding ----------
typedef HRESULT(WINAPI* DI8Create)(HINSTANCE, DWORD, REFIID, LPVOID*, LPUNKNOWN);
static DI8Create RealCreate() {
	static DI8Create f;
	if (!f) {
		char sys[MAX_PATH]; GetSystemDirectoryA(sys, MAX_PATH);
		f = (DI8Create)GetProcAddress(LoadLibraryA((std::string(sys) + "\\dinput8.dll").c_str()), "DirectInput8Create");
	}
	return f;
}
static void Log(const char* fmt, ...);
static volatile bool g_autoKeys; // set while an autotest waits for the character to be in game

// The keyboard is read through window messages (lost without focus), so the self-test uses a fake pad:
// XInputGetState (xinput1_3 ordinal 2) answers "pad 0, A pressed 150 ms every 600 ms" while g_autoKeys.
typedef DWORD(WINAPI* XGetStateFn)(DWORD, void*);
static XGetStateFn g_realXGetState;
static DWORD WINAPI FakeXGetState(DWORD user, void* st) {
	if (!g_autoKeys) return g_realXGetState(user, st);
	if (user != 0) return ERROR_DEVICE_NOT_CONNECTED;
	static DWORD packet; bool down = GetTickCount() % 600 < 150;
	memset(st, 0, 16); // XINPUT_STATE: packet, buttons, triggers, sticks
	*(DWORD*)st = ++packet;
	*(WORD*)((uint8_t*)st + 4) = down ? 0x1000 : 0; // XINPUT_GAMEPAD_A
	return ERROR_SUCCESS;
}
// Self-test in the background: the game believes its window is active.
static HWND WINAPI FakeActive() {
	static HWND own;
	if (!own) EnumWindows([](HWND h, LPARAM) -> BOOL { DWORD pid; GetWindowThreadProcessId(h, &pid); if (pid != GetCurrentProcessId() || !IsWindowVisible(h)) return TRUE; own = h; return FALSE; }, 0);
	return own;
}
// ...but it must not lock the mouse of whoever is using the PC meanwhile.
static BOOL WINAPI NoClip(const RECT*) { return TRUE; }
// Nor may its window ever come to the front: created, shown and moved off screen, at the back, without activation.
static HWND WINAPI BackCreate(DWORD ex, LPCWSTR cls, LPCWSTR name, DWORD style, int, int y, int w, int h, HWND parent, HMENU menu, HINSTANCE inst, LPVOID p) {
	return CreateWindowExW(ex | WS_EX_NOACTIVATE, cls, name, style & ~WS_VISIBLE, -4000, y, w, h, parent, menu, inst, p);
}
static BOOL WINAPI BackShow(HWND h, int cmd) { return ShowWindow(h, cmd == SW_HIDE ? cmd : SW_SHOWNOACTIVATE); }
static BOOL WINAPI BackPos(HWND h, HWND, int, int y, int w, int hh, UINT flags) { return SetWindowPos(h, HWND_BOTTOM, -4000, y, w, hh, (flags | SWP_NOACTIVATE) & ~SWP_NOZORDER); }
// Every BOSSFALL fight is offline: the character's level and gear are edited, which must never reach the online servers.
static int WINAPI NoDns(const char*, const char*, const void*, void**) { return 11001; } // WSAHOST_NOT_FOUND
// Replaces one imported function of the game (by name or ordinal); returns the original, null if not imported.
static void* HookImport(const char* dll, const char* name, WORD ord, void* fn) {
	auto base = (uint8_t*)GetModuleHandleA(nullptr);
	auto nt = (IMAGE_NT_HEADERS*)(base + ((IMAGE_DOS_HEADER*)base)->e_lfanew);
	auto& dir = nt->OptionalHeader.DataDirectory[IMAGE_DIRECTORY_ENTRY_IMPORT];
	for (auto d = (IMAGE_IMPORT_DESCRIPTOR*)(base + dir.VirtualAddress); d->Name; d++) {
		if (_stricmp((char*)base + d->Name, dll)) continue;
		auto names = (IMAGE_THUNK_DATA*)(base + (d->OriginalFirstThunk ? d->OriginalFirstThunk : d->FirstThunk));
		auto slots = (IMAGE_THUNK_DATA*)(base + d->FirstThunk);
		for (; names->u1.AddressOfData; names++, slots++) {
			bool byOrd = IMAGE_SNAP_BY_ORDINAL(names->u1.Ordinal);
			if (byOrd ? IMAGE_ORDINAL(names->u1.Ordinal) != ord : strcmp(((IMAGE_IMPORT_BY_NAME*)(base + names->u1.AddressOfData))->Name, name)) continue;
			DWORD prot; VirtualProtect(&slots->u1.Function, sizeof(void*), PAGE_READWRITE, &prot);
			auto old = (void*)slots->u1.Function; slots->u1.Function = (ULONG_PTR)fn;
			VirtualProtect(&slots->u1.Function, sizeof(void*), prot, &prot);
			return old;
		}
	}
	return nullptr;
}
extern "C" HRESULT WINAPI DirectInput8Create(HINSTANCE h, DWORD v, REFIID r, LPVOID* o, LPUNKNOWN u) { return RealCreate()(h, v, r, o, u); }

// ---------- log ----------
static std::string g_dir;
static FILE* g_log;
static void Log(const char* fmt, ...) {
	if (!g_log) return;
	va_list a; va_start(a, fmt);
	SYSTEMTIME t; GetLocalTime(&t);
	fprintf(g_log, "[%02d:%02d:%02d] ", t.wHour, t.wMinute, t.wSecond);
	vfprintf(g_log, fmt, a); fputc('\n', g_log); fflush(g_log);
	va_end(a);
}

// ---------- scan ----------
struct Region { uint8_t* lo; uint8_t* hi; };
static Region Module() {
	auto base = (uint8_t*)GetModuleHandleA(nullptr);
	auto nt = (IMAGE_NT_HEADERS*)(base + ((IMAGE_DOS_HEADER*)base)->e_lfanew);
	return { base, base + nt->OptionalHeader.SizeOfImage };
}
static uint8_t* Scan(const char* pat) {
	std::vector<int> p;
	std::istringstream in(pat);
	for (std::string t; in >> t; ) p.push_back(t[0] == '?' ? -1 : (int)strtol(t.c_str(), nullptr, 16));
	Region r = Module();
	uint8_t* hit = nullptr; int n = 0;
	for (uint8_t* a = r.lo; a + p.size() <= r.hi; a++) {
		MEMORY_BASIC_INFORMATION mbi;
		if (((uintptr_t)a & 0xFFF) == 0 && (!VirtualQuery(a, &mbi, sizeof mbi) || mbi.State != MEM_COMMIT || (mbi.Protect & (PAGE_NOACCESS | PAGE_GUARD)))) { a += 0xFFF; continue; }
		size_t i = 0;
		while (i < p.size() && (p[i] < 0 || a[i] == p[i])) i++;
		if (i == p.size()) { hit = a; n++; }
	}
	if (n != 1) Log("pattern %s: %d matches", pat, n);
	return n == 1 ? hit : nullptr;
}
static uint8_t* Rel(uint8_t* insn) { return insn ? insn + 7 + *(int32_t*)(insn + 3) : nullptr; }
template <class T> static T Rd(const void* p, size_t off = 0) { return p ? *(T*)((uint8_t*)p + off) : T{}; }

// ---------- request ----------
struct Request {
	long long until = 0; std::string boss, autotest; bool noAch = false; int bonfire = 0; uint32_t done = 0;
	std::vector<std::pair<uint32_t, int>> flags;
	struct It { int cat, id, qty, slot; }; std::vector<It> items; // slot -1: only given
	int stats[8] = {}, estusUp = -1, estusQty = 0; bool hasFog = false; float fog[4] = {};
};
static Request g_req;

static bool ReadRequest() {
	std::ifstream in(g_dir + "\\request.txt");
	if (!in) return false;
	for (std::string line; std::getline(in, line); ) {
		std::istringstream s(line); std::string k; s >> k;
		if (k == "until") s >> g_req.until;
		else if (k == "boss") { std::getline(s, g_req.boss); g_req.boss.erase(0, g_req.boss.find_first_not_of(' ')); }
		else if (k == "bonfire") s >> g_req.bonfire;
		else if (k == "done") s >> g_req.done;
		else if (k == "noachievements") g_req.noAch = true;
		else if (k == "autotest") s >> g_req.autotest;
		else if (k == "flag") { uint32_t id; int v; s >> id >> v; g_req.flags.push_back({ id, v }); }
		else if (k == "item") { std::string c, id; int q; s >> c >> id >> q; g_req.items.push_back({ (int)strtoul(c.c_str(), nullptr, 0), (int)strtoul(id.c_str(), nullptr, 0), q, -1 }); }
		else if (k == "equip") { std::string c; int sl, id; s >> sl >> c >> id; g_req.items.push_back({ (int)strtoul(c.c_str(), nullptr, 0), id, 1, sl }); }
		else if (k == "char") for (int& v : g_req.stats) s >> v;
		else if (k == "estus") s >> g_req.estusUp >> g_req.estusQty;
		else if (k == "fog") { for (float& v : g_req.fog) s >> v; g_req.hasFog = true; }
	}
	in.close();
	DeleteFileA((g_dir + "\\request.txt").c_str()); // consumed once
	return g_req.until >= (long long)time(nullptr);
}
static void Result(const char* key) {
	std::ofstream(g_dir + "\\result.json") << "{\"" << key << "\": \"" << g_req.boss << "\"}";
	Log("result %s %s", key, g_req.boss.c_str());
}

// ---------- saves ----------
static bool RedirectSaves() {
	Region r = Module(); int n = 0;
	for (uint8_t* a = r.lo; a + 10 <= r.hi; a += 2) {
		MEMORY_BASIC_INFORMATION mbi;
		if (((uintptr_t)a & 0xFFF) == 0 && (!VirtualQuery(a, &mbi, sizeof mbi) || mbi.State != MEM_COMMIT || (mbi.Protect & (PAGE_NOACCESS | PAGE_GUARD)))) { a += 0xFFE; continue; }
		if (memcmp(a, L".sl2", 10)) continue; // with the terminating 0
		DWORD old; VirtualProtect(a, 8, PAGE_READWRITE, &old); memcpy(a, L".bf2", 8); VirtualProtect(a, 8, old, &old); n++;
	}
	Log("save redirect: %d string(s) patched", n);
	return n > 0;
}

// ---------- game ----------
static uint8_t *pFlags, *pChrClassWarp, *pChrClassBase, *pWorldChr, *fnItemGet, *fnBonfireWarp;

// Event flag ids: G AAA S NNN -> group offset + area * 0x500 + S * 128 + bit (big-endian 32-bit words).
static uint32_t* FlagWord(uint32_t id, uint32_t& mask) {
	static const int groups[10] = { 0x00000, 0x00500, -1, -1, -1, 0x05F00, 0x0B900, 0x11300, -1, -1 };
	static const struct { int code, idx; } areas[] = { {0,0},{100,1},{101,2},{102,3},{110,4},{120,5},{121,6},{130,7},{131,8},{132,9},{140,10},{141,11},{150,12},{151,13},{160,14},{170,15},{180,16},{181,17} };
	int g = id / 10000000, area = id / 10000 % 1000, sec = id / 1000 % 10, num = id % 1000;
	int ai = -1; for (auto& a : areas) if (a.code == area) ai = a.idx;
	if (id >= 100000000 || groups[g] < 0 || ai < 0) return nullptr;
	auto base = Rd<uint8_t*>(Rd<uint8_t*>(pFlags)); // [[EventFlags]]
	if (!base) return nullptr;
	mask = 0x80000000u >> (num % 32);
	return (uint32_t*)(base + groups[g] + ai * 0x500 + sec * 128 + (num - num % 32) / 8);
}
static bool SetFlag(uint32_t id, bool on) { uint32_t m; auto w = FlagWord(id, m); if (!w) return false; *w = on ? (*w | m) : (*w & ~m); return true; }
static int GetFlag(uint32_t id) { uint32_t m; auto w = FlagWord(id, m); return w ? ((*w & m) != 0) : -1; }

// DSR 1.03+ (DSR-Gadget: ChrData1Boost2 / ChrClassWarpBoost = 0x10 past 1.01.2).
static const int HP_OFS = 0x3D8 + 0x10, WARP_OFS = 0xB24 + 0x10;
static uint8_t* ChrData1() { return Rd<uint8_t*>(Rd<uint8_t*>(pWorldChr), 0x68); }
static int Hp() { auto c = ChrData1(); return c ? Rd<int32_t>(c, HP_OFS) : -1; }

typedef void(__fastcall* ItemGetFn)(void* inv, int cat, int id, int qty, char, char, char, char);
static void Give(int cat, int id, int qty) {
	auto cls = Rd<uint8_t*>(pChrClassBase);
	auto r15 = Rd<uint8_t*>(cls, 0x10);
	if (!r15 || !fnItemGet) return;
	((ItemGetFn)fnItemGet)(r15 + 0x280, cat, id, qty, 1, 0, 1, 1);
}
static void Warp(int bonfire) {
	auto warp = Rd<uint8_t*>(pChrClassWarp);
	if (!warp || !fnBonfireWarp) return;
	*(int32_t*)(warp + WARP_OFS) = bonfire; // last bonfire rested at
	((void(__fastcall*)(void*, int))fnBonfireWarp)(Rd<void*>(pChrClassBase), 1);
}

// PlayerGameData. Worn gear is stored twice, 32 words apart: index in the inventory, then item id.
// Slots: 0/2 left hand, 1/3 right hand, 8-11 armour, 13/14 rings, 16 first quick item.
static uint8_t* Pgd() { return Rd<uint8_t*>(Rd<uint8_t*>(pChrClassBase), 0x10); }
static const int SLOT_INDEX = 0x2A4, SLOT_ID = 0x324, INV_COUNT = 0x3B0, INV_LIST = 0x3B8;
struct Entry { int cat, id, qty, sort, exists, durability, unk; };
static Entry* Inv(int i) { auto l = Rd<Entry*>(Pgd(), INV_LIST); return l && i >= 0 && i < Rd<int32_t>(Pgd(), INV_COUNT) ? l + i : nullptr; }
template <class F> static int FindInv(F ok) { for (int i = 0; Entry* e = Inv(i); i++) if (e->exists == 1 && ok(*e)) return i; return -1; }
static void Wear(int slot, int index) { auto p = Pgd(); *(int32_t*)(p + SLOT_INDEX + 4 * slot) = index; *(int32_t*)(p + SLOT_ID + 4 * slot) = Inv(index)->id; }
// The armour worn right now must be found where we expect it, or the game's layout is not the one we know: nothing is worn then.
static bool LayoutOk() {
	for (int sl = 8; sl <= 11; sl++) { int i = Rd<int32_t>(Pgd(), SLOT_INDEX + 4 * sl); if (i < 0) continue; Entry* e = Inv(i); if (!e || e->id != Rd<int32_t>(Pgd(), SLOT_ID + 4 * sl)) return false; }
	return true;
}
// Max HP for a vitality level: the game's own curve (CalcCorrectGraph 100; vitality 11 -> 594).
static int MaxHp(int vit) {
	static const float lv[] = { 1, 15, 30, 50, 99 }, hp[] = { 400, 682, 1100, 1500, 1900 }, adj[] = { 1.1f, 1.2f, -1.2f, -1.1f };
	int i = 0; while (i < 3 && vit > lv[i + 1]) i++;
	float r = (vit - lv[i]) / (lv[i + 1] - lv[i]);
	r = adj[i] > 0 ? powf(r, adj[i]) : 1 - powf(1 - r, -adj[i]);
	return (int)(hp[i] + r * (hp[i + 1] - hp[i]));
}
// Endurance 12 -> 95 (seen in game), 40 and more -> 160 (the cap); straight line between.
static int MaxStamina(int end) { return end >= 40 ? 160 : 95 + (end - 12) * 65 / 28; }
static void Vitals() { // the game only recomputes them when levelling at a bonfire
	int hp = MaxHp(g_req.stats[0]), st = MaxStamina(g_req.stats[2]);
	for (int o = 0x14; o <= 0x1C; o += 4) *(int32_t*)(Pgd() + o) = hp;
	for (int o = 0x30; o <= 0x38; o += 4) *(int32_t*)(Pgd() + o) = st;
	if (auto c = ChrData1()) { *(int32_t*)(c + HP_OFS + 4) = hp; *(int32_t*)(c + HP_OFS) = hp; *(int32_t*)(c + HP_OFS + 0x14) = st; *(int32_t*)(c + HP_OFS + 0x10) = st; }
}
static void Estus() {
	auto flask = [](Entry& e) { return e.cat == 0x40000000 && e.id >= 200 && e.id <= 215; }; // 200 + 2 * upgrade, +1 = not empty
	int id = 201 + 2 * g_req.estusUp, i = FindInv(flask);
	if (i < 0) { Give(0x40000000, id, g_req.estusQty); Sleep(200); i = FindInv(flask); }
	if (i < 0) { Log("no estus flask"); return; }
	Inv(i)->id = id; Inv(i)->qty = g_req.estusQty; Wear(16, i);
	*(int32_t*)(Pgd() + 0x43C) = *(int32_t*)(Pgd() + 0x44C) = i; // quick item list: first slot, and the one selected
	Log("estus +%d x%d", g_req.estusUp, Inv(i)->qty);
}
static const float* Pos() { auto m = Rd<uint8_t*>(Rd<uint8_t*>(ChrData1(), 0x68), 0x28); return m ? (const float*)(m + 0x10) : nullptr; } // null while loading
static void Teleport(const float* f) {
	auto m = Rd<uint8_t*>(ChrData1(), 0x68); // ChrMapData
	if (!m) return;
	memcpy(m + 0x110, f, 12); *(float*)(m + 0x124) = f[3]; *(m + 0x108) = 1;
}

// The ground around a far gate loads only once the character is there, and it falls through meanwhile: put it back until it stands.
static void Land() {
	int back = 0, still = 0;
	Teleport(g_req.fog);
	for (int i = 0; i < 100 && still < 15; i++) { // 1.5 s on the ground, 10 s at most
		Sleep(100);
		auto p = Pos();
		if (!g_req.autotest.empty() && i % 3 == 0) { if (p) Log("  landing %d: %.1f %.1f %.1f hp %d", i, p[0], p[1], p[2], Hp()); else Log("  landing %d: no character", i); }
		if (!p) still = 0;
		else if (p[1] < g_req.fog[1] - 5) { Teleport(g_req.fog); back++; still = 0; } // the ground can be 2.4 m under the gate (Bed of Chaos)
		else still++;
	}
	if (g_req.stats[7]) Vitals(); // hurt on the way
	Log("landed, put back %d times", back);
}

static DWORD WINAPI Main(void*) {
	Log("request %s, bonfire %d, %zu flags, %zu items", g_req.boss.c_str(), g_req.bonfire, g_req.flags.size(), g_req.items.size());
	for (int i = 0; i < 120 && !(pFlags && pChrClassWarp && pChrClassBase && pWorldChr && fnItemGet && fnBonfireWarp); i++) {
		Sleep(1000);
		pFlags = Rel(Scan("48 8B 0D ? ? ? ? 99 33 C2 45 33 C0 2B C2 8D 50 F6"));
		pChrClassWarp = Rel(Scan("48 8B 05 ? ? ? ? 66 0F 7F 80 ? ? ? ? 0F 28 02 66 0F 7F 80 ? ? ? ? C6 80"));
		pChrClassBase = Rel(Scan("48 8B 05 ? ? ? ? 48 85 C0 ? ? F3 0F 58 80 AC 00 00 00"));
		pWorldChr = Rel(Scan("48 8B 05 ? ? ? ? 48 8B 48 68 48 85 C9 0F 84 ? ? ? ? 48 39 5E 10 0F 84 ? ? ? ? 48"));
		fnItemGet = Scan("48 89 5C 24 18 89 54 24 10 55 56 57 41 54 41 55 41 56 41 57 48 8D 6C 24 F9");
		fnBonfireWarp = Scan("48 89 5C 24 08 57 48 83 EC 20 48 8B D9 8B FA 48 8B 49 08 48 85 C9 0F 84 ? ? ? ? E8 ? ? ? ? 48 8B 4B 08");
	}
	Log("found flags %p warp %p class %p worldchr %p itemget %p bonfirewarp %p", pFlags, pChrClassWarp, pChrClassBase, pWorldChr, fnItemGet, fnBonfireWarp);
	bool blocked = false;
	while (Hp() <= 0) { if (g_req.noAch) blocked = NoAchievements(); Sleep(500); }
	if (g_req.noAch) Log("achievements blocked: %d", blocked);
	g_autoKeys = false; // in game: stop pressing OK (it would open the bonfire menu)
	Sleep(3000);
	Log("in game, hp %d, last bonfire %d", Hp(), Rd<int32_t>(Rd<uint8_t*>(pChrClassWarp), WARP_OFS));
	int set = 0; for (auto& f : g_req.flags) set += SetFlag(f.first, f.second != 0);
	Log("flags set %d/%zu", set, g_req.flags.size());
	bool wear = LayoutOk(); int worn = 0;
	if (g_req.stats[7]) { static const int ofs[8] = { 0x40, 0x48, 0x50, 0x58, 0x60, 0x68, 0x70, 0x90 }; for (int i = 0; i < 8; i++) *(int32_t*)(Pgd() + ofs[i]) = g_req.stats[i]; Vitals(); }
	for (auto& it : g_req.items) {
		Give(it.cat, it.id, it.qty); Sleep(100);
		if (it.slot < 0 || !wear) continue;
		int i = FindInv([&](Entry& e) { return e.cat == it.cat && e.id == it.id; });
		if (i < 0) Log("not in inventory: %X %d", it.cat, it.id); else { Wear(it.slot, i); worn++; }
	}
	Log("items given %zu, worn %d%s", g_req.items.size(), worn, wear ? "" : " (unknown layout)");
	if (g_req.estusUp >= 0 && wear) Estus(); // in the quick slot before the trip; the bonfire refills it, so the charges are set again after
	// The trip reloads the character: stats, gear and max HP are taken into account there.
	if (g_req.bonfire) { Warp(g_req.bonfire); Log("warp %d", g_req.bonfire); }
	for (int i = 0; i < 40 && Hp() > 0; i++) Sleep(250); // loading: no character
	while (Hp() <= 0) Sleep(250);
	Sleep(4000);
	if (g_req.stats[7]) Vitals();
	if (g_req.estusUp >= 0 && wear) Estus();
	if (g_req.hasFog) { Land(); if (auto p = Pos()) Log("at the fog gate: %.1f %.1f %.1f (wanted %.1f %.1f %.1f)", p[0], p[1], p[2], g_req.fog[0], g_req.fog[1], g_req.fog[2]); }
	Log("after travel, hp %d/%d, level %d", Hp(), Rd<int32_t>(ChrData1(), HP_OFS + 4), Rd<int32_t>(Pgd(), 0x90));
	if (!g_req.autotest.empty()) Sleep(4000); // time for the screenshot
	if (g_req.autotest == "walk") { // through the gate and straight on: what happens on the way in?
		Log("rings worn %d %d", Rd<int32_t>(Pgd(), SLOT_ID + 4 * 13), Rd<int32_t>(Pgd(), SLOT_ID + 4 * 14));
		float f[4]; memcpy(f, g_req.fog, 16); float dx = -sinf(f[3]), dz = -cosf(f[3]);
		for (int i = 0; i < 60; i++) {
			auto p = Pos(); int hp = Hp();
			if (i % 2 == 0 || hp <= 0) Log("  walk %d: %.1f %.1f %.1f hp %d", i, p ? p[0] : 0, p ? p[1] : 0, p ? p[2] : 0, hp);
			if (hp <= 0) break;
			if (p && i < 20 && p[1] > g_req.fog[1] - 3) { f[0] = g_req.fog[0] + dx * i; f[1] = p[1] + .2f; f[2] = g_req.fog[2] + dz * i; Teleport(f); }
			Sleep(250);
		}
	}
	if (g_req.autotest == "win") SetFlag(g_req.done, true);
	if (g_req.autotest == "lose") if (auto c = ChrData1()) *(int32_t*)(c + HP_OFS) = 0;
	// A real death keeps HP at 0 for seconds; a lone 0 read during a load is not one.
	for (int zero = 0;;) {
		Sleep(250);
		if (g_req.done && GetFlag(g_req.done) == 1) { Result("done"); break; }
		zero = Hp() == 0 ? zero + 1 : 0;
		if (zero >= 8) { Result("lost"); break; }
	}
	return 0;
}

BOOL WINAPI DllMain(HINSTANCE h, DWORD reason, void*) {
	if (reason != DLL_PROCESS_ATTACH) return TRUE;
	char path[MAX_PATH]; GetModuleFileNameA(h, path, MAX_PATH);
	g_dir = path; g_dir.resize(g_dir.find_last_of("\\/")); g_dir += "\\BossFall";
	if (!ReadRequest()) return TRUE; // normal launch: plain dinput8, nothing else
	g_log = _fsopen((g_dir + "\\bossfall.log").c_str(), "w", _SH_DENYNO);
	if (!g_req.autotest.empty()) { 
		g_realXGetState = (XGetStateFn)HookImport("XINPUT1_3.dll", "XInputGetState", 2, FakeXGetState); g_autoKeys = g_realXGetState != nullptr;
		// no mouse lock, or no pretending to be active
		bool clip = HookImport("USER32.dll", "ClipCursor", 0, NoClip);
		bool fg = clip && HookImport("USER32.dll", "GetForegroundWindow", 0, FakeActive), act = clip && HookImport("USER32.dll", "GetActiveWindow", 0, FakeActive);
		bool back = HookImport("USER32.dll", "CreateWindowExW", 0, BackCreate) && HookImport("USER32.dll", "ShowWindow", 0, BackShow) && HookImport("USER32.dll", "SetWindowPos", 0, BackPos);
		Log("autotest hooks: pad %d, mouse free %d, foreground %d, active %d, window at the back %d", g_autoKeys, clip, fg, act, back);
	}
	if (!HookImport("WS2_32.dll", "getaddrinfo", 0, NoDns)) { Log("cannot keep the game offline: nothing is changed"); return TRUE; }
	if (!RedirectSaves()) { Log("save name not found: nothing is changed"); return TRUE; }
	CreateThread(nullptr, 0, Main, nullptr, 0, nullptr);
	return TRUE;
}
