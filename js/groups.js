// ---- グループの回セット集計（画面やFirebaseに依存しない計算だけを置く） ----
// 回セット方式：グループ内の各模試の n 回目の提出どうしを1セット（n回目セット）として合計する。
// 手動の付け替え overrides = { 提出ID: セット番号 } は提出データを変えず、集計のときだけ使う。
import { SUBJECTS } from "./util.js";

// 模試1つ分の提出を、セット番号に割り当てる。戻り値: { セット番号: 提出 }
// 1) 手動指定した提出を先に置く  2) 残りは提出順に、「n回目」以降で最初に空いているセットへ置く
export function assignExamSets(examSubs, overrides){
  var ordered = examSubs.slice().sort(function(a,b){ return (a.submittedAt||0)-(b.submittedAt||0) || String(a.id).localeCompare(String(b.id)); });
  var cells = {}, placed = {};
  ordered.forEach(function(s){
    var no = Number((overrides||{})[s.id]);
    if(no>=1 && Math.floor(no)===no && !cells[no]){ cells[no] = s; placed[s.id] = true; }
  });
  ordered.forEach(function(s, i){
    if(placed[s.id]) return;
    var no = i+1;
    while(cells[no]) no++;
    cells[no] = s;
  });
  return cells;
}

// examIds の模試を1回目セットから順に集計する。提出が1件もない番号も行として残す（番号がずれないように）。
// 合計の分母は、そのセットに提出がある模試の満点だけ。date はセット内で最後の提出日時
export function buildSets(examIds, subs, overrides){
  var sets = [];
  examIds.forEach(function(eid){
    var cells = assignExamSets(subs.filter(function(s){ return s.examId===eid; }), overrides);
    Object.keys(cells).forEach(function(k){
      var no = Number(k);
      while(sets.length<no) sets.push({ no:sets.length+1, cells:{}, total:0, max:0, count:0, date:0, rate:null });
      var set = sets[no-1], s = cells[k];
      set.cells[eid] = s;
      set.total += Number(s.total)||0;
      set.max += Number(s.max)||0;
      set.count++;
      set.date = Math.max(set.date, s.submittedAt||0);
    });
  });
  sets.forEach(function(set){ set.rate = set.max>0 ? set.total/set.max*100 : null; });
  return sets;
}

// 最後に提出があったセット（一覧カードの「直近セット」）。提出がなければ null
export function latestSet(sets){
  return sets.reduce(function(best, set){ return set.count && (!best || set.date>best.date) ? set : best; }, null);
}

// 付け替えを1件反映した overrides を返す。no が null なら自動に戻す。
// 同じ模試の別の提出が同じセットに指定されていたら、後から指定した方を優先して取り消す
export function withOverride(overrides, examSubs, subId, no){
  var next = Object.assign({}, overrides);
  delete next[subId];
  if(no!=null){
    examSubs.forEach(function(s){ if(next[s.id]===no) delete next[s.id]; });
    next[subId] = no;
  }
  return next;
}

// グループ内の模試の情報。公開中でなくても結果があれば残す（published:false）。
// 公開中でも結果もない模試は、生徒側では名前が分からないので含めない（グループの定義には残る）
export function groupExams(examIds, exams, subs){
  var byId = {};
  exams.forEach(function(e){ byId[e.id] = e; });
  var out = [];
  examIds.forEach(function(id){
    var e = byId[id];
    if(e && e.status==='published'){ out.push({ id:id, name:e.name, subject:(e.subject||'').trim(), year:e.year, tags:e.tags||[], published:true }); return; }
    var mine = subs.filter(function(s){ return s.examId===id; });
    if(!mine.length) return;
    var last = mine.reduce(function(a,b){ return (b.submittedAt||0)>(a.submittedAt||0) ? b : a; });
    out.push({ id:id, name:last.examName||'', subject:(last.subject||'').trim(), year:'', tags:last.examTags||[], published:false });
  });
  // 表示順：教科順 → 名前順
  function rank(x){ var i = SUBJECTS.indexOf(x.subject); return i===-1 ? SUBJECTS.length : i; }
  return out.sort(function(a,b){ return rank(a)-rank(b) || String(a.name).localeCompare(String(b.name), 'ja'); });
}
