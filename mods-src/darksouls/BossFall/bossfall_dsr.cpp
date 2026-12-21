// BOSSFALL for Dark Souls: Remastered, installed as dinput8.dll next to DarkSoulsRemastered.exe.
// It forwards DirectInput8Create to the system dinput8.dll and does NOTHING else unless the app left a
// valid request.txt in <game>\BossFall (same format as the Elden Ring mod):
//   until <unix seconds> / boss <name> / flag <id> <0|1> / item <category> <id> <qty> / bonfire <id> / done <flag> / autotest <win|lose>
// With a request: the save name becomes DRAKS0005.bf2 (the app copies the real .sl2 first), and once the
// player is in game the boss is brought back, items are given and the player travels to the bonfire.
// Game facts (patterns, offsets, flag layout) as documented by DSR-Gadget and SoulSplitter.
#include <windows.h>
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
static bool HookXInput() {
	auto base = (uint8_t*)GetModuleHandleA(nullptr);
	auto nt = (IMAGE_NT_HEADERS*)(base + ((IMAGE_DOS_HEADER*)base)->e_lfanew);
	auto& dir = nt->OptionalHeader.DataDirectory[IMAGE_DIRECTORY_ENTRY_IMPORT];
	for (auto d = (IMAGE_IMPORT_DESCRIPTOR*)(base + dir.VirtualAddress); d->Name; d++) {
		if (_stricmp((char*)base + d->Name, "XINPUT1_3.dll")) continue;
		auto names = (IMAGE_THUNK_DATA*)(base + (d->OriginalFirstThunk ? d->OriginalFirstThunk : d->FirstThunk));
		auto slots = (IMAGE_THUNK_DATA*)(base + d->FirstThunk);
		for (; names->u1.AddressOfData; names++, slots++) {
			bool byOrd = IMAGE_SNAP_BY_ORDINAL(names->u1.Ordinal);
			if (byOrd ? IMAGE_ORDINAL(names->u1.Ordinal) != 2 : strcmp(((IMAGE_IMPORT_BY_NAME*)(base + names->u1.AddressOfData))->Name, "XInputGetState")) continue;
			DWORD prot; VirtualProtect(&slots->u1.Function, sizeof(void*), PAGE_READWRITE, &prot);
			g_realXGetState = (XGetStateFn)slots->u1.Function; slots->u1.Function = (ULONG_PTR)FakeXGetState;
			VirtualProtect(&slots->u1.Function, sizeof(void*), prot, &prot);
			return true;
		}
	}
	return false;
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
	long long until = 0; std::string boss, autotest; int bonfire = 0; uint32_t done = 0;
	std::vector<std::pair<uint32_t, int>> flags;
	struct It { int cat, id, qty; }; std::vector<It> items;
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
		else if (k == "autotest") s >> g_req.autotest;
		else if (k == "flag") { uint32_t id; int v; s >> id >> v; g_req.flags.push_back({ id, v }); }
		else if (k == "item") { std::string c, id; int q; s >> c >> id >> q; g_req.items.push_back({ (int)strtoul(c.c_str(), nullptr, 0), (int)strtoul(id.c_str(), nullptr, 0), q }); }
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
	while (Hp() <= 0) Sleep(500);
	g_autoKeys = false; // in game: stop pressing OK (it would open the bonfire menu)
	Sleep(3000);
	Log("in game, hp %d, last bonfire %d", Hp(), Rd<int32_t>(Rd<uint8_t*>(pChrClassWarp), WARP_OFS));
	int set = 0; for (auto& f : g_req.flags) set += SetFlag(f.first, f.second != 0);
	Log("flags set %d/%zu", set, g_req.flags.size());
	for (auto& it : g_req.items) { Give(it.cat, it.id, it.qty); Sleep(100); }
	Log("items given %zu", g_req.items.size());
	if (g_req.bonfire) { Warp(g_req.bonfire); Log("warp %d", g_req.bonfire); }
	Sleep(15000);
	Log("after travel, hp %d", Hp());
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
	if (!g_req.autotest.empty()) { g_autoKeys = HookXInput(); Log("autotest pad: %s", g_autoKeys ? "hooked" : "XInput import not found"); }
	if (!RedirectSaves()) { Log("save name not found: nothing is changed"); return TRUE; }
	CreateThread(nullptr, 0, Main, nullptr, 0, nullptr);
	return TRUE;
}
