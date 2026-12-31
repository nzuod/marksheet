import { orderedSectionAgg } from "./points.js";
import { correctAnswerLabel } from "./render-student.js";
import { showToast, state } from "./state.js";
import { getExams } from "./store.js";
import { examTimeLimitMsOf } from "./timer.js";
import { choiceLabel, formatDate, formatDuration } from "./util.js";

// ---- 結果の書き出し（チャットAIに貼り付けて分析してもらう用のテキスト） ----
function buildResultText(sub, exam, withPrompt){
  var L = [];
  var rate = sub.max>0 ? Math.round(sub.total/sub.max*1000)/10 : 0;
  var subj = (exam && exam.subject) || sub.subject || '';
  var tags = (exam && exam.tags) || sub.examTags || [];
  var lim = examTimeLimitMsOf(exam);
  var lapsById = {};
  (sub.laps||[]).forEach(function(l){ lapsById[l.sectionId] = l; });
  var secList = orderedSectionAgg(sub, exam);
  var aggById = {};
  secList.forEach(function(ent){ aggById[ent.id] = ent.data; });

  L.push('# 模試の採点結果');
  L.push('模試名: '+((exam && exam.name) || sub.examName || ''));
  if(subj) L.push('教科: '+subj);
  if(tags.length) L.push('タグ: '+tags.join('、'));
  L.push('受験日時: '+formatDate(sub.submittedAt));
  L.push('得点: '+sub.total+' / '+sub.max+'点（'+rate+'%）');
  if(sub.elapsedMs!=null) L.push('所要時間: '+formatDuration(sub.elapsedMs)+(lim ? '（試験時間 '+Math.round(lim/60000)+'分）' : ''));
  if(sub.autoSubmitted) L.push('※試験時間が終了したため自動で採点されました');
  var unsure = sub.unsure||[];
  var unsureIds = {};
  unsure.forEach(function(u){ unsureIds[u.id] = true; });
  if(unsure.length) L.push('自信がなかった問題: '+unsureLabels(unsure, exam).join('、'));
  L.push('');

  L.push('## 大問別');
  secList.forEach(function(ent, idx){
    var s = ent.data;
    var pct = s.max>0 ? Math.round(s.earned/s.max*1000)/10 : 0;
    var lap = lapsById[ent.id];
    var title = (s.title||'').trim() || (secList.orderKnown ? '第'+(idx+1)+'問' : '（名称未設定）');
    L.push('- '+title+': '+s.earned+' / '+s.max+'点（'+pct+'%）'+(lap ? ' ・ かかった時間 '+formatDuration(lap.lapMs) : ''));
  });
  L.push('');

  function cgLine(c){
    var mark = c.correct===true ? '○' : c.correct===false ? '×' : '―';
    var ansText = (c.answerPairs||[]).map(function(a){ return '問'+a.no+'='+(a.value==null?'未回答':choiceLabel(a.value)); }).join('、');
    var line = '- 条件付き配点「'+c.label+'」'+mark+' +'+c.earned+'/'+c.points+'点 ／ 解答: '+ansText;
    if(c.correct!==true && c.condText) line += ' ／ 条件: '+c.condText;
    return line;
  }
  if(!exam){
    L.push('※ 模試のデータを取得できないため、問題ごとの詳細は含まれていません。');
    var looseAll = (sub.conditionalResults||[]).map(cgLine);
    if(looseAll.length){ L.push(''); L.push('## 条件付き配点'); looseAll.forEach(function(x){ L.push(x); }); }
  } else {
    var secIdSet = {};
    (exam.sections||[]).forEach(function(sec){ secIdSet[sec.id] = true; });
    var cgBySec = {}, cgLoose = [];
    (sub.conditionalResults||[]).forEach(function(c){
      if(c.sectionId && secIdSet[c.sectionId]){ (cgBySec[c.sectionId] = cgBySec[c.sectionId] || []).push(cgLine(c)); }
      else cgLoose.push(cgLine(c));
    });
    L.push('## 問題ごとの結果');
    L.push('（○=正解 ×=不正解 ―=未回答。正解は、不正解・未回答の問題だけ載せています）');
    if(unsure.length) L.push('（［自信なし］は、解答中に「？」を付けた問題です）');
    (exam.sections||[]).forEach(function(sec, si){
      var lines = [];
      (sec.questions||[]).forEach(function(q){
        var r = sub.perQuestion[q.id];
        if(!r) return;
        var mark = r.correct===true ? '○' : r.correct===false ? '×' : '―';
        var raw = sub.answers[q.id];
        var line = '問'+q.no+' '+mark+' 解答:'+(raw!=null ? choiceLabel(raw) : '未回答');
        if(r.correct!==true){
          var cl = correctAnswerLabel(exam, q);
          if(cl!=null) line += ' 正解:'+cl;
        }
        if(r.groupId) line += ' ［完全解答 '+r.groupId+': '+r.groupEarned+'/'+r.groupPoints+'点］';
        else line += ' ('+r.earned+'/'+r.points+'点)'+(q.type==='multi' ? ' ［複数回答・順不同］' : '');
        if(unsureIds[q.id]) line += ' ［自信なし］';
        lines.push(line);
      });
      (cgBySec[sec.id]||[]).forEach(function(x){ lines.push(x); });
      if(!lines.length) return;
      var agg = aggById[sec.id];
      var title = (sec.title||'').trim() || ('第'+(si+1)+'問');
      L.push('');
      L.push('### '+title+(agg ? '（'+(Number(agg.earned)||0)+' / '+(Number(agg.max)||0)+'点）' : ''));
      lines.forEach(function(x){ L.push(x); });
    });
    if(cgLoose.length){
      L.push('');
      L.push('### 条件付き配点（大問に含まれないもの）');
      cgLoose.forEach(function(x){ L.push(x); });
    }
  }

  if(withPrompt){
    L.push('');
    L.push('---');
    L.push('## 分析のお願い');
    L.push('上の採点結果と、添付した問題PDFを照らし合わせて、次の点を分析してください。');
    if(unsure.length) L.push('※「自信がなかった問題」は、正解していても復習の対象に含めてください。');
    L.push('1. 間違えた問題・未回答の問題ごとに、つまずいた原因として考えられるもの（知識不足・読み違い・計算ミス・時間不足など）');
    L.push('2. 大問ごとの得意・不得意の傾向と、時間配分に問題がなかったか');
    L.push('3. 優先して復習すべき分野と、次回までの具体的な勉強方法');
    L.push('※ 問題番号（問n）は模試に登録された番号です。PDFの番号と合わないところがあれば教えてください。');
  }
  return L.join('\n');
}

// 「問3」の形にする。大問ごとに番号が振り直される模試では、区別できるように大問名も付ける
function unsureLabels(unsure, exam){
  var seen = {}, repeated = false, titleById = {};
  ((exam && exam.sections)||[]).forEach(function(sec, si){
    (sec.questions||[]).forEach(function(q){
      titleById[q.id] = (sec.title||'').trim() || ('第'+(si+1)+'問');
      var no = String(q.no==null ? '' : q.no).trim();
      if(no){ if(seen[no]) repeated = true; seen[no] = true; }
    });
  });
  return unsure.map(function(u){
    return (repeated && titleById[u.id] ? titleById[u.id]+' ' : '')+'問'+u.no;
  });
}

function copyTextToClipboard(text, okMsg, action){
  function done(){ state.exportShown = null; state.copiedAction = action; state.copiedAt = Date.now(); showToast(okMsg, 3500); }
  function fallback(){
    var ok = false;
    try{
      var ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.focus(); ta.select();
      try{ ta.setSelectionRange(0, text.length); }catch(e2){}
      ok = document.execCommand('copy');
      document.body.removeChild(ta);
    }catch(e){ ok = false; }
    if(ok) done();
    else {
      state.exportShown = { sid: state.currentSubmission && state.currentSubmission.id, text: text };
      showToast('自動でコピーできませんでした。下の欄を長押しして手動でコピーしてください', 4000);
    }
  }
  if(navigator.clipboard && navigator.clipboard.writeText){ navigator.clipboard.writeText(text).then(done, fallback); }
  else fallback();
}

export function exportResult(withPrompt){
  var sub = state.currentSubmission;
  if(!sub) return;
  var exam = getExams().filter(function(e){ return e.id===sub.examId; })[0];
  copyTextToClipboard(buildResultText(sub, exam, withPrompt),
    withPrompt ? '分析依頼文つきでコピーしました。問題のPDFと一緒にAIのチャットへ貼り付けてください' : '結果をコピーしました',
    withPrompt ? 'ai' : 'text');
}
