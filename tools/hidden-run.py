# Runs a command on a hidden Windows desktop, so its windows never show up nor take the focus:
#   python tools/hidden-run.py [seconds] <program> [args...]     (prints what the command wrote)
import ctypes as C, ctypes.wintypes as W, os, subprocess, sys, tempfile
class SI(C.Structure): _fields_ = [('cb', W.DWORD), ('r', W.LPWSTR), ('desk', W.LPWSTR), ('rest', C.c_byte * 80)]
class PI(C.Structure): _fields_ = [('p', W.HANDLE), ('t', W.HANDLE), ('pid', W.DWORD), ('tid', W.DWORD)]
args, limit = sys.argv[1:], 60
if args[0].isdigit(): limit = int(args.pop(0))
args[0] = os.path.normpath(args[0]) # cmd.exe wants backslashes
u, k = C.WinDLL('user32'), C.WinDLL('kernel32')
u.CreateDesktopW.restype = W.HANDLE; u.CreateDesktopW.argtypes = [W.LPCWSTR, C.c_void_p, C.c_void_p, W.DWORD, W.DWORD, C.c_void_p]
k.WaitForSingleObject.argtypes = [W.HANDLE, W.DWORD]
if not u.CreateDesktopW('bossfall_app_test', None, None, 0, 0x10000000, None): sys.exit('no hidden desktop: test refused')
out = os.path.join(tempfile.gettempdir(), f'bossfall-hidden-{os.getpid()}.txt')
s, p = SI(), PI(); s.cb = C.sizeof(s); s.desk = 'bossfall_app_test'
line = C.create_unicode_buffer(f'cmd /d /s /c "{subprocess.list2cmdline(args)} > "{out}" 2>&1"')
if not k.CreateProcessW(None, line, None, None, False, 0x08000000, None, None, C.byref(s), C.byref(p)): sys.exit('not started')
if k.WaitForSingleObject(p.p, limit * 1000): subprocess.run(['taskkill', '/F', '/T', '/PID', str(p.pid)], capture_output=True); print('TIME OUT')
sys.stdout.reconfigure(encoding='utf-8'); print(open(out, encoding='utf-8', errors='replace').read()); os.remove(out)
