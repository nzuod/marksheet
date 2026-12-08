import { esc } from "./util.js";
import { state } from "./state.js";

// ヘルプ本文。各画面・各タブで「できること／すること」を短く並べる（長文にしない）
var HELP = {
  'login': { label:'ログイン', title:'ログイン', items:[
    '初めて使うとき・キーを忘れたときは「キーを忘れた・取得」から。学校用メールアドレスを入れると、ログインキーが表示されます。',
    '表示されたキーを入力して「ログイン」を押します。',
    '管理者の方は、同じ入力欄に管理者用のパスワードを入れてログインします。'
  ]},
  'student-list': { label:'模試一覧', title:'模試一覧', items:[
    '検索欄に模試名やタグを入れると絞り込めます。タグでも絞り込めます。',
    '一覧は10件ずつ表示されます。下の「前へ／次へ」で移動します。',
    '途中保存した模試は、一番上に「つづき」と出ます。［再開する］で続きから、［破棄］で途中保存を消せます（消すと元に戻せません）。'
  ]},
  'student-past': { label:'過去の結果', title:'過去の結果', items:[
    '今までに解いた結果の一覧です。タップすると、問題ごとの正誤と得点が見られます。',
    '結果画面の書き出しボタンで、分析用のテキストをコピーできます。AIに貼って振り返りに使えます。'
  ]},
  'student-trend': { label:'成績推移', title:'成績推移', items:[
    'グラフ：模試ごとの成績の移り変わりを見ます。',
    'ダッシュボード：条件を選んで適用すると、点数や得点率、時間などをまとめて見られます。',
    'ヒートマップ：模試と大問ごとの出来を、色で見比べます。'
  ]},
  'admin-home': { label:'管理者ホーム', title:'管理者ホーム', items:[
    '模試管理：模試の作成・編集・公開状態の変更・削除ができます。',
    '統計：模試ごとの結果を確認できます。',
    'データ管理：学年度ごとの一括削除と、Firebase使用量の目安を確認できます。'
  ]},
  'admin-edit': { label:'模試の編集', title:'模試の編集', items:[
    '模試名・教科・年度・タグ・制限時間を設定します。',
    '大問と設問を追加し、正解と配点を入れます。',
    '完全解答や条件付き配点のグループも、ここで設定します。',
    'AIが出したJSONの取り込みもここから行い、最後に「保存」を押します。'
  ]}
};
var ORDER = ['login','student-list','student-past','student-trend','admin-home','admin-edit'];

// 今いる画面（＋生徒ホームなら開いているタブ）に対応するヘルプの話題
export function helpTopic(){
  if(!state.user) return 'login';
  if(state.user.type==='student') return 'student-'+(state.studentTab||'list');
  return state.screen==='examEdit' ? 'admin-edit' : 'admin-home';
}

// 各画面の .topbar（ログイン画面は .login-hero）に差し込む共通部品
export function helpButton(){
  return '<button class="help-btn" data-action="openHelp" aria-label="ヘルプ">?</button>';
}

export function renderHelpModal(){
  if(!state.help) return '';
  var cur = HELP[state.help.topic] ? state.help.topic : 'login';
  var h = HELP[cur];
  return '<div class="modal-backdrop"><div class="modal help-modal">'
    + '<h2>'+esc(h.title)+'</h2>'
    + '<ul class="help-list">'+h.items.map(function(t){ return '<li>'+esc(t)+'</li>'; }).join('')+'</ul>'
    + '<div class="help-links"><span>他の画面：</span>'
    + ORDER.filter(function(k){ return k!==cur; }).map(function(k){
        return '<button class="btn-link" data-action="helpGo" data-topic="'+k+'">'+esc(HELP[k].label)+'</button>';
      }).join('')
    + '</div>'
    + '<div class="modal-actions"><button class="btn btn-secondary" data-action="closeHelp">閉じる</button></div>'
    + '</div></div>';
}
