import { parseNoList } from "./scoring.js";
import { state } from "./state.js";
import { esc } from "./util.js";

export function allQuestionsOf(exam){
  var qs = [];
  (exam.sections||[]).forEach(function(sec){
    (sec.questions||[]).forEach(function(q){
      var copy = Object.assign({}, q);
      copy.sectionId = sec.id;
      copy.sectionTitle = sec.title;
      qs.push(copy);
    });
  });
  return qs;
}

// 条件付き配点グループの加点を、どの大問に計上するか決める。
// 管理画面で大問を指定していればそれ、なければ「最初の対象問題が属する大問」。
// 保存済みの形式(targets/branches[].targets)と編集中の形式(andTargets/branches[].targetsText)の両方を受け付ける。
export function condGroupSectionId(sections, cg){
  sections = sections || [];
  if(cg.sectionId){
    for(var i=0;i<sections.length;i++){ if(sections[i].id===cg.sectionId) return cg.sectionId; }
  }
  var firstNo = null;
  var editing = (cg.andTargets!==undefined || (cg.branches && cg.branches[0] && cg.branches[0].targetsText!==undefined));
  if(cg.mode==='branch'){
    (cg.branches||[]).forEach(function(b){
      if(firstNo!=null) return;
      var list = editing ? parseNoList(b.targetsText) : (b.targets||[]);
      if(list.length) firstNo = String(list[0]);
    });
  } else {
    (editing ? (cg.andTargets||[]) : (cg.targets||[])).forEach(function(t){
      if(firstNo!=null) return;
      var no = editing ? parseNoList(t.no)[0] : t.no;
      if(no!=null && String(no)!=='') firstNo = String(no);
    });
  }
  if(firstNo==null) return null;
  for(var si=0; si<sections.length; si++){
    var qs = sections[si].questions||[];
    for(var qi=0; qi<qs.length; qi++){
      if(String(qs[qi].no).trim()===String(firstNo).trim()) return sections[si].id;
    }
  }
  return null;
}

// 管理画面用：編集中の模試の配点内訳（大問ごと／総合点）を、採点処理(gradeExam)と同じ規則で数える。
export function computePointsSummary(exam){
  var sections = exam.sections||[];
  var rows = sections.map(function(sec, si){
    return { id:sec.id, title:(sec.title||'').trim() || ('第'+(si+1)+'問'), n:(sec.questions||[]).length, q:0, grp:0, cond:0 };
  });
  var rowById = {};
  rows.forEach(function(r){ rowById[r.id] = r; });
  var groupMap = {};
  (exam.groups||[]).forEach(function(g){ var id=(g.groupId||'').trim(); if(id) groupMap[id] = g; });
  var warnings = [];
  var counted = {};
  sections.forEach(function(sec, si){
    (sec.questions||[]).forEach(function(q){
      var type = q.type||'normal';
      var pts = Number(q.points)||0;
      if(type==='complete'){
        var gid = (q.groupId||'').trim();
        if(!gid){ warnings.push('問'+q.no+'：完全解答なのにグループIDが空です（採点・配点の対象外になります）'); return; }
        if(pts) warnings.push('問'+q.no+'：完全解答の問題自身の配点（'+pts+'）は加算されません。配点はグループ側に入力してください');
        if(!counted[gid]){
          counted[gid] = true;
          var g = groupMap[gid];
          if(!g) warnings.push('グループID「'+gid+'」が完全解答グループに登録されていません（0点扱い）');
          else rows[si].grp += Number(g.points)||0;
        }
      } else {
        rows[si].q += pts;
      }
    });
  });
  sections.forEach(function(sec, si){
    if(!(sec.title||'').trim()) warnings.push('大問'+(si+1)+'番目：タイトルが空です（結果画面では「第'+(si+1)+'問」と表示されます）');
  });
  Object.keys(groupMap).forEach(function(gid){
    if(!counted[gid]) warnings.push('完全解答グループ「'+gid+'」（'+(Number(groupMap[gid].points)||0)+'点）は、どの問題からも使われていないため加算されません');
  });
  var unassigned = 0;
  (exam.conditionalGroups||[]).forEach(function(cg, i){
    var pts = Number(cg.points)||0;
    var sid = condGroupSectionId(sections, cg);
    if(sid && rowById[sid]) rowById[sid].cond += pts;
    else { unassigned += pts; warnings.push('条件付き配点グループ'+(i+1)+'：対象問題が見つからず、大問に計上できません（総合点には加算されます）'); }
  });
  var tq=0, tg=0, tc=unassigned;
  rows.forEach(function(r){ tq+=r.q; tg+=r.grp; tc+=r.cond; });
  return { rows:rows, unassigned:unassigned, totalQ:tq, totalG:tg, totalC:tc, total:tq+tg+tc, warnings:warnings };
}

export function renderPointsSummaryHtml(exam){
  var sm = computePointsSummary(exam);
  var body = sm.rows.map(function(r){
    return '<tr><td>'+esc(r.title)+'</td><td>'+r.n+'</td><td>'+r.q+'</td><td>'+r.grp+'</td><td>'+r.cond+'</td><td><b>'+(r.q+r.grp+r.cond)+'</b></td></tr>';
  }).join('');
  if(sm.unassigned){ body += '<tr><td>（大問未計上）</td><td>―</td><td>0</td><td>0</td><td>'+sm.unassigned+'</td><td><b>'+sm.unassigned+'</b></td></tr>'; }
  var warn = sm.warnings.map(function(w){ return '<div class="pts-warn">'+esc(w)+'</div>'; }).join('');
  // AI取り込み用の「想定満点」と照合する（空欄なら何も表示しない）
  var exp = exam.expectedTotal, expHtml = '';
  if(exp!=='' && exp!=null && !isNaN(Number(exp))){
    expHtml = Number(exp)===sm.total
      ? '<div class="pts-ok">想定満点 '+Number(exp)+'点と一致しています</div>'
      : '<div class="pts-warn">想定満点 '+Number(exp)+'点と合いません（現在 '+sm.total+'点、差 '+(sm.total-Number(exp))+'点）。読み取りミスや配点の入力漏れがないか確認してください</div>';
  }
  return ''
    + '<h3>配点の確認</h3>'
    + (sm.rows.length ? '<div class="table-scroll"><table class="pts-table"><thead><tr><th>大問</th><th>問数</th><th>個別問題</th><th>完全解答G</th><th>条件付き</th><th>計</th></tr></thead><tbody>'
      + body
      + '<tr class="total"><td>総合点（満点）</td><td></td><td>'+sm.totalQ+'</td><td>'+sm.totalG+'</td><td>'+sm.totalC+'</td><td>'+sm.total+'</td></tr>'
      + '</tbody></table></div>' : '<p class="hint">大問を追加すると、ここに配点の内訳が表示されます。</p>')
    + '<p class="hint" style="margin:8px 0 0">結果画面の満点・大問別の点数も、この内訳と同じ数え方で計算されます。「個別問題」は通常・複数回答の配点の合計です。</p>'
    + expHtml + warn;
}

export function renderPointsBarText(exam){
  var sm = computePointsSummary(exam);
  return '満点 '+sm.total+'点（個別 '+sm.totalQ+' ＋ 完全解答G '+sm.totalG+' ＋ 条件付き '+sm.totalC+'）';
}

export function updatePointsSummary(){
  if(!state.editingExam || state.screen!=='examEdit') return;
  var box = document.getElementById('pointsSummary');
  var bar = document.getElementById('ptsBar');
  if(box) box.innerHTML = renderPointsSummaryHtml(state.editingExam);
  if(bar) bar.textContent = renderPointsBarText(state.editingExam);
}

// 大問別集計を「模試に登録された大問の順」の配列にして返す。
// Firestoreはマップのキー順を保持しない（ID順に並べ替えて返す）ため、保存済みの sectionAgg の
// キー順には頼れない。模試が削除済みなどで大問が見つからない分は、末尾にキー順で付ける。
export function orderedSectionAgg(sub, exam){
  var agg = (sub && sub.sectionAgg) || {};
  // 旧形式の提出結果（条件付き配点が大問別に含まれていない）は、表示時に補う
  if(sub && sub.sectionAggVersion!==2 && exam && (sub.conditionalResults||[]).length){
    var patched = {};
    Object.keys(agg).forEach(function(k){ patched[k] = Object.assign({}, agg[k]); });
    sub.conditionalResults.forEach(function(c){
      var cg = (exam.conditionalGroups||[]).filter(function(x){ return x.id===c.id; })[0];
      if(!cg) return;
      var sid = condGroupSectionId(exam.sections, cg);
      if(sid && patched[sid]){ patched[sid].earned += (Number(c.earned)||0); patched[sid].max += (Number(c.points)||0); }
    });
    agg = patched;
  }
  var out = [], seen = {};
  // 提出時に保存した大問の順を最優先（模試を後から作り直して大問IDが変わっても、順序が崩れない）
  var saved = (sub && Array.isArray(sub.sectionOrder)) ? sub.sectionOrder : [];
  saved.forEach(function(id){ if(agg[id] && !seen[id]){ out.push({ id:id, data:agg[id] }); seen[id] = true; } });
  ((exam && exam.sections) || []).forEach(function(sec){
    if(agg[sec.id] && !seen[sec.id]){ out.push({ id:sec.id, data:agg[sec.id] }); seen[sec.id] = true; }
  });
  var known = out.length>0;
  Object.keys(agg).forEach(function(id){ if(!seen[id]) out.push({ id:id, data:agg[id] }); });
  out.orderKnown = known && out.length===Object.keys(agg).length;
  return out;
}
