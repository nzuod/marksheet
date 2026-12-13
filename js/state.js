import { render } from "./app.js";
import { getExams, getSubs } from "./store.js";
import { esc } from "./util.js";

// ---- 検索・タグ絞り込み（模試一覧／過去の結果／成績推移で共通） ----
// scope は 'exam' | 'past' | 'trend' など（state.filters のキー）。画面ごとに検索文字・選択タグ・パネルの開閉を別々に持つ。
// 検索欄の文字は「タイトルまたはタグのどれかに部分一致」、選択したタグは「すべて持っていること（AND）」で判定する。
export function matchesFilter(scope, name, tags){
  return matchesFilterWith(state.filters[scope], name, tags);
}

export function matchesFilterWith(f, name, tags){
  var q = (f.text||'').trim().toLowerCase();
  tags = tags||[];
  if((f.tags||[]).some(function(t){ return tags.indexOf(t)===-1; })) return false;
  if(!q) return true;
  return String(name||'').toLowerCase().indexOf(q)!==-1
    || tags.some(function(t){ return t.toLowerCase().indexOf(q)!==-1; });
}

// tagLists: 絞り込み前の各項目のタグ配列を並べた配列。そこに現れるタグを、使用数の多い順に選択肢にする。
export function renderFilterBar(scope, tagLists){
  var f = state.filters[scope];
  var freq = {}, order = [];
  tagLists.forEach(function(tags){
    (tags||[]).forEach(function(t){
      if(!Object.prototype.hasOwnProperty.call(freq, t)){ freq[t] = 0; order.push(t); }
      freq[t]++;
    });
  });
  order.sort(function(a,b){ return freq[b]-freq[a]; });
  // 模試の非公開化や結果の削除などで存在しなくなったタグが、選択されたままにならないよう取り除く
  var selected = (f.tags||[]).filter(function(t){ return Object.prototype.hasOwnProperty.call(freq, t); });
  f.tags = selected;
  var open = !!f.open;
  var chips = order.map(function(t){
    var on = selected.indexOf(t)!==-1;
    return '<button type="button" class="tag-pick '+(on?'on':'')+'" data-action="toggleFilterTag" data-scope="'+scope+'" data-tag="'+esc(t)+'">'+esc(t)+'</button>';
  }).join('');
  return ''
    + '<label>検索<input type="text" data-field="filters.'+scope+'.text" data-scope="'+scope+'" data-filter-input="true" value="'+esc(f.text||'')+'" placeholder="タイトル・タグで検索"></label>'
    + (order.length ? (''
      + '<div class="filter-row"><button class="btn-link" data-action="toggleFilterPanel" data-scope="'+scope+'">タグで絞り込む'+(selected.length?'（'+selected.length+'件選択中）':'')+(open?' ▲':' ▼')+'</button>'
      + (selected.length ? '<button class="btn-link" data-action="clearFilterTags" data-scope="'+scope+'">選択を解除</button>' : '')
      + '</div>'
      + (open ? '<div class="tag-panel">'+chips+'</div>' : '')) : '');
}

// ---- 模試一覧の並び替え・ページ化（生徒側・管理側で共通） ----
// 1ページに出す模試の件数（ここを変えるだけで変更できる）
export var LIST_PAGE_SIZE = 10;

export var EXAM_SORTS = [
  { key:'yearDesc', label:'年度が新しい順' },
  { key:'addedAsc', label:'追加が古い順' },
  { key:'timeDesc', label:'制限時間が長い順' },
  { key:'timeAsc', label:'制限時間が短い順' },
  { key:'nameAsc', label:'名前順' }
];

// 模試IDは 'exam_<Date.now()の36進数>_<乱数>' の形。真ん中を数値にして「追加の新しさ」として使う
export function examCreatedAt(e){
  var parts = String(e.id||'').split('_');
  var t = parts.length>=3 ? parseInt(parts[1], 36) : NaN;
  return isNaN(t) ? 0 : t;
}

function byYearDesc(a,b){
  var ya = Number(a.year)||0, yb = Number(b.year)||0;
  if(ya!==yb) return yb-ya;
  return examCreatedAt(b)-examCreatedAt(a);
}

export function sortExams(list, sortKey){
  var arr = list.slice();
  if(sortKey==='addedAsc'){
    arr.sort(function(a,b){ return examCreatedAt(a)-examCreatedAt(b) || byYearDesc(a,b); });
  } else if(sortKey==='timeDesc' || sortKey==='timeAsc'){
    arr.sort(function(a,b){
      var ta = a.timeLimitMin==null ? null : Number(a.timeLimitMin);
      var tb = b.timeLimitMin==null ? null : Number(b.timeLimitMin);
      // 制限時間未設定は、長い順では末尾、短い順では先頭
      if(ta===null && tb===null) return byYearDesc(a,b);
      if(ta===null) return sortKey==='timeDesc' ? 1 : -1;
      if(tb===null) return sortKey==='timeDesc' ? -1 : 1;
      if(ta!==tb) return sortKey==='timeDesc' ? tb-ta : ta-tb;
      return byYearDesc(a,b);
    });
  } else if(sortKey==='nameAsc'){
    arr.sort(function(a,b){
      var c = String(a.name||'').localeCompare(String(b.name||''), 'ja');
      return c!==0 ? c : byYearDesc(a,b);
    });
  } else {
    arr.sort(byYearDesc);
  }
  return arr;
}

export function renderSortSelect(scope){
  var cur = state.filters[scope].sort || 'yearDesc';
  var options = EXAM_SORTS.map(function(o){
    return '<option value="'+o.key+'"'+(o.key===cur?' selected':'')+'>'+o.label+'</option>';
  }).join('');
  return '<label class="sort-select">並び順<select data-field="filters.'+scope+'.sort" data-rerender="true">'+options+'</select></label>';
}

export function renderListPager(scope, page, pages, total){
  var nums = [];
  for(var p=1; p<=pages; p++){
    if(p===1 || p===pages || Math.abs(p-page)<=1) nums.push(p);
    else if(nums[nums.length-1]!=='…') nums.push('…');
  }
  return '<div class="pager"><div class="pager-nav">'
    + '<button class="pager-btn" data-action="setListPage" data-scope="'+scope+'" data-page="'+(page-1)+'"'+(page<=1?' disabled':'')+'>前へ</button>'
    + nums.map(function(n){
        return n==='…' ? '<span class="pager-gap">…</span>'
          : '<button class="pager-btn'+(n===page?' active':'')+'" data-action="setListPage" data-scope="'+scope+'" data-page="'+n+'">'+n+'</button>';
      }).join('')
    + '<button class="pager-btn" data-action="setListPage" data-scope="'+scope+'" data-page="'+(page+1)+'"'+(page>=pages?' disabled':'')+'>次へ</button>'
    + '</div><div class="pager-info">全'+total+'件 '+page+'/'+pages+'ページ</div></div>';
}

// 自分の提出結果。模試名・タグは提出時のコピーではなく、今の模試の内容を優先して表示する
// （管理者が模試のタグや名前を直すと、過去の結果・成績推移にもそのまま反映される）。
// 模試が非公開・削除などで手元に無いときだけ、提出時に保存した値を使う。キャッシュは書き換えない。
export function myAllSubs(){
  var examById = {};
  getExams().forEach(function(e){ examById[e.id] = e; });
  return getSubs().filter(function(s){ return state.user && s.studentKey===state.user.key; }).map(function(s){
    var ex = examById[s.examId];
    if(!ex) return s;
    return Object.assign({}, s, { examName: ex.name || s.examName, examTags: (ex.tags||[]).slice() });
  });
}

// 提出データに教科が無い古い記録は、模試側の教科で補う
export function subSubject(sub){
  if(sub.subject) return sub.subject;
  var ex = getExams().filter(function(e){ return e.id===sub.examId; })[0];
  return ex ? (ex.subject||'') : '';
}

// ---- 成績推移（過去の結果を教科・タイトル・タグで絞り込み、提出日時順に並べる） ----
export function trendFilteredSortedSubs(){
  var list = myAllSubs().filter(function(s){
    return (!state.trendSubject || subSubject(s)===state.trendSubject) && matchesFilter('trend', s.examName, s.examTags);
  });
  return list.slice().sort(function(a,b){ return (a.submittedAt||0)-(b.submittedAt||0); });
}

export function setDeep(root, path, value){
  var parts = path.split('.');
  var cur = root;
  for(var i=0;i<parts.length-1;i++){
    var key = /^\d+$/.test(parts[i]) ? Number(parts[i]) : parts[i];
    var nextIsIndex = /^\d+$/.test(parts[i+1]);
    if(cur[key]==null){ cur[key] = nextIsIndex ? [] : {}; }
    cur = cur[key];
  }
  var lastKey = /^\d+$/.test(parts[parts.length-1]) ? Number(parts[parts.length-1]) : parts[parts.length-1];
  cur[lastKey] = value;
}

// view は 'list' | 'detail' | 'new'。draft は名前・模試の編集中の値、cell はセット付け替え中の提出ID、
// point はグラフで選んだセット番号
export function makeGroupView(){
  return { view:'list', id:null, draft:null, cell:null, point:null, error:null };
}

// ---- state ----
export var state = {
  screen:'loading',
  user: null,
  keyInput:'', recoverEmail:'', recoverResult:null, error:null,
  studentTab:'list', adminTab:'exams',
  currentExamId:null, currentAnswers:null, currentSubmission:null, resultOrigin:'list',
  editingExam:null, adminDeleteYear:null,
  usageDau:'', usageOpens:3, usageAdminOpens:5,
  examTimer:null, examTimerExamId:null,
  trendMetric:'rate',
  trendMode:'chart',
  trendSubject:'', // 推移グラフの教科チップ。'' は全教科
  examOrigin:'list', // 解答画面を開いた元のタブ（'list' | 'group'）。戻り先に使う
  dash:{ applied:null },
  // 目標ラインの画面上の状態（ライン本体は store.js）。draft は追加・編集中の入力値
  goal:{ show:true, open:false, draft:null, error:null },
  heat:{ applied:null },
  // グループタブの画面上の状態（グループ本体は store.js）
  group:makeGroupView(),
  // 検索・タグ絞り込みの状態。模試一覧／過去の結果／成績推移でそれぞれ別々に持つ
  filters:{
    exam:{ text:'', tags:[], open:false, page:1, sort:'yearDesc', unattemptedOnly:false },
    admin:{ text:'', tags:[], open:false, page:1, sort:'yearDesc', draftOnly:false },
    past:{ text:'', tags:[], open:false },
    trend:{ text:'', tags:[], open:false },
    dash:{ text:'', tags:[], open:false },
    heat:{ text:'', tags:[], open:false },
    group:{ text:'', tags:[], open:false }
  },
  modal:null, help:null, toast:null
};

export function setState(patch){ Object.assign(state, patch); render(); }

var toastTimer = null;

export function showToast(msg, ms){
  state.toast = msg;
  render();
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function(){ state.toast=null; render(); }, ms||1800);
}

export function openConfirm(opts){
  setState({ modal: { message:opts.message, warn:opts.warn||null, confirmLabel:opts.confirmLabel||'実行する', danger:!!opts.danger, onConfirm:opts.onConfirm } });
}

// ---- render: shared pieces ----
export function renderModal(){
  if(!state.modal) return '';
  var m = state.modal;
  return '<div class="modal-backdrop"><div class="modal">'
    + '<p>'+esc(m.message)+'</p>'
    + (m.warn ? '<p class="warn">'+esc(m.warn)+'</p>' : '')
    + '<div class="modal-actions">'
    + '<button class="btn btn-secondary" data-action="closeModal">キャンセル</button>'
    + '<button class="btn '+(m.danger?'btn-danger':'btn-primary')+'" data-action="modalConfirm">'+esc(m.confirmLabel)+'</button>'
    + '</div></div></div>';
}
