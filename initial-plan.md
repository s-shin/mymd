# Minimal Markdown Editor 設計ドキュメント

## 1. 概要・目的

ブラウザで開いてすぐ Markdown を書き始められ、ローカルに自動保存される**自分用の最小構成テキストエディタ**。

* **モチーフ:** StackEdit の手軽さ（ブラウザ完結・ローカル自動保存・即編集）
* **方針:** 不要な機能を削ぎ落とし、あとから自分好みに調整・差し替えしやすい軽量な構成を維持する
* **公開形態:** GitHub Pages でホスティングする静的 SPA

---

## 2. 技術スタック

| 項目 | 採用技術 | 選定理由 |
| :--- | :--- | :--- |
| ビルド / ツールチェーン | Vite / Vite+ (`vp`) + TypeScript | 軽量で設定が少なく、型チェック・ビルド・検証を統一しやすい |
| UI 層 | Vanilla TypeScript + CSS Variables | 単一ペイン中心の小規模アプリのためフレームワーク不要で最小構成にできる |
| メインエディタ | Milkdown（最小構成） | WYSIWYG で快適に編集しつつ、必要なプラグインだけ組み込める |
| ソース表示 | 素の `<textarea>` | 依存ゼロ。確認・貼り付け用途として割り切り、必要になれば後から差し替える |
| 永続化 | `localStorage` | 初期実装が単純。将来 IndexedDB へ移行できるようインターフェースを分離する |
| ホスティング | GitHub Pages | 静的ファイル配信のみで完結する |

### Milkdown の採用パッケージ

* `@milkdown/core`
* `@milkdown/preset-commonmark`
* `@milkdown/preset-gfm`（テーブル・チェックリスト等）
* `@milkdown/plugin-history`（Undo / Redo）
* `@milkdown/plugin-listener`（変更検知・自動保存トリガー）
* `@milkdown/utils`（`replaceAll` による内容差し替え）

---

## 3. UI / UX 設計

### レイアウト
* **完全シングルペイン**（サイドバーなし）
* 最小限のヘッダーを配置：
  * 左：現在のメモタイトル（クリックでクイックピッカーを開く）
  * 右：保存状態インジケータ、リッチ / ソース切替トグル、`.md` インポート・エクスポート

### 編集モード切替
* **リッチモード（デフォルト）:** Milkdown による直接編集（インライン入力変換対応）
* **ソースモード:** 素の `<textarea>` による生 Markdown の確認・編集・貼り付け
* 切替操作：ヘッダーのトグルボタン、または `Cmd/Ctrl + E`

### メモ切り替え（クイックピッカー）
* サイドバーの代わりにネイティブ `<dialog>` 要素のモーダルを使用
* 起動操作：ヘッダーのタイトルクリック、または `Cmd/Ctrl + K`
* 機能：
  * 更新日時（`updatedAt`）降順での一覧表示
  * 入力欄によるインクリメンタル検索（部分一致）
  * キーボード操作（`↑` / `↓` で選択、`Enter` で確定、`Esc` で閉じる）
  * 新規メモ作成・既存メモ削除

### キーボードショートカット

| ショートカット | 動作 |
| :--- | :--- |
| `Cmd/Ctrl + K` | クイックピッカーを開く / 閉じる |
| `Cmd/Ctrl + E` | リッチ表示 ⇄ ソース表示（`<textarea>`）を切り替え |
| `Esc` | クイックピッカーを閉じる |

---

## 4. データ設計・永続化

### 型定義（`src/types.ts`）

```ts
export type Note = {
  id: string;
  content: string; // Markdown 文字列
  updatedAt: number; // Unix timestamp (ms)
};

export type AppState = {
  activeNoteId: string;
  notes: Note[];
};
```

### 保存・管理ルール（`src/storage.ts`）
* **自動保存:** 入力停止から 300〜500ms のデバウンス後に `localStorage` へ書き込む
* **タイトル自動抽出:** 手動のタイトル入力欄は設けず、`content` 内の最初の非空行から先頭の `#` や箇条書き・簡易装飾を除去して表示名にする（全空行なら `"Untitled"`）
* **空メモの自動整理:** 別メモへ切り替える際、本文が空のまま残っている新規メモは配列から削除する
* **差し替え容易性:** `loadState()` / `saveState()` をモジュール内に閉じ込め、容量上限（一般に ~5MB 程度）が気になった際に IndexedDB（`idb-keyval` 等）へ移行しやすくする

### `.md` インポート / エクスポート
* **エクスポート:** 現在のメモ内容を `Blob` + `<a download="${safeTitle}.md">` でダウンロード
* **インポート:** `<input type="file" accept=".md,.txt">` とウィンドウへのドラッグ＆ドロップの両方を、共通の `createNoteFromText()` 処理に流す

---

## 5. ディレクトリ構成

```text
src/
├── main.ts            # エントリポイント・画面全体の配線とショートカット管理
├── style.css          # CSS Variables による配色・余白・シングルペインのレイアウト
├── types.ts           # Note / AppState の型定義
├── storage.ts         # localStorage の load / save、タイトル抽出、空メモ整理
├── editor.ts          # Milkdown の初期化・値取得・replaceAll による内容差し替え
├── source-view.ts     # 生 Markdown <textarea> の制御とモード切替時の同期
└── quick-picker.ts    # Cmd+K / タイトルクリックの <dialog> モーダル UI
```

---

## 6. 実装上の注意点

1. **プログラム的な内容反映時の保存ループ防止**
   * メモ切り替え時やソースモードからリッチモードへ戻る際、エディタは破棄せず `editor.action(replaceAll(markdown))` を使用する
   * `replaceAll()` 実行時に `listener`（`markdownUpdated`）が発火する場合があるため、`isSyncing` のようなフラグで一時的に保存処理・`updatedAt` 更新をスキップする
2. **モード間の同期**
   * リッチ → ソース切替時は、保持している最新の Markdown 文字列を `<textarea>` に流し込む
   * ソース → リッチ切替時は、`<textarea>` の値を `replaceAll()` で Milkdown へ反映する
3. **GitHub Pages 対応**
   * `vite.config.ts` の `base` にリポジトリ名（例: `base: '/<repo-name>/'`）を設定する
   * GitHub Actions（`actions/deploy-pages`）で `dist/` を配信する

---

## 7. 将来の拡張ポイント（スコープ外）

初期 MVP に含めず、運用しながら必要に応じて差し替え・追加を検討する項目：

* **ソース表示のシンタックスハイライト:** `<textarea>` から CodeMirror 6 へ `source-view.ts` のみ差し替え
* **保存容量の拡張:** `storage.ts` のバックエンドを IndexedDB へ変更
* **Markdown 拡張:** 数式（KaTeX）、図表（Mermaid）、コードブロックのハイライトなど
