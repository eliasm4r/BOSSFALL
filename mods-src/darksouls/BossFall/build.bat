@echo off
rem Builds dinput8.dll (the BOSSFALL mod for Dark Souls: Remastered) with the Visual Studio 2022 Build Tools.
call "C:\Program Files (x86)\Microsoft Visual Studio\2022\BuildTools\VC\Auxiliary\Build\vcvars64.bat" >nul
cd /d "%~dp0"
cl /nologo /O2 /EHsc /MT /LD /std:c++17 bossfall_dsr.cpp /Fe:dinput8.dll /link user32.lib /NOLOGO /DEF:dinput8.def
