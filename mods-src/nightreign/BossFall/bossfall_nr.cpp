// BOSSFALL for Elden Ring Nightreign 1.3.3: loaded by BossFallLauncher.exe, offline, without Easy Anti-Cheat.
// The app writes request.txt next to this DLL, one command per line:
//   until <unix seconds>     the request expires
//   boss <name>              echoed in result.json
//   night <0-7>              the game's number of that Nightlord
//   hero <1-10>              the Nightfarer to play
//   weapon <slot 0-5> <id>   EquipParamCustomWeapon row (even slots: left hand, odd: right hand)
//   talisman <id>, item <id> <count>, flasks <count>
//   noachievements           Steam is never told about an unlock
//   autotest <done|lost|look> self-test: the boss or the player dies by itself, no sound, hidden desktop, pad.txt = key held (DIK code, hex), shot.txt = take a picture
// The mod goes through the title screen, changes the Nightfarer in the Roundtable Hold, warps straight to the arena of day 3
// (the game itself sets level 15 there), gives the gear, and writes { "done": boss } or { "lost": boss } in result.json.
// Saves: the game uses NR0000.bf2 (a copy the app makes) instead of NR0000.sl2. Log: bossfall.log.
#include <windows.h>
#include <objbase.h>
#define DIRECTINPUT_VERSION 0x0800
#include <dinput.h>
#include <mmdeviceapi.h>
#include <d3d12.h>
#include <dxgi1_4.h>
#include "../../shared/no_achievements.h"
#include <cstdint>
#include <cstdio>
#include <string>
#include <fstream>
#include <sstream>
#include <ctime>
#include <vector>

static std::string g_dir;
static FILE* g_log;
static void Log(const char* fmt, ...) {
	if (!g_log) return;
	va_list a; va_start(a, fmt);
	SYSTEMTIME t; GetLocalTime(&t);
	fprintf(g_log, "[%02d:%02d:%02d.%03d] ", t.wHour, t.wMinute, t.wSecond, t.wMilliseconds);
	vfprintf(g_log, fmt, a); fputc('\n', g_log); fflush(g_log);
	va_end(a);
}
struct Pair { int a = 0, b = 0; };
static struct { long long until = 0; std::string boss, autotest; bool noAch = false; int night = -1, hero = 0, flasks = 0; std::vector<Pair> weapons, items; std::vector<int> talismans; } g_req;
static bool ReadRequest() {
	std::string f = g_dir + "\\request.txt"; std::ifstream in(f);
	for (std::string line; std::getline(in, line); ) {
		std::istringstream s(line); std::string k; s >> k;
		if (k == "until") s >> g_req.until;
		else if (k == "boss") std::getline(s >> std::ws, g_req.boss);
		else if (k == "autotest") s >> g_req.autotest;
		else if (k == "night") s >> g_req.night;
		else if (k == "hero") s >> g_req.hero;
		else if (k == "flasks") s >> g_req.flasks;
		else if (k == "weapon") { Pair p; if (s >> p.a >> p.b && p.a >= 0 && p.a < 6) g_req.weapons.push_back(p); }
		else if (k == "item") { Pair p; if (s >> p.a >> p.b) g_req.items.push_back(p); }
		else if (k == "talisman") { int t; if (s >> t && g_req.talismans.size() < 2) g_req.talismans.push_back(t); }
		else if (k == "noachievements") g_req.noAch = true;
	}
	in.close(); DeleteFileA(f.c_str()); // used once
	return g_req.until >= (long long)time(nullptr) && g_req.night >= 0 && g_req.night <= 7 && g_req.hero >= 1 && g_req.hero <= 10;
}

// ---------- saves: every ".sl2" of the program becomes ".bf2" ----------
static bool RedirectSaves() {
	auto base = (uint8_t*)GetModuleHandleA(nullptr); auto nt = (IMAGE_NT_HEADERS*)(base + ((IMAGE_DOS_HEADER*)base)->e_lfanew);
	auto s = IMAGE_FIRST_SECTION(nt); int n = 0;
	for (int i = 0; i < nt->FileHeader.NumberOfSections; i++, s++) {
		if (strncmp((char*)s->Name, ".rdata", 8) && strncmp((char*)s->Name, ".data", 8)) continue;
		for (uint8_t *a = base + s->VirtualAddress, *end = a + s->Misc.VirtualSize - 8; a < end; a += 2) {
			if (memcmp(a, L".sl2", 8)) continue;
			DWORD old; VirtualProtect(a, 8, PAGE_READWRITE, &old); memcpy(a, L".bf2", 8); VirtualProtect(a, 8, old, &old); n++;
		}
	}
	Log("save redirect: %d", n);
	return n > 0;
}

// Replaces a Windows function for this process only (the original is lost).
static bool Replace(const char* dll, const char* name, void* to) {
	auto fn = (uint8_t*)GetProcAddress(LoadLibraryA(dll), name); DWORD old;
	if (!fn || !VirtualProtect(fn, 12, PAGE_EXECUTE_READWRITE, &old)) { Log("cannot replace %s", name); return false; }
	uint8_t jump[12] = { 0x48, 0xB8, 0, 0, 0, 0, 0, 0, 0, 0, 0xFF, 0xE0 }; memcpy(jump + 2, &to, 8); // mov rax, to; jmp rax
	memcpy(fn, jump, 12); VirtualProtect(fn, 12, old, &old);
	return true;
}
static bool Swap(void* at, void* to, void** was) { // one entry of a function table
	DWORD old; if (!VirtualProtect(at, 8, PAGE_READWRITE, &old)) return false;
	if (was) *was = *(void**)at; *(void**)at = to; VirtualProtect(at, 8, old, &old); return true;
}

// One function the game imports (by name, or by number for XInput) becomes ours.
static bool Import(const char* dll, const char* name, WORD number, void* to, void** was) {
	auto base = (uint8_t*)GetModuleHandleA(nullptr); auto nt = (IMAGE_NT_HEADERS*)(base + ((IMAGE_DOS_HEADER*)base)->e_lfanew);
	auto d = (IMAGE_IMPORT_DESCRIPTOR*)(base + nt->OptionalHeader.DataDirectory[IMAGE_DIRECTORY_ENTRY_IMPORT].VirtualAddress);
	for (; d->Name; d++) {
		if (_stricmp((char*)base + d->Name, dll)) continue;
		auto names = (IMAGE_THUNK_DATA*)(base + (d->OriginalFirstThunk ? d->OriginalFirstThunk : d->FirstThunk)), slots = (IMAGE_THUNK_DATA*)(base + d->FirstThunk);
		for (; names->u1.AddressOfData; names++, slots++)
			if (IMAGE_SNAP_BY_ORDINAL(names->u1.Ordinal) ? IMAGE_ORDINAL(names->u1.Ordinal) == number : !strcmp(((IMAGE_IMPORT_BY_NAME*)(base + names->u1.AddressOfData))->Name, name)) return Swap(&slots->u1.Function, to, was);
	}
	Log("%s is not imported", name); return false;
}

// ---------- the keyboard: the mod presses keys for the player (DirectInput) ----------
static volatile BYTE g_key; // key held by the mod (DIK code), 0 = none
typedef HRESULT(WINAPI* GetStateFn)(IDirectInputDevice8W*, DWORD, void*);
typedef HRESULT(WINAPI* AcquireFn)(IDirectInputDevice8W*);
typedef HRESULT(WINAPI* CreateDeviceFn)(IDirectInput8W*, REFGUID, IDirectInputDevice8W**, IUnknown*);
static GetStateFn g_getState; static AcquireFn g_acquire; static CreateDeviceFn g_createDevice;
static HRESULT WINAPI MyGetState(IDirectInputDevice8W* d, DWORD size, void* out) {
	HRESULT r = g_getState(d, size, out);
	if (size != 256) return r;
	if (FAILED(r) && (g_key || !g_req.autotest.empty())) { memset(out, 0, 256); r = DI_OK; } // not the active window
	if (g_key) ((BYTE*)out)[g_key] = 0x80;
	return r;
}
static HRESULT WINAPI MyAcquire(IDirectInputDevice8W* d) { g_acquire(d); return DI_OK; }
// The hidden desktop of the test has no foreground: the devices are read in the background.
static HRESULT(WINAPI* g_level)(IDirectInputDevice8W*, HWND, DWORD);
static HRESULT WINAPI MyLevel(IDirectInputDevice8W* d, HWND w, DWORD) { HRESULT r = g_level(d, w, DISCL_BACKGROUND | DISCL_NONEXCLUSIVE); if (FAILED(r)) Log("cooperative level %lx", r); return DI_OK; }
static HRESULT WINAPI MyCreateDevice(IDirectInput8W* di, REFGUID id, IDirectInputDevice8W** out, IUnknown* u) {
	HRESULT r = g_createDevice(di, id, out, u);
	// only the keyboard; its table is its own, so the originals can be kept in single variables
	static bool done; if (SUCCEEDED(r) && !done && id.Data1 == 0x6F1D2B61) { // GUID_SysKeyboard
		done = true; void** t = *(void***)*out; Swap(&t[9], (void*)MyGetState, (void**)&g_getState);
		if (!g_req.autotest.empty()) { Swap(&t[7], (void*)MyAcquire, (void**)&g_acquire); Swap(&t[13], (void*)MyLevel, (void**)&g_level); }
		Log("keyboard ready");
	}
	return r;
}
static decltype(&DirectInput8Create) g_diCreate;
static HRESULT WINAPI MyDICreate(HINSTANCE h, DWORD v, REFIID iid, void** out, IUnknown* u) {
	HRESULT r = g_diCreate(h, v, iid, out, u);
	if (SUCCEEDED(r) && !g_createDevice) Swap(&(*(void***)*out)[3], (void*)MyCreateDevice, (void**)&g_createDevice);
	return r;
}

// ---------- the fight (addresses of Nightreign 1.3.3, from NightfarerTool, MIT) ----------
static uint8_t* g_base;
static const DWORD EXE_STAMP = 0x69e0dc2a, EXE_SIZE = 0x7c5d600;
template <class T> static bool Read(uintptr_t a, T* out) { __try { *out = *(T*)a; return true; } __except (EXCEPTION_EXECUTE_HANDLER) { return false; } }
static uintptr_t Ptr(uintptr_t a) { uintptr_t v = 0; return a && Read(a, &v) ? v : 0; }
static uintptr_t Global(uint32_t rva) { return Ptr((uintptr_t)g_base + rva); }
template <class... A> static uintptr_t Call(uint32_t rva, A... a) { return ((uintptr_t(*)(A...))(g_base + rva))(a...); }
static uintptr_t Data() { return Global(0x3C078D0); }                 // GameDataMan
static uintptr_t Me() { return Ptr(Data() + 8); }                     // the player's level, hero, inventory
static uintptr_t Player() { uintptr_t w = Global(0x3C0F0A8); return w ? Ptr(w + 0x174E8) : 0; }
static uintptr_t Health(uintptr_t chr) { uintptr_t d = Ptr(Ptr(chr + 0x1B8)); return d ? d + 0x140 : 0; }
static int Map(uintptr_t player) { int m = 0; return player && Read(player + 0x5E0, &m) ? m : 0; }
static bool Flag(uint32_t id) { uintptr_t m = Global(0x3C115A8); return m && (Call(0x60CE40, m, id) & 0xFF); }

// One instruction of the game's event scripts, run now.
static void Script(int group, int cmd, const void* args, size_t size) {
	alignas(16) uint8_t ins[0x400] = {}, a[16] = {}, b[16] = {}, c[16] = {}, arg[64] = {};
	struct { int group, cmd; uint64_t rest[8]; } what = { group, cmd };
	*(short*)(a + 4) = -1; memcpy(arg, args, size);
	Call(0x5AAAA0, ins, a, b, c, 0ull, 0, -1, -1);
	*(void**)(ins + 0xC0) = &what; *(void**)(ins + 0xC8) = arg;
	((void(*)(uintptr_t, float, void*))(g_base + 0x587470))(Ptr(Global(0x3C10D08) + 0x28), 0.02f, ins);
	(*(void(***)(void*, int))ins)[0](ins, 0);
}
// Outside an expedition the game takes every place for the training ground: at each frame it gives the endless health, stamina and skills
// chosen in the training options (8 bytes in the save data), unless the player wears effect 103420, as in the story's real fight in the Hold.
static bool Training(uintptr_t player) { return Call(0x8262B0, &player) & 0xFF; }
static void NoTraining(uintptr_t player) {
	uintptr_t options = Ptr(Data() + 0xA8); if (options) memset((void*)(options + 0x1020), 0, 5), *(uint8_t*)(options + 0x1027) = 0;
	if (!player || !Training(player)) return;
	Call(0x1FC470); // the game's own function: with every option off, it takes back what it gave
	Call(0x3C7FD0, player, 103420, 0);
}
static void SetLevel(int level) { uintptr_t me = Me(); Call(0x209E20, me, level); *(int*)(me + 0x10C) = level; Call(0x20DCD0, me); }
static void SetFlag(int id, int on) { int a[3] = { 0, id, on }; Script(2003, 69, a, sizeof a); }

struct Item { uint32_t id; uint8_t mid[0x44]; short count, one; int zero; uint8_t rest[0x40]; };
static void Give() {
	uintptr_t me = Me(), bag = me + 0x1D8, giver = Global(0x3C10B68); int out[8];
	for (auto& w : g_req.weapons) {
		alignas(16) uint8_t row[32] = {}; Item it = {}; Call(0xE747F0, row, w.b);
		if (!*(void**)(row + 8)) { Log("no weapon %d", w.b); continue; }
		int old = (int)Call(0x1F2130, bag, w.a), was = (int)Call(0x1F14E0, bag, w.a);
		if (old >= 0 && was != -1 && was != 110000) Call(0x1F3E90, bag, old, -1, 1); // 110000: bare hands
		Call(0xE74980, row, &it, 1, 0); it.count = 1; it.one = -1; it.zero = 0; memset(out, 0, sizeof out);
		bool ok = Call(0x57A470, giver, &it, w.a, 0, out, out + 2) & 0xFF;
		Log("weapon %d in slot %d: %d", w.b, w.a, ok);
	}
	auto fill = [&](Item& it, uint32_t id, int category, int n) { Call(0x6C0C10, &it); it.id = id | category << 28; it.count = (short)n; it.one = -1; it.zero = 0; memset(out, 0, sizeof out); };
	int n = 0;
	for (int t : g_req.talismans) { Item it = {}; fill(it, t, 2, 1); bool ok = Call(0x57A470, giver, &it, 0x2B - n++, 0, out, out + 2) & 0xFF; Log("talisman %d: %d", t, ok); }
	auto goods = [&](int id, int count) { Item it = {}; fill(it, id, 4, count); bool ok = Call(0x57A0F0, giver, &it, 0, out, out + 2, out + 3) & 0xFF; Log("item %d x%d: %d", id, count, ok); };
	for (auto& i : g_req.items) goods(i.a, i.b);
	// The game went from level 1 to 15: its resistance meters would start partly full (7 current values, then their 7 maximums).
	if (auto r = Ptr(Ptr(Player() + 0x1B8) + 0x20)) memcpy((void*)(r + 0x10), (void*)(r + 0x2C), 28);
	auto& most = *(uint8_t*)(me + 0xFF); // most flasks the player can carry
	if (g_req.flasks > most) { int more = g_req.flasks - most; most = (uint8_t)g_req.flasks; goods(1001, more); }
}
static uintptr_t Boss(bool kill = false) { // the first Nightlord of the arena (some are two); the self-test kills them all
	uintptr_t w = Global(0x3C0F0A8), a = w ? Ptr(w + 0x17B98) : 0, end = w ? Ptr(w + 0x17BA0) : 0;
	for (int i = 0; a && a < end && i < 400; a += 8, i++) { uintptr_t c = Ptr(a); int id = 0; if (c > 0x10000 && Read(c + 0x214, &id) && (id / 100 == 190008 || id / 100 == 180008) && Health(c)) { if (!kill) return c; *(int*)Health(c) = 0; } }
	return 0;
}
static void Result(const char* how) {
	std::ofstream(g_dir + "\\result.json") << "{\"" << how << "\": \"" << g_req.boss << "\"}"; Log("result: %s", how);
}

static void Step() { // on the game's own window thread, once per frame
	static enum { TITLE, WARP, ARRIVE, GEAR, FIGHT, OVER } s = TITLE; static DWORD t, last, zero, refill;
	DWORD now = GetTickCount(); if (now - last < 50) return; last = now;
	uintptr_t p = Player(), hp = p ? Health(p) : 0; int map = Map(p), life = 0; if (hp) Read(hp, &life);
	const int arena = g_req.night == 7 ? 18 : 19;
	switch (s) {
	case TITLE: {
		// "press a key", the offline messages, then "Continue": whichever of these keys confirms (it can be changed in the options)
		static const BYTE keys[] = { DIK_F, DIK_E, DIK_RETURN };
		g_key = !p && now % 500 < 200 ? keys[now / 500 % 3] : 0;
		if (!p || !life || map != 0x0A000000) t = now;
		else if (now - t > 1500) { s = WARP; Log("Roundtable Hold"); }
		break; }
	case WARP: {
		uintptr_t me = Me(); int level = *(int*)(me + 0x68);
		Call(0x202AA0, Data(), me, 50000 + 100 * (g_req.hero - 1)); SetLevel(level);
		for (int f : { 7510, 7511, 7512, 7513, 7516, 7522, 7523, 7530 }) SetFlag(f, 0); // a fight from before
		*(uint8_t*)(Data() + 0xDF) = (uint8_t)g_req.night;
		struct { uint8_t map[4]; int entry; } to = { { (uint8_t)arena }, arena * 1000000 + 2200 }; Script(2003, 93, &to, sizeof to);
		Log("hero %d, warp to night %d", g_req.hero, g_req.night); s = ARRIVE; t = now; break; }
	case ARRIVE:
		if (map == arena << 24 && life && Boss()) { s = GEAR; t = now; }
		else if (now - t > 60000) { Log("never arrived (map %08x)", map); s = OVER; }
		break;
	case GEAR:
		if (now - t < 1500) break; // the screen is still black
		NoTraining(p); Give(); SetFlag(7510, 1); // what the arena's door does: the Nightlord wakes up when the player comes near
		{ int bhp = 0, level = 0; Read(Health(Boss()), &bhp); Read(Me() + 0x68, &level); Log("in the arena: level %d, health %d, Nightlord %d", level, life, bhp); }
		s = FIGHT; t = now; zero = 0; break;
	case FIGHT:
		if (life > 0) NoTraining(p);
		// Leaving the training ground's rules also puts the player back to level 1.
		if (int level = *(int*)(Me() + 0x68); life > 0 && level < 15) { SetLevel(15); refill = now; Log("level %d: back to 15", level); }
		if (refill && life > 0 && now - refill > 200) { refill = 0; ((int*)hp)[0] = ((int*)hp)[1]; } // health, then its maximum
		{ static bool said; if (!said && now - t > 2000 && hp) { said = true; Log("training mode: %d", Training(p)); } }
		if (!g_req.autotest.empty() && hp) { // self-test: health taken away must stay away
			static int left; int* h = (int*)hp;
			if (!left && now - t > 3000) *h = left = *h / 2;
			static bool told; if (!told && now - t > 11000) { told = true; Log("health lost stays lost: %d (%d, then %d of %d, level %d)", *h <= left, left, *h, h[1], *(int*)(Me() + 0x68)); }
		}
		if (Flag(7513) || Flag(7512)) { Result("done"); s = OVER; break; }
		if (map == arena << 24 && hp && life > 0) zero = 0; else if (!zero) zero = now;
		if (zero && now - zero > 2500) { Result("lost"); s = OVER; break; } // dead, or left the arena
		if (now - t > 12000 && g_req.autotest == "lost" && hp) *(int*)hp = 0;
		if (now - t > 12000 && g_req.autotest == "done") Boss(true);
		break;
	case OVER: g_key = 0; break;
	}
}
static decltype(&PeekMessageW) g_peek;
static BOOL WINAPI MyPeek(LPMSG m, HWND w, UINT a, UINT b, UINT c) {
	static const DWORD thread = GetCurrentThreadId(); static bool in;
	if (thread == GetCurrentThreadId() && !in && g_req.autotest != "hand") { in = true; Step(); in = false; }
	return g_peek(m, w, a, b, c);
}

// ---------- self-test ----------
static HWND WINAPI FakeActive();
static HWND WINAPI FakeActive() {
	static HWND own;
	if (!own) EnumWindows([](HWND h, LPARAM) -> BOOL { DWORD p; GetWindowThreadProcessId(h, &p); if (p != GetCurrentProcessId() || !IsWindowVisible(h)) return TRUE; own = h; return FALSE; }, 0);
	return own;
}
// The test never holds or moves the player's mouse.
static BOOL WINAPI NoClip(const RECT*) { return TRUE; }
static BOOL WINAPI NoMove(int, int) { return TRUE; }
// No sound: the game is told that this PC has no sound device.
static HRESULT WINAPI NoSound(REFCLSID c, LPUNKNOWN outer, DWORD ctx, REFIID iid, LPVOID* out) {
	*out = nullptr;
	if (c == __uuidof(MMDeviceEnumerator)) return REGDB_E_CLASSNOTREG;
	MULTI_QI q = { &iid, nullptr, S_OK };
	HRESULT r = CoCreateInstanceEx(c, outer, ctx, nullptr, 1, &q);
	*out = q.pItf; return FAILED(r) ? r : q.hr;
}
// Pictures (a hidden desktop cannot be captured): when shot.txt appears, the next frame goes to shot.raw.
static ID3D12CommandQueue* g_queue;
static HRESULT(WINAPI* g_create)(IDXGIFactory2*, IUnknown*, HWND, const DXGI_SWAP_CHAIN_DESC1*, const DXGI_SWAP_CHAIN_FULLSCREEN_DESC*, IDXGIOutput*, IDXGISwapChain1**);
static HRESULT(WINAPI* g_create0)(IDXGIFactory*, IUnknown*, DXGI_SWAP_CHAIN_DESC*, IDXGISwapChain**);
static HRESULT(WINAPI* g_present)(IDXGISwapChain*, UINT, UINT);
static HRESULT(WINAPI* g_present1)(IDXGISwapChain1*, UINT, UINT, const DXGI_PRESENT_PARAMETERS*);
static void Picture(IDXGISwapChain* sc) {
	static DWORD last;
	if (GetTickCount() - last < 200) return;
	last = GetTickCount();
	IDXGISwapChain3* sc3; ID3D12Resource *back, *copy; ID3D12Device* dev; ID3D12CommandAllocator* al; ID3D12GraphicsCommandList* li; ID3D12Fence* fe;
	if (!g_queue || !DeleteFileA((g_dir + "\\shot.txt").c_str())) return;
	if (FAILED(sc->QueryInterface(&sc3)) || FAILED(sc3->GetBuffer(sc3->GetCurrentBackBufferIndex(), IID_PPV_ARGS(&back))) || FAILED(back->GetDevice(IID_PPV_ARGS(&dev)))) return Log("no picture");
	auto d = back->GetDesc(); D3D12_PLACED_SUBRESOURCE_FOOTPRINT fp; UINT64 size;
	dev->GetCopyableFootprints(&d, 0, 1, 0, &fp, nullptr, nullptr, &size);
	D3D12_HEAP_PROPERTIES hp = { D3D12_HEAP_TYPE_READBACK }; D3D12_RESOURCE_DESC bd = { D3D12_RESOURCE_DIMENSION_BUFFER, 0, size, 1, 1, 1, DXGI_FORMAT_UNKNOWN, { 1, 0 }, D3D12_TEXTURE_LAYOUT_ROW_MAJOR };
	if (FAILED(dev->CreateCommittedResource(&hp, D3D12_HEAP_FLAG_NONE, &bd, D3D12_RESOURCE_STATE_COPY_DEST, nullptr, IID_PPV_ARGS(&copy))) || FAILED(dev->CreateCommandAllocator(D3D12_COMMAND_LIST_TYPE_DIRECT, IID_PPV_ARGS(&al)))
		|| FAILED(dev->CreateCommandList(0, D3D12_COMMAND_LIST_TYPE_DIRECT, al, nullptr, IID_PPV_ARGS(&li))) || FAILED(dev->CreateFence(0, D3D12_FENCE_FLAG_NONE, IID_PPV_ARGS(&fe)))) return Log("no picture");
	D3D12_RESOURCE_BARRIER b = {}; b.Transition = { back, 0, D3D12_RESOURCE_STATE_PRESENT, D3D12_RESOURCE_STATE_COPY_SOURCE };
	D3D12_TEXTURE_COPY_LOCATION to = { copy, D3D12_TEXTURE_COPY_TYPE_PLACED_FOOTPRINT }, from = { back, D3D12_TEXTURE_COPY_TYPE_SUBRESOURCE_INDEX }; to.PlacedFootprint = fp;
	li->ResourceBarrier(1, &b); li->CopyTextureRegion(&to, 0, 0, 0, &from, nullptr); std::swap(b.Transition.StateBefore, b.Transition.StateAfter); li->ResourceBarrier(1, &b); li->Close();
	ID3D12CommandList* l = li; g_queue->ExecuteCommandLists(1, &l); g_queue->Signal(fe, 1);
	for (int i = 0; i < 2000 && fe->GetCompletedValue() < 1; i++) Sleep(1);
	uint8_t* m; if (fe->GetCompletedValue() == 1 && SUCCEEDED(copy->Map(0, nullptr, (void**)&m))) {
		if (FILE* f = fopen((g_dir + "\\shot.raw").c_str(), "wb")) { int h[3] = { (int)d.Width, (int)d.Height, (int)d.Format }; fwrite(h, 4, 3, f); for (UINT y = 0; y < d.Height; y++) fwrite(m + y * fp.Footprint.RowPitch, 4, (size_t)d.Width, f); fclose(f); }
		copy->Unmap(0, nullptr); std::ofstream(g_dir + "\\shot.ok") << 1;
		fe->Release(); li->Release(); al->Release(); copy->Release();
	}
	dev->Release(); back->Release(); sc3->Release();
}
static HRESULT WINAPI MyPresent(IDXGISwapChain* sc, UINT a, UINT b) { Picture(sc); return g_present(sc, a, b); }
static HRESULT WINAPI MyPresent1(IDXGISwapChain1* sc, UINT a, UINT b, const DXGI_PRESENT_PARAMETERS* c) { Picture(sc); return g_present1(sc, a, b, c); }
static void Watch(IUnknown* queue, IDXGISwapChain* sc) {
	static bool done; if (done || FAILED(queue->QueryInterface(&g_queue))) return;
	done = true; void** t = *(void***)sc; Swap(&t[8], (void*)MyPresent, (void**)&g_present); Swap(&t[22], (void*)MyPresent1, (void**)&g_present1); Log("pictures ready");
}
static HRESULT WINAPI MyCreate(IDXGIFactory2* f, IUnknown* q, HWND w, const DXGI_SWAP_CHAIN_DESC1* d, const DXGI_SWAP_CHAIN_FULLSCREEN_DESC* fd, IDXGIOutput* o, IDXGISwapChain1** sc) {
	HRESULT r = g_create(f, q, w, d, fd, o, sc); if (SUCCEEDED(r)) Watch(q, *sc); return r;
}
static HRESULT WINAPI MyCreate0(IDXGIFactory* f, IUnknown* q, DXGI_SWAP_CHAIN_DESC* d, IDXGISwapChain** sc) {
	HRESULT r = g_create0(f, q, d, sc); if (SUCCEEDED(r)) Watch(q, *sc); return r;
}
static void HookPictures() { // the function table is shared by every factory
	IDXGIFactory2* f; if (FAILED(CreateDXGIFactory1(IID_PPV_ARGS(&f)))) return Log("no picture hook");
	void** t = *(void***)f; Swap(&t[10], (void*)MyCreate0, (void**)&g_create0); Swap(&t[15], (void*)MyCreate, (void**)&g_create); f->Release();
}

static DWORD WINAPI Main(void*) {
	if (!g_req.autotest.empty()) HookPictures();
	for (bool blocked = false; ; Sleep(50)) {
		if (!g_req.autotest.empty()) { int k = 0; std::ifstream in(g_dir + "\\pad.txt"); if (in >> std::hex >> k) g_key = (BYTE)k; }
		if (g_req.noAch && !blocked && (blocked = NoAchievements())) Log("achievements blocked");
	}
}

BOOL WINAPI DllMain(HINSTANCE h, DWORD reason, void*) {
	if (reason != DLL_PROCESS_ATTACH) return TRUE;
	char path[MAX_PATH]; GetModuleFileNameA(h, path, MAX_PATH);
	g_dir = path; g_dir.resize(g_dir.find_last_of("\\/"));
	g_log = _fsopen((g_dir + "\\bossfall.log").c_str(), "w", _SH_DENYNO);
	if (!ReadRequest()) { Log("no valid request"); return FALSE; } // the launcher then closes the game
	Log("request %s", g_req.boss.c_str());
	g_base = (uint8_t*)GetModuleHandleA(nullptr); auto nt = (IMAGE_NT_HEADERS*)(g_base + ((IMAGE_DOS_HEADER*)g_base)->e_lfanew);
	if (nt->FileHeader.TimeDateStamp != EXE_STAMP || nt->OptionalHeader.SizeOfImage != EXE_SIZE) { Log("this is not Nightreign 1.3.3"); return FALSE; }
	if (!RedirectSaves() || !Import("USER32.dll", "PeekMessageW", 0, MyPeek, (void**)&g_peek) || !Import("DINPUT8.dll", "DirectInput8Create", 0, MyDICreate, (void**)&g_diCreate)) return FALSE;
	if (!g_req.autotest.empty() && !(Replace("combase.dll", "CoCreateInstance", NoSound) && Import("USER32.dll", "GetForegroundWindow", 0, FakeActive, nullptr) && Import("USER32.dll", "GetActiveWindow", 0, FakeActive, nullptr) && Replace("user32.dll", "ClipCursor", NoClip) && Replace("user32.dll", "SetCursorPos", NoMove))) return FALSE;
	CreateThread(nullptr, 0, Main, nullptr, 0, nullptr);
	return TRUE;
}
