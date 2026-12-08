# 採点サイト ファイル対応表（16ファイル）

ファイル名一覧は 2026-12-07 に本人から受領。役割はファイル名と元の単一HTMLの構造からの推定
（全15ファイル実物確認済み、2026-12-07）。

| ファイル | 役割 | こういう変更のとき触る |
|---|---|---|
| index.html | 骨組み、フォント・各ファイルの読み込み ※実物確認済み（18行、style.cssとフォント Zen Maru Gothic／Zen Kaku Gothic New、入口は js/app.js を module 読み込み） | 読み込むファイルやフォントを増やすとき。第1弾で Playfair Display（「?」1文字だけ、text=%3F）の `<link>` を追加済み |
| css/style.css | 全体の見た目 ※実物確認済み（251行、CSS変数でテーマ定義、ダークモード対応あり） | 見た目・レイアウトは全部ここ |
| js/app.js | 入口 ※実物確認済み（550行。render()の画面振り分け、actions一式＝全ボタンの処理、入力イベント配線、認証ブートストラップ。下書き削除の実例もここ：getDrafts→delete drafts[key+'__'+examId]→saveDrafts） | 画面遷移やボタン動作の配線。第1弾で actions に `setExamPage`（ページ移動）・`discardDraft`（つづき行の破棄）・`openHelp`/`helpGo`/`closeHelp` を追加。`render()` は末尾で `renderHelpModal()` も描画する。絞り込み条件を変える action（`toggleFilterTag`／`clearFilterTags`／検索入力）は一覧のページを1に戻す |
| js/state.js | 画面をまたぐ状態＋共通部品 ※実物確認済み（132行。state本体、検索・タグ絞り込み matchesFilter/renderFilterBar、filtersは exam/past/trend/dash/heat 別、確認モーダル openConfirm/renderModal、トースト） | 絞り込み条件、確認モーダルを使うとき。第1弾で `filters.exam.page`（一覧の現在ページ）と `help`（ヘルプの話題。null＝閉じている）を追加 |
| js/store.js | Firestore購読・キャッシュ・保存 ※実物確認済み（176行。exams/subs/draftsのミラーキャッシュ、差分書き込み、subscribeAdminData/subscribeStudentData、deleteDraftsForExam） | データの読み書き、下書きの保存・削除 |
| js/firebase.js | Firebase設定と初期化 ※実物確認済み（20行。firebaseConfig、db/authの export のみ） | 接続設定のみ（通常触らない） |
| js/render-student.js | 生徒側の画面描画 ※実物確認済み（629行で最大。ログイン、生徒ホーム、一覧 renderExamList/Body、過去の結果、成績推移、ダッシュボード、ヒートマップ、解答画面 renderAnswerScreen、結果画面） | 生徒側の表示変更。ただし renderAnswerScreen は聖域で変更禁止。第1弾で追加：一覧のページ分割（定数 `EXAM_PAGE_SIZE`＝10、並びは `sortExamsForList`＝年度の新しい順→模試IDの時刻部分 `parseInt(...,36)` の新しい順）、`renderExamPager`、つづき行 `renderResumeRows`、ログイン画面・マイページの ？ボタン |
| js/render-admin.js | 管理側の画面描画 ※実物確認済み（484行。管理ホーム、模試一覧、統計、削除、模試編集エディタ一式、buildFinalExam） | 管理側の表示変更。第1弾で管理者ホームと模試編集の .topbar に ？ボタンを追加 |
| js/scoring.js | 採点 ※実物確認済み（243行。gradeExam、条件付き配点グループ判定、番号・値リストのパース） | 採点ルールの変更 |
| js/points.js | 配点集計 ※実物確認済み（165行。computePointsSummary、配点内訳の表示、大問別集計の並び替え orderedSectionAgg） | 配点まわりの表示・チェック |
| js/timer.js | 試験タイマーとラップ ※実物確認済み（73行。経過時間、制限時間、時間切れ自動提出のチェック、tick管理） | 時間まわり（解答画面の聖域に直結、原則触らない） |
| js/export.js | 結果テキストの書き出し ※実物確認済み（134行。buildResultText、AI分析用プロンプト付き書き出し、クリップボードコピー） | 書き出し形式の変更 |
| js/ai-import.js | AI（JSON）取り込み：AIが出したJSONを模試編集形式に変換＋検証、AI用プロンプト生成 ※実物確認済み | JSON取り込みの仕様や、AIに渡すプロンプトを変えるとき |
| js/help.js | ヘルプ（？ボタン）。ボタンHTML `helpButton()`、本文 `HELP`、モーダル `renderHelpModal()`、今の画面から話題を決める `helpTopic()`。第1弾で新規作成（生徒側とログインの本文は記入済み、管理者ホーム・模試編集は「できること」の短い一覧のみ＝本文は第2弾） | ヘルプの文言を変えるとき、？ボタンを別の画面に足すとき |
| js/usage.js | Firebase使用量の目安（無料枠の読み取り推定、管理画面用）※実物確認済み | 使用量の推定式や表示を変えるとき |
| js/util.js | 共通の小物関数 ※実物確認済み（126行。esc、日付・時間整形、教科別マークシート定義 sheetFor、parseMark、生徒キー生成、ADMIN_EMAIL等の定数） | どこからでも使う汎用処理 |

## 第1弾（生徒側改修）の入り先（実装済み）
- ① 一覧ページ式：render-student.js ＋ state.js ＋（app.js）＋ style.css
- ② つづき行と破棄：render-student.js ＋ app.js（既存の下書き削除手順と openConfirm を流用）＋ style.css
- ③ ？ヘルプ：新規 js/help.js ＋ render-student.js / render-admin.js（各画面の .topbar へ差し込み。共通トップバーは無い）＋ app.js（actions）＋ index.html ＋ style.css（usage.jsは使用量モジュールなので無関係）
- ④ 解答画面：どこにも入らない（timer.js と render-student.js の解答部分は変更禁止）

## 第1弾で決めたこと・注意
- 模試に作成日時のフィールドはない。「追加が新しい順」は模試ID（`exam_<Date.now()の36進数>_<乱数>`）の真ん中を数値化して代用している（Firestoreの構造は変えていない）。形式の違うIDの模試は最も古い扱いになる。
- ？ボタンの対象は、ログイン／マイページ（各タブ）／管理者ホーム／模試編集の4画面（6話題）。解答画面・結果画面・キー取得画面（keyRecover）には置かない。
- 解答画面（renderAnswerScreen）と timer.js は第1弾の前後で内容が同一（機械的に確認済み）。
