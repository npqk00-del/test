#!/bin/bash
# Mac 用。お試し用のサンプルデータを入れます。
cd "$(dirname "$0")" || exit 1

if ! command -v node > /dev/null 2>&1; then
  echo "Node.js がインストールされていません。"
  echo "先に「起動.command」をダブルクリックして、案内に従ってください。"
  read -r -p "Enter キーで閉じます..." _
  exit 1
fi

cat <<'MSG'
==============================================================
 お試し用のサンプルデータを入れます
==============================================================

 【ご注意】今登録されているタスクと担当者は
           すべて消えて、サンプルに置き換わります。

 ・アプリ（起動.command のウィンドウ）は先に閉じておいてください。

MSG
read -r -p "続けますか？  y = 実行する / それ以外のキー = やめる : " answer
echo
if [ "$answer" = "y" ] || [ "$answer" = "Y" ]; then
  node scripts/seed.js --force
  echo
  echo "完了しました。「起動.command」からアプリをお使いください。"
else
  echo "中止しました。データは変更していません。"
fi
read -r -p "Enter キーで閉じます..." _
