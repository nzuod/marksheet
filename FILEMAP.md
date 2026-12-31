# 採点サイト ファイル対応表（20ファイル）

ファイル名一覧は 2026-12-07 に本人から受領。役割はファイル名と元の単一HTMLの構造からの推定
（全15ファイル実物確認済み、2026-12-07）。第4弾で js/groups.js・js/render-group.js・js/chart.js を追加。

| ファイル | 役割 | こういう変更のとき触る |
|---|---|---|
| index.html | 骨組み、フォント・各ファイルの読み込み ※実物確認済み（18行、style.cssとフォント Zen Maru Gothic／Zen Kaku Gothic New、入口は js/app.js を module 読み込み） | 読み込むファイルやフォントを増やすとき。第1弾で Playfair Display（「?」1文字だけ、text=%3F）の `<link>` を追加済み |
| css/style.css | 全体の見た目 ※実物確認済み（CSS変数でテーマ定義、ダークモード対応あり） | 見た目・レイアウトは全部ここ |
| js/app.js | 入口 ※実物確認済み（render()の画面振り分け、actions一式＝全ボタンの処理、入力イベント配線、認証ブートストラップ。下書き削除の実例もここ：getDrafts→delete drafts[key+'__'+examId]→saveDrafts）。第2弾で actions に `toggleFold`、`cancelEdit` に未保存の確認を追加。`input`/`change` で `updateFoldLabels()` も呼ぶ。並び順・チェックの変更でも1ページ目に戻す | 画面遷移やボタン動作の配線。第1弾で actions に `setListPage`（ページ移動。第2弾で管理側と共通化）・`discardDraft`（つづき行の破棄）・`openHelp`/`helpGo`/`closeHelp` を追加。`render()` は末尾で `renderHelpModal()` も描画する。絞り込み条件を変える action（`toggleFilterTag`／`clearFilterTags`／検索入力）は一覧のページを1に戻す |
| js/state.js | 画面をまたぐ状態＋共通部品 ※実物確認済み（state本体、検索・タグ絞り込み matchesFilter/renderFilterBar、filtersは exam/past/trend/dash/heat 別、確認モーダル openConfirm/renderModal、トースト）。第2弾で一覧の共通部品 `LIST_PAGE_SIZE`・`EXAM_SORTS`・`sortExams`・`renderSortSelect`・`renderListPager` と `filters.admin` を追加（生徒側・管理側で共通） | 絞り込み条件、確認モーダルを使うとき。第1弾で `filters.exam.page`（一覧の現在ページ）と `help`（ヘルプの話題。null＝閉じている）を追加 |
| js/store.js | Firestore購読・キャッシュ・保存 ※実物確認済み（176行。exams/subs/draftsのミラーキャッシュ、差分書き込み、subscribeAdminData/subscribeStudentData、deleteDraftsForExam） | データの読み書き、下書きの保存・削除 |
| js/firebase.js | Firebase設定と初期化 ※実物確認済み（20行。firebaseConfig、db/authの export のみ） | 接続設定のみ（通常触らない） |
| js/render-student.js | 生徒側の画面描画 ※実物確認済み（最大のファイル。ログイン、生徒ホーム、一覧 renderExamList/Body、過去の結果、成績推移、ダッシュボード、ヒートマップ、解答画面 renderAnswerScreen、結果画面）。第2弾で並び順と「未受験のみ」を追加し、説明文を削除（ヘルプへ） | 生徒側の表示変更。ただし renderAnswerScreen は聖域で変更禁止。第1弾で追加：一覧のページ分割（第2弾で定数・並び替え・ページャーは state.js へ移動）、つづき行 `renderResumeRows`、ログイン画面・マイページの ？ボタン |
| js/render-admin.js | 管理側の画面描画 ※実物確認済み（管理ホーム、模試一覧、削除、模試編集エディタ一式、buildFinalExam）。第2弾で統計を削除し、一覧の検索・タグ・並び順・下書きのみ・ページ化、折りたたみ（`renderFold`、開閉状態は模試データと別の `openItems`）、未保存の判定（`startEditing`/`hasUnsavedEdits`）を追加 | 管理側の表示変更。第1弾で管理者ホームと模試編集の .topbar に ？ボタンを追加 |
| js/render-group.js | グループタブの画面（第4弾で新規）：一覧カード、詳細（模試リスト・合計グラフ・内訳の表・付け替えの選択・編集欄） | グループ画面の表示変更 |
| js/groups.js | グループの回セット集計（第4弾で新規）。画面にもFirebaseにも依存しない計算だけ：セット割り当て `assignExamSets`、合計 `buildSets`、付け替え `withOverride` | 回セットの数え方を変えるとき |
| js/chart.js | 手描き折れ線グラフの共通部品（第4弾で render-student.js から分離）：縦軸 `rateAxis`、描画 `createChart` | 成績推移とグループの両方のグラフの描き方 |
| js/scoring.js | 採点 ※実物確認済み（243行。gradeExam、条件付き配点グループ判定、番号・値リストのパース） | 採点ルールの変更 |
| js/points.js | 配点集計 ※実物確認済み（165行。computePointsSummary、配点内訳の表示、大問別集計の並び替え orderedSectionAgg） | 配点まわりの表示・チェック |
| js/timer.js | 試験タイマーとラップ ※実物確認済み（73行。経過時間、制限時間、時間切れ自動提出のチェック、tick管理） | 時間まわり（解答画面の聖域に直結、原則触らない） |
| js/export.js | 結果テキストの書き出し ※実物確認済み（134行。buildResultText、AI分析用プロンプト付き書き出し、クリップボードコピー） | 書き出し形式の変更 |
| js/ai-import.js | AI（JSON）取り込み：AIが出したJSONを模試編集形式に変換＋検証、AI用プロンプト生成 ※実物確認済み | JSON取り込みの仕様や、AIに渡すプロンプトを変えるとき |
| js/help.js | ヘルプ（？ボタン）。ボタンHTML `helpButton()`、本文 `HELP`、モーダル `renderHelpModal()`、今の画面から話題を決める `helpTopic()`。第1弾で新規作成（本文は第2弾で全話題を記入済み。話題ごとに `items`（箇条書き）か `groups`（小見出し＋箇条書き）） | ヘルプの文言を変えるとき、？ボタンを別の画面に足すとき |
| js/usage.js | Firebase使用量の目安（無料枠の読み取り推定、管理画面用）※実物確認済み | 使用量の推定式や表示を変えるとき |
| js/marks.js | 解答画面の印（斜線・☆・？）：端末保存、長押し・右クリックの判定、初回ヒントの表示済みフラグ | 印の保存や操作を変えるとき |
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

## 第2弾（管理側改修）で決めたこと・注意
- 統計タブは削除（後輩全員が管理者キーを持つ可能性があるため）。提出データは残している。画面から入口を消しただけで、Firestore側の権限は変えていない。
- タグの区切りはカンマ・読点・半角／全角スペース（render-admin.js の `buildFinalExam` と ai-import.js の2か所）。
- 並び順で制限時間未設定の模試は、長い順では末尾、短い順では先頭。
- 画面に常時出す説明文は置かない方針。説明は help.js に書く。画面に残すのは、状態に応じた案内と、置き換え・削除の警告、短い表記だけ。
- 編集画面に項目を足すとき：保存しない画面上の値は、render-admin.js の `editSnapshot` の除外リスト（`skip`）に入れる。入れないと「未保存の変更」と判定される。
- 未保存の確認は「← 戻る」だけ。ブラウザの再読み込み・タブを閉じる操作では出ない。
- 解答画面（renderAnswerScreen）と timer.js は変更していない。

## 第3弾（成績推移の作り直し）で決めたこと・注意
- 役割分担：推移グラフ＝伸び、ダッシュボード＝今の要約（カード）、大問別分析＝弱点。主な変更は render-student.js。
- 目標ラインは Firestore の `studentSettings/{生徒キー}`（生徒1人1ドキュメント、`goalLines:[{id,tag,name,rate}]`）。読み書きと購読は store.js、操作は app.js の `toggleGoalEditor`／`editGoal`／`saveGoal`／`deleteGoal`。**セキュリティルールにこのコレクションの許可が必要**。usage.js の読み取り推定には未反映（アプリを開くたび約1件増える）。
- 目標ラインは得点率グラフだけ。タグ付きは成績推移でそのタグを選択中のみ表示（検索文字では出ない）。
- 縦軸ズームは `rateAxis`（0〜100内、幅20以上）。所要時間グラフは0分始まりのまま。
- 所要時間の外れ値は `isTooShortTime`（制限時間の1割未満、制限時間なし・模試が手元にない場合は60秒未満）。グラフから外すだけでデータは消さない。
- ダッシュボードの表と指標切替（`dash.metrics`）は廃止。`.dash-table` 系のCSSは大問別分析が使うので残している。タグ別平均で最初に出す件数は `DASH_TAG_LIMIT`。
- 解答画面（renderAnswerScreen）と timer.js は変更していない。

## 第4弾（目標ライン拡張＋グループタブ）で決めたこと・注意
- データは `studentSettings/{生徒キー}` の1ドキュメント。セキュリティルールの追加はなし、読み取り回数も増えない。
  - `goalLines:[{id,name,rate,subject,tags:[],groupId}]`（第3弾の `tag` は読み込み時に `tags` へ変換。次の保存で新形式になる）
  - `groups:[{id,name,examIds:[],setOverrides:{提出ID:セット番号}}]`
- 保存は項目単位（store.js の `saveSettings`、`mergeFields`）。丸ごと `setDoc` すると、もう片方が消えるので戻さないこと。
- ラインの表示条件：グループ指定ありはそのグループのグラフだけ。指定なしは推移グラフで、教科が一致（未設定なら常時）かつタグが全部選択中のとき。「目標ラインを表示」のチェックはグループのグラフには影響しない。
- 回セット：n回目の提出がn回目セット。手動指定が優先で、残りは「n回目以降の空いているセット」。同じ模試で指定先が重なれば後の指定が優先。付け替えはグループごとで、提出データは変更しない。
- 「直近セット」は、最後に提出があった結果が入っているセット。
- 非公開の模試は、結果があれば表と合計に残る（受験ボタンなし）。結果もなければ画面に出ないが、グループの定義には残る。
- グループから解答画面を開くと、戻り先はグループ詳細（`state.examOrigin`）。解答画面（renderAnswerScreen）と timer.js は変更していない。

## 第5弾（斜線・☆・？）で決めたこと・注意
- 解答画面（renderAnswerScreen）は、仕様書に基づき今回だけ変更した（印の表示とヒントのみ）。timer.js は変更していない。
- 端末保存のキーは `mejirushi_marks_{生徒キー}__{模試ID}` と `mejirushi_mark_hint_seen`。途中保存しなくても印は残る。提出・下書き破棄で消す。下書き（answers）の形式は変えていない。
- 提出データに `unsure:[{id,no}]` を追加（？があるときだけ）。古い提出には無い。
- ルールで unsure 付きの保存が弾かれた場合（permission-denied）は、unsure を外して保存し直す（store.js の `writeSub`）。
- 別端末で提出した場合、古い印は模試を開くときに捨てる。別端末での下書き破棄や管理者の一括削除では、端末の印が残ることがある。
