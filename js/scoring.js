import { allQuestionsOf, condGroupSectionId } from "./points.js";
import { choiceLabel, parseMark } from "./util.js";

// ---- 条件付き配点グループ（exam.conditionalGroups） ----
// 全角数字・全角カンマ等を許容して「番号の配列（文字列）」にする
export function normalizeDigits(t){
  return String(t==null?'':t).replace(/[０-９]/g, function(c){ return String.fromCharCode(c.charCodeAt(0)-0xFEE0); });
}

export function parseNoList(text){
  return normalizeDigits(text).split(/[,、，\s]+/).map(function(x){ return x.trim(); }).filter(function(x){ return x!==''; });
}

export function parseValueList(text){
  return parseNoList(text).map(parseMark).filter(function(v){ return v!=null; });
}

function sameMultiset(a, b){
  if(a.length!==b.length) return false;
  var x = a.slice().sort(function(m,n){ return m-n; });
  var y = b.slice().sort(function(m,n){ return m-n; });
  return x.every(function(v,i){ return v===y[i]; });
}

function hasDuplicate(vals){
  var seen = {};
  for(var i=0;i<vals.length;i++){ if(seen[vals[i]]) return true; seen[vals[i]] = true; }
  return false;
}

function allowedKey(arr){ return (arr||[]).slice().sort(function(a,b){ return a-b; }).join(','); }

// 問題番号(no)の文字列一致で問題を解決する（同じ番号が複数ある場合は先に登録された方）
export function findQuestionByNo(qs, no){
  var key = String(no==null?'':no).trim();
  for(var i=0;i<qs.length;i++){ if(String(qs[i].no).trim()===key) return qs[i]; }
  return null;
}

// 1つの条件付き配点グループを判定する。戻り値: { correct: true|false|null, condText, nos, answerPairs }
//   correct === null は「未回答があり結果未確定」
function gradeConditionalGroup(cg, qs, answers){
  function ansOf(no){ var q = findQuestionByNo(qs, no); return q ? { q:q, v:answers[q.id] } : { q:null, v:null }; }
  function pairs(nos){ return nos.map(function(no){ var a = ansOf(no); return { no:String(no), value:(a.v==null?null:a.v) }; }); }
  function vlist(arr){ return (arr||[]).map(choiceLabel).join('・'); }

  if(cg.mode==='branch'){
    var trig = ansOf(cg.triggerNo);
    var branches = cg.branches||[];
    var modeLabel = cg.matchMode==='complete' ? '過不足なく一致' : 'それぞれ許容値のいずれか（重複不可）';
    function describe(b){
      return '問'+cg.triggerNo+'が'+choiceLabel(b.when)+' → 問'+(b.targets||[]).join('・問')+' が {'+vlist(b.allowed)+'}（'+modeLabel+'）';
    }
    var allText = branches.map(describe).join(' ／ ');
    if(!trig.q) return { correct:false, condText:'トリガー問題（問'+cg.triggerNo+'）が見つかりません', nos:[String(cg.triggerNo)], answerPairs:[] };
    if(trig.v==null) return { correct:null, condText:allText, nos:[String(cg.triggerNo)], answerPairs:pairs([cg.triggerNo]) };
    var branch = branches.filter(function(b){ return b.when===trig.v; })[0];
    if(!branch) return { correct:false, condText:allText, nos:[String(cg.triggerNo)], answerPairs:pairs([cg.triggerNo]) };
    var tNos = branch.targets||[];
    var allNos = [String(cg.triggerNo)].concat(tNos.map(String));
    var resolved = tNos.map(ansOf);
    var condText = describe(branch);
    if(resolved.some(function(r){ return !r.q; })){
      return { correct:false, condText:condText, nos:allNos, answerPairs:pairs(allNos) };
    }
    if(resolved.some(function(r){ return r.v==null; })){
      return { correct:null, condText:condText, nos:allNos, answerPairs:pairs(allNos) };
    }
    var vals = resolved.map(function(r){ return r.v; });
    var ok;
    if(cg.matchMode==='complete'){
      // 順不同の多重集合として、許容値と過不足なく一致
      ok = sameMultiset(vals, branch.allowed||[]);
    } else {
      // 各問が独立に許容値のいずれか。ただし同じ値の使い回しは不可
      ok = vals.every(function(v){ return (branch.allowed||[]).indexOf(v)!==-1; }) && !hasDuplicate(vals);
    }
    return { correct:ok, condText:condText, nos:allNos, answerPairs:pairs(allNos) };
  }

  // and（分岐なしのAND条件）
  var targets = cg.targets||[];
  var nos = targets.map(function(t){ return String(t.no); });
  var condParts = targets.map(function(t){ return '問'+t.no+': '+vlist(t.allowed); });
  var condText2 = condParts.join(' ／ ') + (cg.allowDuplicates ? '' : '（許容値が同じ問題どうしは同じ値の重複不可）');
  var res = targets.map(function(t){ var a = ansOf(t.no); return { q:a.q, v:a.v, allowed:t.allowed||[] }; });
  if(res.length===0 || res.some(function(r){ return !r.q; })){
    return { correct:false, condText:condText2, nos:nos, answerPairs:pairs(nos) };
  }
  if(res.some(function(r){ return r.v==null; })){
    return { correct:null, condText:condText2, nos:nos, answerPairs:pairs(nos) };
  }
  var ok2 = res.every(function(r){ return r.allowed.indexOf(r.v)!==-1; });
  if(ok2 && !cg.allowDuplicates){
    // 許容値の集合が同じ問題どうし（＝入れ替え可能な枠）で同じ値を選んでいたら不可
    var byKey = {};
    res.forEach(function(r){
      var k = allowedKey(r.allowed);
      (byKey[k] = byKey[k] || []).push(r.v);
    });
    Object.keys(byKey).forEach(function(k){ if(hasDuplicate(byKey[k])) ok2 = false; });
  }
  return { correct:ok2, condText:condText2, nos:nos, answerPairs:pairs(nos) };
}

export function gradeExam(exam, answers){
  var qs = allQuestionsOf(exam);
  var groupMap = {};
  (exam.groups||[]).forEach(function(g){ groupMap[g.groupId] = g; });

  var completeGroupQIds = {};
  qs.forEach(function(q){
    if(q.type==='complete' && q.groupId){
      completeGroupQIds[q.groupId] = completeGroupQIds[q.groupId] || [];
      completeGroupQIds[q.groupId].push(q.id);
    }
  });

  // 複数回答は groupId でひも付けたものだけ「グループ内で同じ選択肢の使い回しを禁止」して採点する。
  // groupId が空の問題は、これまでどおり1問ずつ完全に独立して採点する（後方互換）。
  var multiBuckets = {};
  var multiBucketOrder = [];
  qs.forEach(function(q){
    if(q.type==='multi'){
      var key = q.groupId ? ('g:'+q.groupId) : ('solo:'+q.id);
      if(!multiBuckets[key]){ multiBuckets[key]=[]; multiBucketOrder.push(key); }
      multiBuckets[key].push(q.id);
    }
  });

  var total=0, max=0;
  var perQuestion = {};

  // 通常問題
  qs.forEach(function(q){
    if(q.type!=='normal') return;
    var pts = Number(q.points)||0;
    max += pts;
    var ans = answers[q.id];
    var correct = (ans==null) ? null : (ans===q.answer);
    var earned = correct===true ? pts : 0;
    total += earned;
    perQuestion[q.id] = {correct:correct, earned:earned, points:pts, sectionId:q.sectionId};
  });

  // 複数回答（グループ内の重複使用は不正解にする）
  multiBucketOrder.forEach(function(key){
    var qids = multiBuckets[key];
    var used = {};
    qids.forEach(function(qid){
      var q = qs.filter(function(x){ return x.id===qid; })[0];
      var pts = Number(q.points)||0;
      max += pts;
      var ans = answers[qid];
      var correct;
      if(ans==null){ correct=null; }
      else if((q.candidates||[]).indexOf(ans)===-1){ correct=false; }
      else if(used[ans]){ correct=false; }
      else { correct=true; used[ans]=true; }
      var earned = correct===true ? pts : 0;
      total += earned;
      perQuestion[qid] = {correct:correct, earned:earned, points:pts, sectionId:q.sectionId};
    });
  });

  // 完全解答
  // mode:'combo'（既定・後方互換）＝ 並び順は問わず、登録した組み合わせのどれかと一致すれば正解
  // mode:'individual' ＝ 各問が自分自身の正解を持ち、グループ内の全問に正解した場合だけ配点を加算（部分点なし）
  Object.keys(completeGroupQIds).forEach(function(gid){
    var group = groupMap[gid];
    var qids = completeGroupQIds[gid];
    var pts = group ? (Number(group.points)||0) : 0;
    max += pts;
    var mode = (group && group.mode==='individual') ? 'individual' : 'combo';
    var matched, anyNull;
    if(mode==='individual'){
      anyNull = qids.some(function(qid){ return answers[qid]==null; });
      matched = !anyNull && qids.every(function(qid){
        var q = qs.filter(function(x){ return x.id===qid; })[0];
        return answers[qid]===q.answer;
      });
    } else {
      var combo = qids.map(function(qid){ return answers[qid]; });
      anyNull = combo.some(function(v){ return v==null; });
      var sortedCombo = anyNull ? null : combo.slice().sort(function(a,b){ return a-b; });
      matched = !!group && !anyNull && (group.combos||[]).some(function(c){
        if(c.length!==combo.length) return false;
        var sortedC = c.slice().sort(function(a,b){ return a-b; });
        return sortedC.every(function(v,i){ return v===sortedCombo[i]; });
      });
    }
    var earned = matched ? pts : 0;
    total += earned;
    qids.forEach(function(qid){
      var q = qs.filter(function(x){ return x.id===qid; })[0];
      perQuestion[qid] = { correct: anyNull? null : matched, earned:0, points:0, groupId:gid, groupPoints:pts, groupEarned:earned, sectionId:q.sectionId };
    });
  });

  // 条件付き配点グループ（各問の個別採点とは独立に、合計点・満点へ別加算する）
  var conditionalResults = [];
  (exam.conditionalGroups||[]).forEach(function(cg, idx){
    var pts = Number(cg.points)||0;
    max += pts;
    var r = gradeConditionalGroup(cg, qs, answers);
    var earned = r.correct===true ? pts : 0;
    total += earned;
    conditionalResults.push({
      id: cg.id, label: (cg.label && cg.label.trim()) ? cg.label.trim() : ('条件付き配点 '+(idx+1)),
      mode: cg.mode==='branch' ? 'branch' : 'and',
      correct: r.correct, earned: earned, points: pts,
      sectionId: condGroupSectionId(exam.sections, cg),
      condText: r.condText, answerPairs: r.answerPairs
    });
  });

  var sectionAgg = {};
  (exam.sections||[]).forEach(function(sec, si){ sectionAgg[sec.id] = {title:((sec.title||'').trim() || ('第'+(si+1)+'問')), earned:0, max:0}; });
  var countedGroups = {};
  qs.forEach(function(q){
    var r = perQuestion[q.id];
    if(!r || !sectionAgg[q.sectionId]) return;
    if(r.groupId){
      if(countedGroups[r.groupId]) return;
      countedGroups[r.groupId] = true;
      sectionAgg[q.sectionId].earned += r.groupEarned;
      sectionAgg[q.sectionId].max += r.groupPoints;
    } else {
      sectionAgg[q.sectionId].earned += r.earned;
      sectionAgg[q.sectionId].max += r.points;
    }
  });

  // 条件付き配点グループの加点・配点も、計上先の大問の集計に含める（大問別の合計＝総合点になる）
  conditionalResults.forEach(function(c){
    if(c.sectionId && sectionAgg[c.sectionId]){
      sectionAgg[c.sectionId].earned += c.earned;
      sectionAgg[c.sectionId].max += c.points;
    }
  });

  return { total:total, max:max, perQuestion:perQuestion, sectionAgg:sectionAgg, sectionAggVersion:2, sectionOrder:(exam.sections||[]).map(function(sec){ return sec.id; }), conditionalResults:conditionalResults };
}
