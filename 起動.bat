@echo off
chcp 932 > nul
title 品質管理係 タスク管理アプリ
cd /d "%~dp0"

where node > nul 2>&1
if errorlevel 1 goto NONODE

echo アプリを起動しています。しばらくお待ちください...
echo.
set QC_OPEN_BROWSER=1
node server.js

echo.
echo アプリを終了しました。この画面は閉じてかまいません。
pause
exit /b

:NONODE
echo ==============================================================
echo  はじめに Node.js のインストールが必要です
echo ==============================================================
echo.
echo  このアプリを動かすには「Node.js」という無料ソフトが必要です。
echo  一度入れれば、次からはこのファイルをダブルクリックするだけです。
echo.
echo   1. これから開くページで「LTS」と書かれた方をダウンロード
echo   2. ダウンロードしたファイルを実行し、すべて「次へ」で進める
echo   3. インストールが終わったら、この画面を閉じる
echo   4. もう一度「起動.bat」をダブルクリック
echo.
echo  何かキーを押すと、ダウンロードページを開きます。
pause > nul
start "" https://nodejs.org/ja/
exit /b
