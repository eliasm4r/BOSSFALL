@echo off
rem Builds BossFall.dll (x64) with the Visual Studio 2022 Build Tools.
call "C:\Program Files (x86)\Microsoft Visual Studio\2022\BuildTools\VC\Auxiliary\Build\vcvars64.bat" >nul
cd /d "%~dp0"
cl /nologo /O2 /EHsc /MT /LD /std:c++17 bossfall.cpp /Fe:BossFall.dll /link /NOLOGO
