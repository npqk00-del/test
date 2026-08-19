@echo off
chcp 932 > nul
title サンプルデータの投入
cd /d "%~dp0"

where node > nul 2>&1
if errorlevel 1 goto NONODE

echo ==============================================================
echo  お試し用のサンプルデータを入れます
echo ==============================================================
echo.
echo  【ご注意】今登録されているタスクと担当者は
echo            すべて消えて、サンプルに置き換わります。
echo.
echo  ・アプリ（起動.bat の黒い画面）は先に閉じておいてください。
echo.
set /p ANSWER="続けますか？  y = 実行する / それ以外のキー = やめる : "
if /i not "%ANSWER%"=="y" goto CANCEL

echo.
node scripts/seed.js --force
echo.
echo 完了しました。「起動.bat」からアプリをお使いください。
pause
exit /b

:CANCEL
echo.
echo 中止しました。データは変更していません。
pause
exit /b

:NONODE
echo Node.js がインストールされていません。
echo 先に「起動.bat」をダブルクリックして、案内に従ってください。
pause
exit /b
