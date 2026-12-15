import { state } from "./state.js";
import { getExams, getSubs } from "./store.js";
import { esc } from "./util.js";

// ---- Firebase無料枠（読み取り5万/日）の使用量の目安 ----
// アプリを開くたびに全データを読み直す作りなので、「開く回数 × 読むドキュメント数」で概算する。
var USAGE_LIMIT_READS = 50000;

var USAGE_WARN_RATIO = 0.6, USAGE_DANGER_RATIO = 0.9;

var USAGE_DRAFTS_PER_STUDENT = 3; // 1人あたりの途中保存の数（想定）

function usageNumOr(v, def){ return (v==='' || v==null || isNaN(Number(v))) ? def : Math.max(0, Number(v)); }

function usageFmt(n){ return Math.round(n).toLocaleString('ja-JP'); }

export function usageEstimate(){
  var exams = getExams(), subs = getSubs();
  var E = exams.length;
  var P = exams.filter(function(e){ return e.status==='published'; }).length;
  var T = subs.length;
  var students = {}, recent = {}, since = Date.now() - 7*24*60*60*1000;
  subs.forEach(function(x){
    students[x.studentKey] = true;
    if(x.submittedAt >= since) recent[x.studentKey] = true;
  });
  var N = Object.keys(students).length;
  var autoDau = Object.keys(recent).length;
  var dau = usageNumOr(state.usageDau, autoDau);
  var opens = usageNumOr(state.usageOpens, 3);
  var adminOpens = usageNumOr(state.usageAdminOpens, 5);
  var avgSubs = N>0 ? T/N : 0;
  var studentReads = dau * opens * (P + avgSubs + USAGE_DRAFTS_PER_STUDENT);
  var adminReads = adminOpens * (E + T);
  var total = studentReads + adminReads;
  var ratio = total / USAGE_LIMIT_READS;
  var level = ratio<USAGE_WARN_RATIO ? 'ok' : ratio<USAGE_DANGER_RATIO ? 'warn' : 'danger';
  return { E:E, P:P, T:T, N:N, autoDau:autoDau, studentReads:studentReads, adminReads:adminReads, total:total, ratio:ratio, level:level };
}

export function renderAdminUsage(){
  var u = usageEstimate();
  var pct = Math.round(u.ratio*100);
  var msg = u.level==='ok' ? '安心：1日の読み取りは無料枠の約'+pct+'％と推定されます'
    : u.level==='warn' ? '注意：1日の読み取りは無料枠の約'+pct+'％と推定されます。古い学年度の回答データを下の「一括削除」で消すと下がります'
    : '危険：1日の読み取りが無料枠を超える可能性が高いです（推定'+pct+'％）。古い学年度の回答データを下の「一括削除」で消してください';
  var cls = u.level==='ok' ? 'pts-ok' : u.level==='warn' ? 'pts-warn' : 'pts-bad';
  function val(x){ return (x==='' || x==null) ? '' : esc(String(x)); }
  return ''
    + '<h2>Firebase使用量の目安</h2>'
    + '<div class="'+cls+'">'+msg+'</div>'
    + '<div class="stat-table" style="margin-top:10px">'
    +   '<div class="stat-row"><span class="stat-label">登録済みの模試</span><span>'+u.E+'件（公開中 '+u.P+'件）</span></div>'
    +   '<div class="stat-row"><span class="stat-label">提出の累計</span><span>'+usageFmt(u.T)+'件（'+u.N+'人分）</span></div>'
    +   '<div class="stat-row"><span class="stat-label">推定の読み取り／日</span><span>'+usageFmt(u.total)+' ／ '+usageFmt(USAGE_LIMIT_READS)+'</span></div>'
    +   '<div class="stat-row"><span class="stat-label">　うち生徒がアプリを開く分</span><span>'+usageFmt(u.studentReads)+'</span></div>'
    +   '<div class="stat-row"><span class="stat-label">　うち管理画面を開く分</span><span>'+usageFmt(u.adminReads)+'</span></div>'
    + '</div>'
    + '<label>1日に使う生徒の数（想定）<input type="number" min="0" data-field="usageDau" data-rerender="true" placeholder="空欄＝自動（直近7日に提出した'+u.autoDau+'人）" value="'+val(state.usageDau)+'"></label>'
    + '<label>生徒1人が1日にアプリを開く回数（想定）<input type="number" min="0" data-field="usageOpens" data-rerender="true" value="'+val(state.usageOpens)+'"></label>'
    + '<label>管理画面を1日に開く回数（想定）<input type="number" min="0" data-field="usageAdminOpens" data-rerender="true" value="'+val(state.usageAdminOpens)+'"></label>'
    + '<p class="hint">推定 ＝ 利用生徒数 × 開く回数 ×（公開模試数 ＋ 1人あたりの提出数 ＋ 途中保存'+USAGE_DRAFTS_PER_STUDENT+'）＋ 管理画面を開く回数 ×（全模試数 ＋ 提出の累計）。アプリを開くたびに全データを読み直すため、提出の累計が増えると管理画面を開くだけで大きく増えます。</p>'
    + '<p class="hint">「自動」は直近7日に提出した生徒の数なので、開くだけの生徒は含まれません。実際の利用が多そうなら数字を入れてください。</p>'
    + '<p class="hint">無料枠は1日あたり読み取り5万・書き込み2万・削除2万。超えるとその日は読み込みが止まり、日本時間の夕方ごろ（16〜17時）のリセットで戻ります。書き込みは1提出につき1件なので、通常は問題になりません。</p>';
}
