// Starts Elden Ring Nightreign offline (nightreign.exe itself: no Easy Anti-Cheat) with BossFall.dll loaded before its first instruction:
//   BossFallLauncher.exe <path of nightreign.exe>
// Nothing is put next to the game's exe, so a normal launch and Seamless Co-op are not touched.
#include <windows.h>
#include <string>
int wmain(int n, wchar_t** a) {
	if (n < 2) return 1;
	std::wstring exe = a[1], dir = exe.substr(0, exe.find_last_of(L"\\/"));
	wchar_t dll[MAX_PATH]; GetModuleFileNameW(nullptr, dll, MAX_PATH);
	wcscpy_s(wcsrchr(dll, L'\\') + 1, 20, L"BossFall.dll");
	SetEnvironmentVariableW(L"SteamAppId", L"2622380"); SetEnvironmentVariableW(L"SteamGameId", L"2622380");
	STARTUPINFOW s = { sizeof s }; PROCESS_INFORMATION p;
	if (!CreateProcessW(exe.c_str(), nullptr, nullptr, nullptr, FALSE, CREATE_SUSPENDED, nullptr, dir.c_str(), &s, &p)) return 2;
	SIZE_T size = (wcslen(dll) + 1) * 2; DWORD loaded = 0;
	void* mem = VirtualAllocEx(p.hProcess, nullptr, size, MEM_COMMIT | MEM_RESERVE, PAGE_READWRITE);
	HANDLE t = mem && WriteProcessMemory(p.hProcess, mem, dll, size, nullptr) ? CreateRemoteThread(p.hProcess, nullptr, 0, (LPTHREAD_START_ROUTINE)LoadLibraryW, mem, 0, nullptr) : nullptr;
	if (t && WaitForSingleObject(t, 30000) == WAIT_OBJECT_0) GetExitCodeThread(t, &loaded);
	if (!loaded) { TerminateProcess(p.hProcess, 1); return 3; } // without the mod the player's own save would be used
	ResumeThread(p.hThread);
	return 0;
}
