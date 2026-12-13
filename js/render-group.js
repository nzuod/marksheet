// ---- render: グループタブ（生徒側） ----
import { createChart, rateAxis } from "./chart.js";
import { buildSets, groupExams, latestSet } from "./groups.js";
import { matchesFilter, myAllSubs, renderFilterBar, sortExams, state } from "./state.js";
import { getDrafts, getExams, getGoalLines, getGroups, getSettingsStatus } from "./store.js";
import { esc, shortDate } from "./util.js";

function pct1(x){ return x==null ? '—' : (Math.round(x*10)/10)+'%'; }

// 今開いているグループと、その模試・セットをまとめて取り出す。無ければ null
function currentGroup(){
  var g = getGroups().filter(function(x){ return x.id===state.group.id; })[0];
  if(!g) return null;
  var subs = myAllSubs();
  var exams = groupExams(g.examIds, getExams(), subs);
  return { group:g, subs:subs, exams:exams, sets:buildSets(exams.map(function(e){ return e.id; }), subs, g.setOverrides) };
}

export function renderGroupTab(){
  var status = getSettingsStatus();
  if(status!=='ready') return '<p class="empty">'+(status==='error' ? 'グループを読み込めませんでした。時間をおいて、ページを再読み込みしてください。' : '読み込み中…')+'</p>';
  if(state.group.view==='new') return '<h2>新しいグループ</h2>'+renderEditor();
  if(state.group.view==='detail'){
    var cur = currentGroup();
    if(cur) return renderDetail(cur);
  }
  return renderGroupList();
}

// ---- 一覧（カード） ----
function renderGroupList(){
  var subs = myAllSubs();
  var cards = getGroups().map(function(g){
    var exams = groupExams(g.examIds, getExams(), subs);
    var latest = latestSet(buildSets(exams.map(function(e){ return e.id; }), subs, g.setOverrides));
    return '<button type="button" class="group-card" data-action="openGroup" data-id="'+esc(g.id)+'">'
      + '<span class="group-name">'+esc(g.name)+'</span>'
      + '<span class="group-meta">模試 '+exams.length+'件</span>'
      + (latest
        ? '<span class="group-stat"><b>'+pct1(latest.rate)+'</b><span>'+latest.no+'回目セット ・ '+latest.count+'/'+exams.length+'科目</span></span>'
        : '<span class="group-meta">まだ提出がありません ・ 0/'+exams.length+'科目</span>')
      + '</button>';
  }).join('');
  return (cards || '<p class="empty">グループはまだありません。</p>')
    + '<button class="btn btn-primary btn-block" data-action="newGroup">＋ 新しいグループ</button>';
}

// ---- 詳細：模試リスト → グラフ → 内訳 → 編集 ----
function renderDetail(cur){
  return '<div class="group-head"><button class="btn-link" data-action="backToGroups">← グループ一覧</button><h2>'+esc(cur.group.name)+'</h2></div>'
    + renderGroupExamList(cur)
    + '<h3 class="section-title">合計の推移</h3>'
    + '<div class="chart-wrap"><canvas id="groupChart" data-action="pickSetPoint"></canvas></div>'
    + '<p class="group-point" id="groupPoint"></p>'
    + '<h3 class="section-title">内訳</h3>'
    + renderMatrix(cur)
    + '<button class="btn btn-secondary btn-block group-edit-toggle" data-action="toggleGroupEditor">グループを編集 '+(state.group.draft?'▲':'▼')+'</button>'
    + (state.group.draft ? renderEditor() : '')
    + renderSetPicker(cur);
}

function renderGroupExamList(cur){
  if(!cur.exams.length) return '<p class="empty">模試が入っていません。下の「グループを編集」から選んでください。</p>';
  var drafts = getDrafts();
  return '<div class="exam-list">'+cur.exams.map(function(e){
    var count = cur.subs.filter(function(s){ return s.examId===e.id; }).length;
    var hasDraft = !!drafts[state.user.key+'__'+e.id];
    var meta = [e.subject, e.year, count>0 ? count+'回受験済み' : '未受験'].filter(Boolean).join(' ・ ');
    return '<div class="group-exam"><div><div class="exam-item-name">'+esc(e.name)+'</div><div class="exam-item-meta">'+esc(meta)+'</div></div>'
      + (e.published
        ? '<button class="btn '+(hasDraft?'btn-primary':'btn-secondary')+'" data-action="openExam" data-eid="'+esc(e.id)+'">'+(hasDraft?'つづき':'受験する')+'</button>'
        : '<span class="pill pill-hidden">非公開</span>')
      + '</div>';
  }).join('')+'</div>';
}

function renderMatrix(cur){
  if(!cur.sets.length) return '<p class="hint">提出すると、ここに回ごとの得点が並びます。</p>';
  var overrides = cur.group.setOverrides;
  var head = '<tr><th class="dash-sticky" scope="col">セット</th>'+cur.exams.map(function(e){
    return '<th scope="col" title="'+esc(e.name)+'">'+esc(e.name)+'<span class="dash-name">'+esc(e.subject)+'</span></th>';
  }).join('')+'<th scope="col" class="dash-agg">合計</th></tr>';
  var body = cur.sets.map(function(set){
    var tds = cur.exams.map(function(e){
      var s = set.cells[e.id];
      if(!s) return '<td class="dash-empty matrix-cell">—</td>';
      var manual = Number(overrides[s.id])===set.no;
      return '<td class="matrix-cell"><button type="button" class="matrix-btn'+(manual?' manual':'')+'" data-action="openSetPicker" data-sid="'+esc(s.id)+'">'
        + s.total+'<small>/'+s.max+'</small>'+(manual?'<span class="matrix-flag">手動</span>':'')+'</button></td>';
    }).join('');
    var total = set.count ? set.total+'<small>/'+set.max+'</small><span class="matrix-rate">'+pct1(set.rate)+'</span>' : '—';
    return '<tr><th class="dash-sticky" scope="row">'+set.no+'回目</th>'+tds+'<td class="dash-agg matrix-total">'+total+'</td></tr>';
  }).join('');
  return '<div class="dash-wrap"><table class="dash-table matrix-table"><thead>'+head+'</thead><tbody>'+body+'</tbody></table></div>';
}

// セルをタップしたときの付け替え先の選択
function renderSetPicker(cur){
  var sub = cur.subs.filter(function(s){ return s.id===state.group.cell; })[0];
  if(!sub) return '';
  var now = cur.sets.filter(function(set){ return set.cells[sub.examId] && set.cells[sub.examId].id===sub.id; })[0];
  if(!now) return '';
  var buttons = '';
  for(var no=1; no<=cur.sets.length+1; no++){
    buttons += '<button type="button" class="pager-btn'+(no===now.no?' active':'')+'" data-action="moveToSet" data-set="'+no+'">'+no+'回目</button>';
  }
  return '<div class="modal-backdrop"><div class="modal">'
    + '<p><b>'+esc(sub.examName)+'</b><br>'+esc(shortDate(sub.submittedAt))+' 提出 ・ '+sub.total+'/'+sub.max+'点（今は'+now.no+'回目セット）</p>'
    + '<p class="hint">移動先のセット</p><div class="set-picker">'+buttons+'</div>'
    + '<div class="modal-actions">'
    + (cur.group.setOverrides[sub.id] ? '<button class="btn btn-secondary" data-action="moveToSet" data-set="">自動に戻す</button>' : '')
    + '<button class="btn btn-secondary" data-action="closeSetPicker">閉じる</button></div>'
    + '</div></div>';
}

// ---- 作成・編集（名前、模試の選択、削除） ----
// 選択肢：公開中の模試と、グループに入っていて結果がある非公開の模試
function editorCandidates(){
  var published = getExams().filter(function(e){ return e.status==='published'; });
  var ids = {};
  published.forEach(function(e){ ids[e.id] = true; });
  var hidden = groupExams(state.group.draft.examIds, getExams(), myAllSubs()).filter(function(e){ return !e.published && !ids[e.id]; });
  return sortExams(published, 'yearDesc').concat(hidden);
}

export function renderGroupPickBody(){
  var draft = state.group.draft;
  var list = editorCandidates().filter(function(e){ return matchesFilter('group', e.name, e.tags); });
  if(!list.length) return '<p class="hint">条件に合う模試はありません。</p>';
  return list.map(function(e){
    var meta = [e.subject, e.year, e.status==='published' ? '' : '非公開'].filter(Boolean).join(' ・ ');
    return '<label class="check pick-row"><input type="checkbox" data-action="toggleGroupExam" data-eid="'+esc(e.id)+'"'+(draft.examIds.indexOf(e.id)!==-1?' checked':'')+'>'
      + '<span><span class="pick-name">'+esc(e.name)+'</span><span class="exam-item-meta">'+esc(meta)+'</span>'
      + (e.tags||[]).map(function(t){ return '<span class="tag-chip">'+esc(t)+'</span>'; }).join('')+'</span></label>';
  }).join('');
}

export function selectedCountText(){
  var ids = state.group.draft.examIds;
  return '選択中 '+editorCandidates().filter(function(e){ return ids.indexOf(e.id)!==-1; }).length+'件';
}

function renderEditor(){
  var draft = state.group.draft;
  if(!draft) return '';
  return '<div class="group-editor group-form">'
    + '<label>グループ名<input type="text" data-field="group.draft.name" value="'+esc(draft.name)+'" placeholder="例: 共テ本番セット"></label>'
    + renderFilterBar('group', editorCandidates().map(function(e){ return e.tags; }))
    + '<p class="hint" id="groupPickCount">'+selectedCountText()+'</p>'
    + '<div class="pick-list" id="groupPickBody">'+renderGroupPickBody()+'</div>'
    + (state.group.error ? '<p class="error">'+esc(state.group.error)+'</p>' : '')
    + '<div class="goal-actions"><button class="btn btn-secondary" data-action="cancelGroup">キャンセル</button>'
    + '<button class="btn btn-primary" data-action="saveGroup">保存</button></div>'
    + (draft.id ? '<button class="btn-link danger" data-action="deleteGroup">このグループを削除</button>' : '')
    + '</div>';
}

// ---- 合計%の推移グラフ ----
// 提出のあるセットだけを、セット内の最後の提出日の順に並べる
function chartPoints(cur){
  return cur.sets.filter(function(s){ return s.rate!=null; }).sort(function(a,b){ return a.date-b.date || a.no-b.no; });
}

var pointXs = []; // 直前に描いた点の横位置（タップ位置から点を選ぶため）

export function drawGroupChart(){
  var canvas = document.getElementById('groupChart');
  if(!canvas) return;
  var cur = currentGroup();
  if(!cur) return;
  var info = document.getElementById('groupPoint');
  var points = chartPoints(cur);
  var chart = createChart(canvas, points.length);
  pointXs = points.map(function(p, i){ return { x:chart.xAt(i), no:p.no }; });
  if(info) info.textContent = '';
  if(!points.length){ chart.message('まだ提出がありません'); return; }
  var lines = getGoalLines().filter(function(l){ return l.groupId===cur.group.id; });
  var rates = points.map(function(p){ return p.rate; });
  var axis = rateAxis(rates.concat(lines.map(function(l){ return l.rate; })));
  chart.setRange(axis.min, axis.max);
  chart.drawAxes(function(v){ return Math.round(v)+'%'; });
  chart.drawGoals(lines);
  chart.drawLine(rates);
  chart.drawDates(points.map(function(p){ return p.date; }));
  // 選んだ点（未選択・消えた番号なら最新の点）の内訳を下に出す
  var i = points.map(function(p){ return p.no; }).indexOf(state.group.point);
  if(i===-1) i = points.length-1;
  var p = points[i];
  chart.drawMarker(i, p.rate);
  if(info) info.textContent = p.no+'回目セット（'+shortDate(p.date)+'）　'+pct1(p.rate)+' ・ '+p.total+'/'+p.max+'点 ・ '+p.count+'/'+cur.exams.length+'科目';
}

// タップした横位置にいちばん近い点のセット番号
export function setNoAt(x){
  return pointXs.reduce(function(best, p){ return !best || Math.abs(p.x-x)<Math.abs(best.x-x) ? p : best; }, null);
}
