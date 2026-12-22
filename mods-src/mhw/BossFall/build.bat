@echo off
rem Builds dinput8.dll (the BOSSFALL mod for Monster Hunter: World) with the Visual Studio 2022 Build Tools.
call "C:\Program Files (x86)\Microsoft Visual Studio\2022\BuildTools\VC\Auxiliary\Build\vcvars64.bat" >nul
cd /d "%~dp0"
cl /nologo /O2 /EHsc /MT /LD /std:c++17 bossfall_mhw.cpp /Fe:dinput8.dll /link user32.lib ole32.lib d3d11.lib /NOLOGO /DEF:dinput8.def
