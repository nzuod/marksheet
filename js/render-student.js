import { helpButton } from "./help.js";
import { orderedSectionAgg } from "./points.js";
import { matchesFilter, matchesFilterWith, myAllSubs, renderFilterBar, state, trendFilteredSortedSubs } from "./state.js";
import { getDrafts, getExams, getSubs } from "./store.js";
import { examTimeLimitMsOf, examTimerElapsedMs, makeBlankExamTimer } from "./timer.js";
import { choiceLabel, esc, formatDate, formatDuration, sheetFor, shortDate } from "./util.js";

// ---- render: login ----
export function renderLogin(){
  return ''
    + '<div class="login-hero"><div class="help-corner">'+helpButton()+'</div><h1>マークシート自動採点</h1><p class="sub">解いた答えを入力して、その場で自動採点します。</p></div>'
    + '<label>ログインキー<input type="text" data-field="keyInput" value="'+esc(state.keyInput||'')+'" placeholder="キーを入力"></label>'
    + (state.error ? '<p class="error">'+esc(state.error)+'</p>' : '')
    + '<button class="btn btn-primary btn-block" data-action="doLogin">ログイン</button>'
    + '<button class="btn-link" data-action="showRecover">キーを忘れた・取得</button>';
}

export function renderKeyRecover(){
  var r = state.recoverResult;
  var hue = r ? (r.colorIdx===0?'hue-blue':r.colorIdx===1?'hue-green':'hue-red') : '';
  return ''
    + '<div class="topbar"><button class="btn-link" data-action="backToLogin">← 戻る</button><h1>キーの取得</h1><div></div></div>'
    + '<p class="hint">学校用メールアドレスをそのまま入力してください。<br>例: s21120@school.ed.jp</p>'
    + '<input type="email" inputmode="email" autocapitalize="off" spellcheck="false" data-field="recoverEmail" value="'+esc(state.recoverEmail||'')+'" placeholder="s21120@school.ed.jp">'
    + (state.error ? '<p class="error">'+esc(state.error)+'</p>' : '')
    + '<button class="btn btn-primary btn-block" data-action="doRecover">キーを生成する</button>'
    + (r ? (''
        + '<div class="recover-result">'
        + '<div class="recover-key"><span class="'+hue+'">'+esc(r.color)+'</span>'+esc(r.adjective)+esc(r.animal)+'</div>'
        + '<button class="btn btn-secondary btn-block" data-action="useRecoveredKey">このキーでログイン</button>'
        + '</div>') : '');
}

// ---- render: student ----
export function renderStudentHome(){
  var tab = state.studentTab||'list';
  return ''
    + '<div class="topbar"><div class="user-badge">'+esc(state.user.key)+'</div><h1>マイページ</h1><div class="topbar-right"><button class="btn-link" data-action="logout">ログアウト</button>'+helpButton()+'</div></div>'
    + '<div class="tabs">'
    + '<button class="tab '+(tab==='list'?'active':'')+'" data-action="setStudentTab" data-tab="list">模試一覧</button>'
    + '<button class="tab '+(tab==='past'?'active':'')+'" data-action="setStudentTab" data-tab="past">過去の結果</button>'
    + '<button class="tab '+(tab==='trend'?'active':'')+'" data-action="setStudentTab" data-tab="trend">成績推移</button>'
    + '</div>'
    + (tab==='list' ? renderExamList() : tab==='past' ? renderPastResults() : renderTrendTab());
}

// 1ページに出す模試の件数（ここを変えるだけで変更できる）
var EXAM_PAGE_SIZE = 10;

// 模試IDは 'exam_<Date.now()の36進数>_<乱数>' の形。真ん中を数値にして「追加の新しさ」として使う
function examCreatedAt(e){
  var parts = String(e.id||'').split('_');
  var t = parts.length>=3 ? parseInt(parts[1], 36) : NaN;
  return isNaN(t) ? 0 : t;
}

// 年度が新しい順 → 追加が新しい順
function sortExamsForList(list){
  return list.slice().sort(function(a,b){
    var ya = Number(a.year)||0, yb = Number(b.year)||0;
    if(ya!==yb) return yb-ya;
    return examCreatedAt(b)-examCreatedAt(a);
  });
}

// 途中保存のある公開中の模試を「つづき」行として並べる。ないときは空文字
function renderResumeRows(published){
  var drafts = getDrafts();
  return sortExamsForList(published).filter(function(e){ return !!drafts[state.user.key+'__'+e.id]; }).map(function(e){
    return '<div class="resume-row"><div class="resume-name"><span class="resume-label">つづき：</span>'+esc(e.name)+'</div>'
      + '<div class="resume-actions"><button class="btn btn-primary" data-action="openExam" data-eid="'+e.id+'">再開する</button>'
      + '<button class="btn-link danger" data-action="discardDraft" data-eid="'+e.id+'">破棄</button></div></div>';
  }).join('');
}

function renderExamPager(page, pages, total){
  var nums = [];
  for(var p=1; p<=pages; p++){
    if(p===1 || p===pages || Math.abs(p-page)<=1) nums.push(p);
    else if(nums[nums.length-1]!=='…') nums.push('…');
  }
  return '<div class="pager"><div class="pager-nav">'
    + '<button class="pager-btn" data-action="setExamPage" data-page="'+(page-1)+'"'+(page<=1?' disabled':'')+'>前へ</button>'
    + nums.map(function(n){
        return n==='…' ? '<span class="pager-gap">…</span>'
          : '<button class="pager-btn'+(n===page?' active':'')+'" data-action="setExamPage" data-page="'+n+'">'+n+'</button>';
      }).join('')
    + '<button class="pager-btn" data-action="setExamPage" data-page="'+(page+1)+'"'+(page>=pages?' disabled':'')+'>次へ</button>'
    + '</div><div class="pager-info">全'+total+'件 '+page+'/'+pages+'ページ</div></div>';
}

function renderExamList(){
  var published = getExams().filter(function(e){ return e.status==='published'; });
  if(published.length===0) return '<p class="empty">現在受験できる模試はありません。</p>';
  return renderResumeRows(published)
    + renderFilterBar('exam', published.map(function(e){ return e.tags; }))
    + '<div id="examListBody">'+renderExamListBody()+'</div>';
}

// 検索欄の入力中は、入力欄のフォーカスを保つため、この一覧部分だけを差し替える
export function renderExamListBody(){
  var all = sortExamsForList(getExams().filter(function(e){ return e.status==='published' && matchesFilter('exam', e.name, e.tags); }));
  if(all.length===0) return '<p class="empty">条件に合う模試はありません。</p>';
  var pages = Math.max(1, Math.ceil(all.length/EXAM_PAGE_SIZE));
  var page = Math.min(Math.max(1, state.filters.exam.page||1), pages);
  state.filters.exam.page = page;
  var exams = all.slice((page-1)*EXAM_PAGE_SIZE, page*EXAM_PAGE_SIZE);
  var drafts = getDrafts();
  var mySubs = getSubs().filter(function(s){ return s.studentKey===state.user.key; });
  return '<div class="exam-list">'+exams.map(function(e){
    var hasDraft = !!drafts[state.user.key+'__'+e.id];
    var count = mySubs.filter(function(s){ return s.examId===e.id; }).length;
    var tagsHtml = (e.tags||[]).map(function(t){ return '<span class="tag-chip">'+esc(t)+'</span>'; }).join('');
    return '<div class="exam-item" data-action="openExam" data-eid="'+e.id+'">'
      + '<div class="exam-item-main"><div class="exam-item-name">'+esc(e.name)+'</div>'
      + '<div class="exam-item-meta">'+esc(e.subject)+' ・ '+esc(e.year||'')+' ・ '+(count>0 ? count+'回受験済み' : '未受験')+'</div>'
      + (tagsHtml ? '<div>'+tagsHtml+'</div>' : '')
      + '</div>'
      + (hasDraft ? '<span class="pill pill-warn">途中</span>' : '')
      + '</div>';
  }).join('')+'</div>'
    + (pages>1 ? renderExamPager(page, pages, all.length) : '');
}

function renderPastResults(){
  var all = myAllSubs();
  if(all.length===0) return '<p class="empty">まだ提出した結果はありません。</p>';
  return renderFilterBar('past', all.map(function(s){ return s.examTags; }))
    + '<div id="pastListBody">'+renderPastListBody()+'</div>';
}

// 検索欄の入力中は、入力欄のフォーカスを保つため、この一覧部分だけを差し替える
export function renderPastListBody(){
  var subs = myAllSubs()
    .filter(function(s){ return matchesFilter('past', s.examName, s.examTags); })
    .sort(function(a,b){ return b.submittedAt-a.submittedAt; });
  if(subs.length===0) return '<p class="empty">条件に合う結果はありません。</p>';
  return '<div class="past-list">'+subs.map(function(s){
    var tagsHtml = (s.examTags||[]).map(function(t){ return '<span class="tag-chip">'+esc(t)+'</span>'; }).join('');
    return '<div class="past-item">'
      + '<div class="past-main" data-action="viewPastResult" data-sid="'+s.id+'">'
      + '<div class="past-name">'+esc(s.examName)+'</div>'
      + '<div class="past-meta">'+formatDate(s.submittedAt)+' ・ '+s.total+'/'+s.max+'点'+(s.elapsedMs!=null?' ・ '+formatDuration(s.elapsedMs):'')+'</div>'
      + (tagsHtml ? '<div>'+tagsHtml+'</div>' : '')
      + '</div>'
      + '<button class="btn-link danger" data-action="deletePastResult" data-sid="'+s.id+'">削除</button>'
      + '</div>';
  }).join('')+'</div>';
}

// ---- render: 成績推移（過去の結果をタグで絞り込み、得点率・所要時間・大問別得点率を表示） ----
function renderTrendTab(){
  var mode = (state.trendMode==='dashboard' || state.trendMode==='heatmap') ? state.trendMode : 'chart';
  var switcher = '<div style="margin-bottom:8px">'
    + '<button type="button" class="tag-pick '+(mode==='chart'?'on':'')+'" data-action="setTrendMode" data-mode="chart">推移グラフ</button>'
    + '<button type="button" class="tag-pick '+(mode==='dashboard'?'on':'')+'" data-action="setTrendMode" data-mode="dashboard">ダッシュボード</button>'
    + '<button type="button" class="tag-pick '+(mode==='heatmap'?'on':'')+'" data-action="setTrendMode" data-mode="heatmap">大問別分析</button>'
    + '</div>';
  if(mode==='dashboard') return switcher + renderDashboard();
  if(mode==='heatmap') return switcher + renderHeatmap();
  return switcher
    + '<p class="hint">タイトル・タグで絞り込み、得点率・所要時間・大問別得点率の推移を表示します。</p>'
    + renderFilterBar('trend', myAllSubs().map(function(s){ return s.examTags; }))
    + '<label>表示するデータ<select data-field="trendMetric" data-rerender="true">'
    + '<option value="rate" '+(state.trendMetric==='rate'?'selected':'')+'>得点率</option>'
    + '<option value="time" '+(state.trendMetric==='time'?'selected':'')+'>所要時間</option>'
    + '<option value="section" '+(state.trendMetric==='section'?'selected':'')+'>大問別得点率</option>'
    + '</select></label>'
    + '<div class="chart-wrap"><canvas id="trendChart"></canvas></div>'
    + '<div class="chart-legend" id="trendLegend"></div>';
}

// ---- ダッシュボード（模試を絞り込んで「表示」→ 表示後に指標を切り替える） ----
// 提出データに教科が無い古い記録は、模試側の教科で補う
function subSubject(sub){
  if(sub.subject) return sub.subject;
  var ex = getExams().filter(function(e){ return e.id===sub.examId; })[0];
  return ex ? (ex.subject||'') : '';
}

export function dashFilterIsEmpty(){
  var f = state.filters.dash;
  return !((f.text||'').trim()) && !((f.tags||[]).length);
}

function dashIsStale(){
  var a = state.dash.applied, f = state.filters.dash;
  if(!a) return false;
  var t = (f.text||'').trim();
  var tags = (f.tags||[]).slice().sort().join('\u0001');
  return a.text!==t || a.tags.slice().sort().join('\u0001')!==tags;
}

function dashSubs(){
  var a = state.dash.applied;
  if(!a) return [];
  return myAllSubs().filter(function(s){ return matchesFilterWith(a, s.examName, s.examTags); })
    .sort(function(x,y){ return (x.submittedAt||0)-(y.submittedAt||0); });
}

function pct1(x){ return (Math.round(x*10)/10)+'%'; }

function num1(x){ return String(Math.round(x*10)/10); }

function dashControlsHtml(){
  var empty = dashFilterIsEmpty();
  return '<button class="btn btn-primary" id="dashApplyBtn" data-action="applyDash"'+(empty?' disabled':'')+'>表示</button>'
    + '<p class="hint" id="dashStale" style="margin:6px 0 0">'
    + (empty ? '模試を絞り込んでから「表示」を押してください（検索文字かタグのどちらかが必要です）。'
             : (dashIsStale() ? '絞り込み条件が変わりました。「表示」を押すと表が更新されます。' : ''))
    + '</p>';
}

export function refreshDashControls(){
  var btn = document.getElementById('dashApplyBtn'), note = document.getElementById('dashStale');
  if(!btn || !note) return;
  var empty = dashFilterIsEmpty();
  btn.disabled = empty;
  note.textContent = empty ? '模試を絞り込んでから「表示」を押してください（検索文字かタグのどちらかが必要です）。'
    : (dashIsStale() ? '絞り込み条件が変わりました。「表示」を押すと表が更新されます。' : '');
}

function renderDashboard(){
  var head = renderFilterBar('dash', myAllSubs().map(function(s){ return s.examTags; })) + dashControlsHtml();
  if(!state.dash.applied) return head;
  var list = dashSubs();
  if(list.length===0) return head + '<p class="hint" style="margin-top:14px">該当する模試がありません。</p>';

  var m = state.dash.metrics;
  var chips = [['score','得点'],['max','満点'],['rate','得点率'],['time','所要時間'],['sections','大問別']].map(function(x){
    return '<button type="button" class="tag-pick '+(m[x[0]]?'on':'')+'" data-action="toggleDashMetric" data-metric="'+x[0]+'">'+x[1]+'</button>';
  }).join('');

  var exById = {};
  getExams().forEach(function(e){ exById[e.id] = e; });
  var rates = list.map(function(s){ return s.max>0 ? s.total/s.max*100 : null; });
  var secs = list.map(function(s){ return orderedSectionAgg(s, exById[s.examId]).map(function(ent){ return ent.data; }); });
  var n = list.length;
  function sum(arr){ return arr.reduce(function(a,b){ return a+b; }, 0); }
  function present(arr){ return arr.filter(function(v){ return v!=null; }); }
  function avgOf(arr){ var p = present(arr); return p.length ? sum(p)/p.length : null; }

  var subjects = []; list.forEach(function(s){ var sj = subSubject(s); if(sj && subjects.indexOf(sj)===-1) subjects.push(sj); });
  var secCounts = secs.map(function(a){ return a.length; });
  var maxSec = Math.max.apply(null, secCounts.concat([0]));
  var mixedSec = secCounts.some(function(c){ return c!==secCounts[0]; });

  var rows = [];
  function row(label, cells, total, avg, title){
    rows.push('<tr><th class="dash-sticky" scope="row"'+(title?' title="'+esc(title)+'"':'')+'>'+esc(label)+'</th>'
      + cells.map(function(c){ return '<td'+(c==null||c==='—'?' class="dash-empty"':'')+'>'+(c==null?'':esc(c))+'</td>'; }).join('')
      + '<td class="dash-agg'+(total==null||total==='—'?' dash-empty':'')+'">'+esc(total==null?'—':total)+'</td>'
      + '<td class="dash-agg'+(avg==null||avg==='—'?' dash-empty':'')+'">'+esc(avg==null?'—':avg)+'</td></tr>');
  }
  if(m.score) row('得点', list.map(function(s){ return String(s.total); }), num1(sum(list.map(function(s){ return s.total; }))), num1(sum(list.map(function(s){ return s.total; }))/n));
  if(m.max)   row('満点', list.map(function(s){ return String(s.max); }), num1(sum(list.map(function(s){ return s.max; }))), num1(sum(list.map(function(s){ return s.max; }))/n));
  if(m.rate){
    var ar = avgOf(rates);
    row('得点率', rates.map(function(r){ return r==null ? '—' : pct1(r); }), '—', ar==null ? '—' : pct1(ar));
  }
  if(m.time){
    var ts = list.map(function(s){ return s.elapsedMs!=null ? s.elapsedMs : null; });
    var at = avgOf(ts);
    row('所要時間', ts.map(function(t){ return t==null ? '—' : formatDuration(t); }), '—', at==null ? '—' : formatDuration(at));
  }
  if(m.sections){
    for(var i=0;i<maxSec;i++){
      var cellR = [], es = 0, ms = 0, rs = [], titles = [];
      secs.forEach(function(arr){
        var d = arr[i];
        if(!d){ cellR.push(null); return; }
        if(d.title && titles.indexOf(d.title)===-1) titles.push(d.title);
        var e = Number(d.earned)||0, mx = Number(d.max)||0;
        es += e; ms += mx;
        var r = mx>0 ? e/mx*100 : null;
        if(r!=null) rs.push(r);
        cellR.push(e+'/'+mx+(r!=null ? '（'+pct1(r)+'）' : ''));
      });
      row('第'+(i+1)+'問', cellR, es+'/'+ms, rs.length ? pct1(sum(rs)/rs.length) : '—', titles.join(' / '));
    }
  }

  var thead = '<tr><th class="dash-sticky" scope="col"></th>'
    + list.map(function(s){
        var sj = subSubject(s);
        return '<th scope="col" title="'+esc(s.examName||'')+'">'+esc(shortDate(s.submittedAt))
          + '<span class="dash-name">'+esc(s.examName||'')+'</span>'
          + (sj ? '<span class="dash-name">'+esc(sj)+'</span>' : '')+'</th>';
      }).join('')
    + '<th scope="col" class="dash-agg">合計</th><th scope="col" class="dash-agg">平均</th></tr>';

  var notes = '';
  if(subjects.length>1) notes += '<div class="dash-note">教科が混在しています（'+esc(subjects.join('・'))+'）。合計は参考値として見てください。</div>';
  if(m.sections && mixedSec) notes += '<div class="dash-note">大問数が異なる模試が含まれています。大問別は先頭からの順番（第n問）でそろえて表示し、存在しない大問は空欄です。</div>';

  return head
    + '<p style="margin:14px 0 4px"><b>模試件数 '+n+'</b></p>'
    + '<div>'+chips+'</div>'
    + notes
    + (rows.length ? '<div class="dash-wrap"><table class="dash-table"><thead>'+thead+'</thead><tbody>'+rows.join('')+'</tbody></table></div>'
                   : '<p class="hint" style="margin-top:12px">表示する指標を選んでください。</p>');
}

// ---- 大問別分析：ヒートマップ（行：模試、列：大問の順番、セル：得点率の色） ----
// 大問は名前ではなく順番（第n問）でそろえる。色は教科を問わず共通の基準（0%＝赤、50%＝黄、100%＝緑）。
var HEAT_STOPS = [[0,185,77,61],[50,217,174,92],[100,63,143,107]];

function heatRgba(rate, alpha){
  var r = Math.max(0, Math.min(100, rate));
  for(var i=1;i<HEAT_STOPS.length;i++){
    var a = HEAT_STOPS[i-1], b = HEAT_STOPS[i];
    if(r<=b[0]){
      var t = (r-a[0])/(b[0]-a[0]);
      var c = [1,2,3].map(function(k){ return Math.round(a[k]+(b[k]-a[k])*t); });
      return 'rgba('+c[0]+','+c[1]+','+c[2]+','+alpha+')';
    }
  }
  return 'rgba(63,143,107,'+alpha+')';
}

// 背景色は上塗り（グラデーション）にして、ライト／ダークどちらでも下地の色を活かす
function heatCellStyle(rate){
  if(rate==null) return '';
  var c = heatRgba(rate, 0.45);
  return ' style="background-image:linear-gradient('+c+','+c+')"';
}

export function heatFilterIsEmpty(){
  var f = state.filters.heat;
  return !((f.text||'').trim()) && !((f.tags||[]).length);
}

function heatIsStale(){
  var a = state.heat.applied, f = state.filters.heat;
  if(!a) return false;
  var t = (f.text||'').trim();
  return a.text!==t || a.tags.slice().sort().join('\u0001')!==(f.tags||[]).slice().sort().join('\u0001');
}

function heatSubs(){
  var a = state.heat.applied;
  if(!a) return [];
  return myAllSubs().filter(function(s){ return matchesFilterWith(a, s.examName, s.examTags); })
    .sort(function(x,y){ return (x.submittedAt||0)-(y.submittedAt||0); });
}

function heatNoteText(){
  return heatFilterIsEmpty() ? '模試を絞り込んでから「表示」を押してください（検索文字かタグのどちらかが必要です）。同じ入試形式の模試・過去問に絞ると比べやすくなります。'
    : (heatIsStale() ? '絞り込み条件が変わりました。「表示」を押すと表が更新されます。' : '');
}

function heatControlsHtml(){
  return '<button class="btn btn-primary" id="heatApplyBtn" data-action="applyHeat"'+(heatFilterIsEmpty()?' disabled':'')+'>表示</button>'
    + '<p class="hint" id="heatStale" style="margin:6px 0 0">'+heatNoteText()+'</p>';
}

export function refreshHeatControls(){
  var btn = document.getElementById('heatApplyBtn'), note = document.getElementById('heatStale');
  if(!btn || !note) return;
  btn.disabled = heatFilterIsEmpty();
  note.textContent = heatNoteText();
}

function renderHeatmap(){
  var head = '<p class="hint">同じ入試形式の模試・過去問をタグで絞り込み、大問（第n問）ごとの得点率を色で比べます。</p>'
    + renderFilterBar('heat', myAllSubs().map(function(s){ return s.examTags; })) + heatControlsHtml();
  if(!state.heat.applied) return head;
  var list = heatSubs();
  if(list.length===0) return head + '<p class="hint" style="margin-top:14px">該当する模試がありません。</p>';

  var exById = {};
  getExams().forEach(function(e){ exById[e.id] = e; });
  var ents = list.map(function(s){ return orderedSectionAgg(s, exById[s.examId]); });
  var secs = ents.map(function(a){ return a.map(function(ent){ return ent.data; }); });
  var counts = secs.map(function(a){ return a.length; });
  var maxSec = Math.max.apply(null, counts.concat([0]));
  var mixedSec = counts.some(function(c){ return c!==counts[0]; });
  var orderUnknown = ents.some(function(a){ return a.length>0 && !a.orderKnown; });
  var subjects = []; list.forEach(function(s){ var sj = subSubject(s); if(sj && subjects.indexOf(sj)===-1) subjects.push(sj); });

  function rateOf(d){ var mx = Number(d.max)||0; return mx>0 ? (Number(d.earned)||0)/mx*100 : null; }
  function pct0(r){ return Math.round(r)+'%'; }
  function cell(r, tip){
    if(r==null) return '<td class="dash-empty heat-cell">'+(tip===undefined ? '' : '—')+'</td>';
    return '<td class="heat-cell"'+heatCellStyle(r)+(tip?' title="'+esc(tip)+'"':'')+'>'+pct0(r)+'</td>';
  }
  function avgOf(arr){ var p = arr.filter(function(v){ return v!=null; }); return p.length ? p.reduce(function(a,b){ return a+b; },0)/p.length : null; }

  var colRates = []; for(var j=0;j<maxSec;j++) colRates.push([]);
  var totalRates = [];
  var body = list.map(function(s, i){
    var sj = subSubject(s);
    var tds = '';
    for(var k=0;k<maxSec;k++){
      var d = secs[i][k];
      if(!d){ tds += '<td class="dash-empty heat-cell"></td>'; continue; }
      var r = rateOf(d);
      if(r!=null) colRates[k].push(r);
      tds += cell(r, '第'+(k+1)+'問'+(d.title ? '（'+d.title+'）' : '')+'：'+(Number(d.earned)||0)+'/'+(Number(d.max)||0)+'点', true);
    }
    var tr = s.max>0 ? s.total/s.max*100 : null;
    if(tr!=null) totalRates.push(tr);
    tds += cell(tr, '全体：'+s.total+'/'+s.max+'点');
    return '<tr><th class="dash-sticky" scope="row" title="'+esc(s.examName||'')+'">'+esc(shortDate(s.submittedAt))
      + '<span class="dash-name">'+esc(s.examName||'')+'</span>'
      + (sj ? '<span class="dash-name">'+esc(sj)+'</span>' : '')+'</th>'+tds+'</tr>';
  }).join('');

  var avgTds = colRates.map(function(arr){ var a = avgOf(arr); return cell(a); }).join('') + cell(avgOf(totalRates));
  var thead = '<tr><th class="dash-sticky" scope="col"></th>';
  for(var c=0;c<maxSec;c++) thead += '<th scope="col">第'+(c+1)+'問</th>';
  thead += '<th scope="col" class="dash-agg">全体</th></tr>';

  var notes = '';
  if(subjects.length>1) notes += '<div class="dash-note">教科が混在しています（'+esc(subjects.join('・'))+'）。色は教科を問わず同じ基準です。</div>';
  if(mixedSec) notes += '<div class="dash-note">構成が異なる試験が含まれています。大問は先頭からの順番（第n問）でそろえて表示し、存在しない大問は空欄です。</div>';
  if(orderUnknown) notes += '<div class="dash-note">大問の順番を確認できない結果が含まれています。その行の列の並びは参考値です。</div>';

  return head
    + '<p style="margin:14px 0 4px"><b>模試件数 '+list.length+'</b></p>'
    + notes
    + (maxSec===0 ? '<p class="hint" style="margin-top:12px">大問別の得点が保存された結果がありません。</p>'
      : '<div class="dash-wrap"><table class="dash-table heat-table"><thead>'+thead+'</thead><tbody>'+body
        + '<tr class="heat-avg"><th class="dash-sticky" scope="row">平均得点率</th>'+avgTds+'</tr></tbody></table></div>'
        + '<div class="heat-legend"><span>0%</span><span class="heat-bar"></span><span>100%</span><span>（セルの数字は得点率。色は補助です）</span></div>');
}

// キャンバスに手描きで折れ線グラフを描く（得点率・所要時間・大問別得点率）
export function drawTrendChart(){
  var canvas = document.getElementById('trendChart');
  if(!canvas) return;
  var legend = document.getElementById('trendLegend');
  var list = trendFilteredSortedSubs();
  var ctx = canvas.getContext('2d');
  var rect = canvas.getBoundingClientRect();
  var dpr = window.devicePixelRatio || 1;
  canvas.width = Math.max(1, Math.round(rect.width*dpr));
  canvas.height = Math.max(1, Math.round(rect.height*dpr));
  ctx.setTransform(dpr,0,0,dpr,0,0);
  var W = rect.width, H = rect.height;
  ctx.clearRect(0,0,W,H);
  if(legend) legend.innerHTML = '';
  var cs = getComputedStyle(document.documentElement);
  var lineColor = (cs.getPropertyValue('--accent')||'#35406B').trim();
  var gridColor = (cs.getPropertyValue('--line')||'#ddd').trim();
  var textColor = (cs.getPropertyValue('--ink-soft')||'#666').trim();
  if(list.length===0){
    ctx.fillStyle = textColor; ctx.font = '13px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('データがありません', W/2, H/2);
    return;
  }
  var pad = {l:34, r:12, t:14, b:22};
  var plotW = W-pad.l-pad.r, plotH = H-pad.t-pad.b;
  var palette = ['#3B6EA5','#3F8F6B','#B94D3D','#9C6B1F','#35406B','#5B6178'];

  function xAt(i){ return pad.l + (list.length<=1 ? plotW/2 : plotW*i/(list.length-1)); }
  function drawAxes(maxY, yFmt){
    ctx.strokeStyle = gridColor; ctx.lineWidth = 1;
    ctx.beginPath();
    for(var g=0; g<=4; g++){ var y = pad.t + plotH*g/4; ctx.moveTo(pad.l,y); ctx.lineTo(W-pad.r,y); }
    ctx.stroke();
    ctx.fillStyle = textColor; ctx.font = '10px sans-serif'; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    for(var g2=0; g2<=4; g2++){
      var val = maxY*(1-g2/4), y2 = pad.t + plotH*g2/4;
      ctx.fillText(yFmt(val), pad.l-6, y2);
    }
  }
  var vmax = 100;
  function drawLine(values, color){
    ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.beginPath();
    var started = false;
    values.forEach(function(v,i){
      if(v==null){ started=false; return; }
      var x=xAt(i), y=pad.t+plotH-(v/vmax)*plotH;
      if(!started){ ctx.moveTo(x,y); started=true; } else { ctx.lineTo(x,y); }
    });
    ctx.stroke();
    ctx.fillStyle = color;
    values.forEach(function(v,i){
      if(v==null) return;
      var x=xAt(i), y=pad.t+plotH-(v/vmax)*plotH;
      ctx.beginPath(); ctx.arc(x,y,2.5,0,Math.PI*2); ctx.fill();
    });
  }

  if(state.trendMetric==='time'){
    var mins = list.map(function(s){ return s.elapsedMs!=null ? s.elapsedMs/60000 : null; });
    var maxMin = Math.max.apply(null, mins.filter(function(v){return v!=null;}).concat([0]));
    vmax = Math.max(10, Math.ceil(maxMin/10)*10);
    drawAxes(vmax, function(v){ return Math.round(v)+'分'; });
    drawLine(mins, lineColor);
  } else if(state.trendMetric==='section'){
    var namesOrder = [];
    list.forEach(function(s){
      var ex = getExams().filter(function(e){ return e.id===s.examId; })[0];
      orderedSectionAgg(s, ex).forEach(function(ent){
        var nm = ent.data.title || '大問';
        if(namesOrder.indexOf(nm)===-1) namesOrder.push(nm);
      });
    });
    vmax = 100;
    drawAxes(vmax, function(v){ return Math.round(v)+'%'; });
    namesOrder.slice(0,6).forEach(function(nm, ni){
      var vals = list.map(function(s){
        var ex2 = getExams().filter(function(e){ return e.id===s.examId; })[0];
        var hit = orderedSectionAgg(s, ex2).map(function(ent){ return ent.data; }).filter(function(a){ return (a.title||'大問')===nm; })[0];
        if(!hit || !hit.max) return null;
        return hit.earned/hit.max*100;
      });
      var color = palette[ni%palette.length];
      drawLine(vals, color);
      if(legend){
        var chip = document.createElement('span');
        chip.innerHTML = '<span class="dot" style="background:'+color+'"></span>'+esc(nm);
        legend.appendChild(chip);
      }
    });
  } else {
    var rates = list.map(function(s){ return s.max>0 ? s.total/s.max*100 : 0; });
    vmax = 100;
    drawAxes(vmax, function(v){ return Math.round(v)+'%'; });
    drawLine(rates, lineColor);
  }

  ctx.fillStyle = textColor; ctx.font = '10px sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
  ctx.fillText(shortDate(list[0].submittedAt), pad.l, H-pad.b+6);
  if(list.length>1){
    ctx.textAlign = 'right';
    ctx.fillText(shortDate(list[list.length-1].submittedAt), W-pad.r, H-pad.b+6);
  }
}

export function renderAnswerScreen(){
  var exam = getExams().filter(function(e){ return e.id===state.currentExamId; })[0];
  if(!exam) return '<p class="empty">模試が見つかりません。</p>';
  var answers = state.currentAnswers;
  var timer = state.examTimer || makeBlankExamTimer();
  var limitMs = examTimeLimitMsOf(exam);
  var lapsById = {};
  (timer.laps||[]).forEach(function(l){ lapsById[l.sectionId] = l; });
  var globalNo = 0;
  var sectionsHtml = (exam.sections||[]).map(function(sec, si){
    var qsHtml = (sec.questions||[]).map(function(q){
      globalNo++;
      var sheet = sheetFor(exam.subject);
      var n = (Number(q.choices)>0) ? Math.min(Number(q.choices), sheet.length) : sheet.length;
      var bubbles = '';
      for(var i=0;i<n;i++){
        var val = sheet[i];
        var selected = answers[q.id]===val;
        bubbles += '<button type="button" class="bubble '+(selected?'selected':'')+'" data-action="pickAnswer" data-qid="'+q.id+'" data-num="'+val+'">'+choiceLabel(val)+'</button>';
      }
      // 表示する番号は、模試に登録した問題番号(no)を優先する（欠番があっても解答欄の番号とずれない）。空のときだけ通し番号
      var shownNo = (q.no!=null && String(q.no).trim()!=='') ? String(q.no).trim() : String(globalNo);
      return '<div class="q-row"><div class="q-no">'+esc(shownNo)+'</div><div class="bubbles'+(n>10?' dense':'')+'">'+bubbles+'</div></div>';
    }).join('');
    // 大問名は結果画面でのみ表示し、解答画面には出さない。区切りとラップ記録ボタンだけ挟む。
    var divider = si>0 ? '<div class="section-divider"></div>' : '';
    var lap = lapsById[sec.id];
    var lapCtl = '<div class="lap-capture">'
      + '<span>'+(lap ? 'ここまでの区切り: 記録済み '+formatDuration(lap.lapMs) : 'ここまでの区切り')+'</span>'
      + '<button class="btn-link" data-action="recordExamLap" data-secid="'+sec.id+'">'+(lap?'更新':'ラップを記録')+'</button>'
      + '</div>';
    return divider+qsHtml+lapCtl;
  }).join('');
  return ''
    + '<div class="answer-head">'
    + '<div class="topbar"><button class="btn-link" data-action="leaveAnswerScreen">← 一覧に戻る</button><h1>'+esc(exam.name)+'</h1><div></div></div>'
    + '<div class="exam-timer-bar'+(limitMs?' has-limit':'')+'"><div class="timer-group">'
    + '<div class="timer-cell"><span class="timer-label">経過</span><span id="examTimerClock" class="timer-clock">'+formatDuration(examTimerElapsedMs())+'</span></div>'
    + (limitMs ? '<div class="timer-cell"><span class="timer-label">残り</span><span id="examTimerRemain" class="timer-clock'+((limitMs-examTimerElapsedMs())<=5*60000?' low':'')+'">'+formatDuration(Math.ceil(Math.max(0,limitMs-examTimerElapsedMs())/1000)*1000)+'</span></div>' : '')
    + '</div>'
    + '<button class="btn btn-secondary" data-action="toggleExamTimer">'+(timer.running?'一時停止':'再開')+'</button></div>'
    + '</div>'
    + '<div class="exam-sub">'+esc(exam.subject)+' ・ '+esc(exam.year||'')+'</div>'
    + (exam.problemUrl ? '<a class="problem-link" href="'+esc(exam.problemUrl)+'" target="_blank" rel="noopener noreferrer">問題</a>' : '')
    + sectionsHtml
    + '<div class="answer-footer">'
    + '<button class="btn btn-secondary btn-block" data-action="saveDraft">途中保存</button>'
    + '<button class="btn btn-primary btn-block" data-action="confirmSubmit">採点する</button>'
    + '</div>';
}

// 不正解だった問題の「正解」を表示する。複数回答は候補一覧、完全解答はグループの正解
// （組み合わせモードなら登録済みの組み合わせ、個別モードならその問題自身の正解）を返す。
export function correctAnswerLabel(exam, q){
  if(q.type==='multi'){
    var c = q.candidates||[];
    return c.length ? c.map(choiceLabel).join('・') : null;
  }
  if(q.type==='complete' && q.groupId){
    var g = (exam.groups||[]).filter(function(x){ return x.groupId===q.groupId; })[0];
    if(!g) return null;
    if(g.mode==='individual') return q.answer!=null ? choiceLabel(q.answer) : null;
    if(!g.combos || !g.combos.length) return null;
    return g.combos.map(function(c){ return c.map(choiceLabel).join('・'); }).join(' または ');
  }
  return q.answer!=null ? choiceLabel(q.answer) : null;
}

export function renderExamResult(){
  var sub = state.currentSubmission;
  var exam = getExams().filter(function(e){ return e.id===sub.examId; })[0];
  var rate = sub.max>0 ? Math.round(sub.total/sub.max*1000)/10 : 0;
  var lapsById = {};
  (sub.laps||[]).forEach(function(l){ lapsById[l.sectionId] = l; });
  var secList = orderedSectionAgg(sub, exam);
  var secSumMax = 0, secSumEarned = 0;
  secList.forEach(function(ent){ secSumMax += (Number(ent.data.max)||0); secSumEarned += (Number(ent.data.earned)||0); });
  var sectionRows = secList.map(function(ent, idx){
    var sid = ent.id, s = ent.data;
    var pct = s.max>0 ? Math.round(s.earned/s.max*1000)/10 : 0;
    var lap = lapsById[sid];
    var secTitle = (s.title||'').trim() || (secList.orderKnown ? '第'+(idx+1)+'問' : '（名称未設定）');
    return '<div class="result-row"><span>'+esc(secTitle)+'</span><span>'+s.earned+' / '+s.max+'点（'+pct+'%）</span>'+(lap?'<span>'+formatDuration(lap.lapMs)+'</span>':'')+'</div>';
  }).join('');
  // 大問別の合計が総合点と合わないとき（古い形式で保存された結果など）は、差分を隠さず別行で見せる
  if(secSumMax!==sub.max || secSumEarned!==sub.total){
    sectionRows += '<div class="result-row"><span>（大問に含まれない配点）</span><span>'+(sub.total-secSumEarned)+' / '+(sub.max-secSumMax)+'点</span></div>';
  }
  function qRowHtml(exam, q){
    var r = sub.perQuestion[q.id];
    if(!r) return '';
    var status = r.correct===true ? '<span class="mark ok">○</span>' : r.correct===false ? '<span class="mark ng">×</span>' : '<span class="mark unknown">―</span>';
    var yourAnsRaw = sub.answers[q.id];
    var yourAns = yourAnsRaw!=null ? choiceLabel(yourAnsRaw) : '未回答';
    var correctLabel = r.correct===false ? correctAnswerLabel(exam, q) : null;
    var correctAnsHtml = correctLabel!=null ? '<span class="ans">正解: '+esc(correctLabel)+'</span>' : '';
    return '<div class="q-result-row"><span class="qn">'+esc(q.no)+'</span>'+status+'<span class="ya">あなたの解答: '+esc(String(yourAns))+'</span>'+correctAnsHtml+'</div>';
  }
  function cgRowHtml(c){
    var st = c.correct===true ? '<span class="mark ok">○</span>' : c.correct===false ? '<span class="mark ng">×</span>' : '<span class="mark unknown">―</span>';
    var ansText = (c.answerPairs||[]).map(function(a){ return '問'+a.no+'='+(a.value==null?'未回答':choiceLabel(a.value)); }).join('、');
    var detail = esc('あなたの解答: '+ansText);
    if(c.correct!==true && c.condText) detail += '<br>'+esc('条件: '+c.condText);
    return '<div class="cg-result"><div class="cg-head">'+st+'<span class="cg-title">'+esc(c.label)+'</span><span class="cg-pts">+'+c.earned+' / '+c.points+'点</span></div>'
      + '<div class="cg-detail">'+detail+'</div></div>';
  }
  // 条件付き配点は、計上先の大問の中に入れる（大問が特定できないものだけ、末尾の別枠に出す）
  var examSecs = exam ? (exam.sections||[]) : [];
  var secIdSet = {};
  examSecs.forEach(function(sec){ secIdSet[sec.id] = true; });
  var cgBySec = {}, cgLoose = [];
  (sub.conditionalResults||[]).forEach(function(c){
    var html = cgRowHtml(c);
    if(c.sectionId && secIdSet[c.sectionId]){ (cgBySec[c.sectionId] = cgBySec[c.sectionId] || []).push(html); }
    else cgLoose.push(html);
  });
  var aggById = {};
  secList.forEach(function(ent){ aggById[ent.id] = ent.data; });
  // 問題ごとの結果を大問ごとに区切って表示する
  var qRows = examSecs.map(function(sec, si){
    var rows = (sec.questions||[]).map(function(q){ return qRowHtml(exam, q); }).join('');
    var cgs = (cgBySec[sec.id]||[]).join('');
    if(!rows && !cgs) return '';
    var agg = aggById[sec.id];
    var title = (sec.title||'').trim() || ('第'+(si+1)+'問');
    return '<div class="q-section"><div class="q-section-head"><span>'+esc(title)+'</span>'
      + (agg ? '<span class="q-section-score">'+(Number(agg.earned)||0)+' / '+(Number(agg.max)||0)+'点</span>' : '')
      + '</div><div class="q-result-list">'+rows+cgs+'</div></div>';
  }).join('');
  var cgHtml = cgLoose.length ? '<h2>条件付き配点</h2><div class="q-result-list">'+cgLoose.join('')+'</div>' : '';
  return ''
    + '<div class="topbar"><button class="btn-link" data-action="backFromResult">← 戻る</button><h1>結果</h1><div></div></div>'
    + '<div class="score-hero"><div class="score-num">'+sub.total+'<span class="score-max">/ '+sub.max+'点</span></div><div class="score-rate">正答率 '+rate+'%</div>'
    + (sub.elapsedMs!=null ? '<div class="score-rate">所要時間 '+formatDuration(sub.elapsedMs)+'</div>' : '')
    + (sub.autoSubmitted ? '<div class="score-rate">試験時間が終了したため自動で採点されました</div>' : '')
    + '</div>'
    + (exam && exam.explanationUrl ? '<a class="explanation-link" href="'+esc(exam.explanationUrl)+'" target="_blank" rel="noopener noreferrer">解説</a>' : '')
    + '<div class="export-box"><div class="export-title">結果を書き出す</div>'
    + '<p class="hint" style="margin:4px 0 10px">問題のPDFと一緒にチャットAIへ貼り付けると、どこが弱いか・なぜ間違えたかを分析してもらえます。</p>'
    + '<div class="export-btns"><button class="btn btn-primary" data-action="copyResultForAi">分析依頼文つきでコピー</button>'
    + '<button class="btn btn-secondary" data-action="copyResultText">結果だけコピー</button></div>'
    + (state.exportShown && state.exportShown.sid===sub.id ? '<textarea readonly rows="8">'+esc(state.exportShown.text)+'</textarea>' : '')
    + '</div>'
    + '<h2>大問別結果</h2><div class="result-table">'+sectionRows+'</div>'
    + '<h2>問題ごとの結果</h2>'+qRows
    + cgHtml
    + '<button class="btn btn-secondary btn-block" style="margin-top:20px" data-action="backFromResult">← 戻る</button>';
}
