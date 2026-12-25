@echo off
rem Builds BossFall.dll and BossFallLauncher.exe (Elden Ring Nightreign) with the Visual Studio 2022 Build Tools.
call "C:\Program Files (x86)\Microsoft Visual Studio\2022\BuildTools\VC\Auxiliary\Build\vcvars64.bat" >nul
cd /d "%~dp0"
cl /nologo /O2 /EHsc /MT /LD /std:c++17 bossfall_nr.cpp /Fe:BossFall.dll /link user32.lib ole32.lib dxgi.lib d3d12.lib dxguid.lib /NOLOGO
cl /nologo /O2 /EHsc /MT /std:c++17 launcher.cpp /Fe:BossFallLauncher.exe /link /SUBSYSTEM:WINDOWS /ENTRY:wmainCRTStartup /NOLOGO
