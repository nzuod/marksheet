import { helpTopic, renderHelpModal } from "./help.js";
import { onAuthStateChanged, signInAnonymously, signInWithEmailAndPassword, signOut } from "https://www.gstatic.com/firebasejs/10.13.1/firebase-auth.js";
import { auth } from "./firebase.js";
import { buildAiPrompt, buildImportCandidate, extractJsonText, jsonToExam } from "./ai-import.js";
import { exportResult } from "./export.js";
import { clearMarks, dropStaleMarks, getMarks, initLongPress, setHintSeen, toggleFlag, toggleStrike, unsureList } from "./marks.js";
import { allQuestionsOf, computePointsSummary, updatePointsSummary } from "./points.js";
import { buildFinalExam, hasUnsavedEdits, makeBlankExam, openFold, parseBulkRows, parseWholeBulkRows, renderAdminHome, renderAdminListBody, renderExamEdit, startEditing, toggleFold, updateFoldLabels } from "./render-admin.js";
import { dashFilterIsEmpty, drawTrendChart, heatFilterIsEmpty, refreshDashControls, refreshHeatControls, renderAnswerScreen, renderExamListBody, renderExamResult, renderKeyRecover, renderLogin, renderPastListBody, renderStudentHome } from "./render-student.js";
import { drawGroupChart, renderGroupPickBody, selectedCountText, setNoAt } from "./render-group.js";
import { withOverride } from "./groups.js";
import { gradeExam } from "./scoring.js";
import { makeGroupView, myAllSubs, openConfirm, renderModal, setDeep, setState, showToast, state } from "./state.js";
import { deleteDraftsForExam, getDrafts, getExams, getGoalLines, getGroups, getSettingsStatus, getSubs, resetCaches, saveGoalLines, saveGroups, saveDrafts, saveExams, saveSubs, stopAllSubscriptions, subscribeAdminData, subscribeStudentData } from "./store.js";
import { ensureExamTimerTick, examTimeLimitMsOf, examTimerElapsedMs, makeBlankExamTimer, stopExamTimerTick } from "./timer.js";
import { ADMIN_EMAIL, LS, SUBJECTS, VALID_STUDENT_KEYS, choiceLabel, esc, gakunendoLabel, generateKeyFromNumber, loadJSON, saveJSON, uid } from "./util.js";

// ---- main render ----
// 画面（解答／結果／編集など）が切り替わったときだけ、先頭までスクロールを戻す。
// 解答の選択など同じ画面内の再描画では動かさない。
var lastNavKey = null;

function currentNavKey(){
  var sc = state.screen, id = '';
  if(sc==='examAnswer') id = state.currentExamId;
  else if(sc==='examResult') id = state.currentSubmission && state.currentSubmission.id;
  else if(sc==='examEdit') id = state.editingExam && state.editingExam.id;
  else if(sc==='studentHome' && state.studentTab==='group' && state.group.view!=='list') id = state.group.view+(state.group.id||'');
  return sc+'|'+(id||'');
}

export function render(){
  var app = document.getElementById('app');
  var html;
  if(state.screen==='loading'){
    html = '<div class="login-hero"><h1>マークシート自動採点</h1><p class="sub">読み込み中…</p></div>';
  } else if(!state.user){
    html = state.screen==='keyRecover' ? renderKeyRecover() : renderLogin();
  } else if(state.user.type==='student'){
    if(state.screen==='examAnswer') html = renderAnswerScreen();
    else if(state.screen==='examResult') html = renderExamResult();
    else html = renderStudentHome();
  } else {
    if(state.screen==='examEdit') html = renderExamEdit();
    else html = renderAdminHome();
  }
  html += renderModal();
  html += renderHelpModal();
  if(state.toast) html += '<div class="toast">'+esc(state.toast)+'</div>';
  app.innerHTML = html;

  var navKey = currentNavKey();
  if(navKey!==lastNavKey){
    lastNavKey = navKey;
    window.scrollTo(0,0);
    document.documentElement.scrollTop = 0; document.body.scrollTop = 0;
  }

  var onAnswerScreen = !!(state.user && state.user.type==='student' && state.screen==='examAnswer');
  if(onAnswerScreen && state.examTimer && state.examTimer.running) ensureExamTimerTick(); else stopExamTimerTick();

  animateScoreCount(navKey);
  animateCountUps();
  var onTrendTab = !!(state.user && state.user.type==='student' && state.screen!=='examAnswer' && state.screen!=='examResult' && state.studentTab==='trend');
  if(onTrendTab) drawTrendChart();
  drawGroupChart(); // グループ詳細が表示されていないときは何もしない
}

// 結果画面のスコアを短くカウントアップする（新しい結果を開いたときだけ。トースト等の再描画では繰り返さない）
var lastCountedNavKey = null;
function animateScoreCount(navKey){
  if(state.screen!=='examResult'){ lastCountedNavKey = null; return; }
  if(navKey===lastCountedNavKey) return;
  lastCountedNavKey = navKey;
  var el = document.querySelector('.score-count');
  if(!el) return;
  var total = Number(el.dataset.total);
  if(!isFinite(total) || total<=0) return;
  if(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  var rateEl = document.querySelector('.score-rate-count');
  var rateTotal = rateEl ? Number(rateEl.dataset.total) : null;
  var decimals = (String(el.dataset.total).split('.')[1]||'').length;
  var start = null, dur = 900;
  function frame(ts){
    if(!start) start = ts;
    var t = Math.min(1, (ts-start)/dur);
    var eased = 1-Math.pow(1-t, 2);
    el.textContent = (total*eased).toFixed(decimals);
    if(rateEl && isFinite(rateTotal)) rateEl.textContent = (Math.round(rateTotal*eased*10)/10)+'%';
    if(t<1) requestAnimationFrame(frame); else { el.textContent = el.dataset.total; if(rateEl) rateEl.textContent = rateEl.dataset.total+'%'; }
  }
  el.textContent = (0).toFixed(decimals);
  requestAnimationFrame(frame);
}

// ダッシュボードの数字（最高記録など）のカウントアップ。同じ値の再描画では繰り返さない
var lastCountUpKey = null;
function animateCountUps(){
  var els = document.querySelectorAll('.count-up');
  if(!els.length) return;
  var key = Array.prototype.map.call(els, function(el){ return el.dataset.value; }).join(',');
  if(key===lastCountUpKey) return;
  lastCountUpKey = key;
  if(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  els.forEach(function(el){
    var total = Number(el.dataset.value), suffix = el.dataset.suffix||'';
    if(!isFinite(total) || total<=0) return;
    var start = null;
    function frame(ts){
      if(!start) start = ts;
      var t = Math.min(1, (ts-start)/600);
      el.textContent = (Math.round(total*(1-Math.pow(1-t,3))*10)/10)+suffix;
      if(t<1) requestAnimationFrame(frame); else el.textContent = total+suffix;
    }
    requestAnimationFrame(frame);
  });
}

function shakeLoginInput(){
  if(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  var input = document.querySelector('input[data-field="keyInput"]');
  if(!input) return;
  input.classList.remove('shake');
  void input.offsetWidth;
  input.classList.add('shake');
}

// ---- actions ----
export function doSubmitAnswer(auto){
  var exam = getExams().filter(function(e){ return e.id===state.currentExamId; })[0];
  var result = gradeExam(exam, state.currentAnswers);
  var elapsedMs = examTimerElapsedMs();
  var limMs = examTimeLimitMsOf(exam);
  if(limMs && elapsedMs>limMs) elapsedMs = limMs; // 画面が止まっていた分は試験時間を超えて記録しない
  var laps = (state.examTimer && state.examTimer.laps) ? state.examTimer.laps.slice() : [];
  var sub = {
    id: uid('sub'), examId: exam.id, examName: exam.name, subject: (exam.subject||'').trim(), examTags: (exam.tags||[]).slice(), studentKey: state.user.key,
    submittedAt: Date.now(), total: result.total, max: result.max,
    perQuestion: result.perQuestion, sectionAgg: result.sectionAgg, sectionAggVersion: result.sectionAggVersion, sectionOrder: result.sectionOrder, conditionalResults: result.conditionalResults,
    answers: Object.assign({}, state.currentAnswers),
    elapsedMs: elapsedMs, laps: laps
  };
  if(auto===true) sub.autoSubmitted = true;
  // ？は提出データに残す。斜線と☆は残さず、端末の印は提出で消す
  var unsure = unsureList(exam, getMarks(state.user.key, exam.id));
  if(unsure.length) sub.unsure = unsure;
  var subs = getSubs(); subs.push(sub); saveSubs(subs);
  clearMarks(state.user.key, exam.id);
  var drafts = getDrafts(); delete drafts[state.user.key+'__'+exam.id]; saveDrafts(drafts);
  stopExamTimerTick();
  state.examTimer = null; state.examTimerExamId = null;
  setState({screen:'examResult', currentSubmission: sub, currentAnswers:null, resultOrigin:state.examOrigin});
}

function saveExamAction(){
  var built = buildFinalExam(state.editingExam);
  if(built.error){ showToast(built.error); return; }
  var finalized = built.exam;
  var exams = getExams();
  var idx = -1;
  for(var i=0;i<exams.length;i++){ if(exams[i].id===finalized.id){ idx=i; break; } }
  if(idx>=0) exams[idx]=finalized; else exams.push(finalized);
  saveExams(exams);
  setState({screen:'adminHome', adminTab:'exams', editingExam:null});
}

// 目標ラインの名前の初期値：タグ名（複数は「・」でつなぐ）。タグがなければ教科名
function goalAutoName(d){
  if(d.groupId) return '';
  return d.tags.length ? d.tags.join('・') : d.subject;
}

// 名前が未入力か、自動で入れたままなら、選び直した内容に合わせて入れ替える
function applyGoalAutoName(d){
  var auto = goalAutoName(d);
  if(!d.name || d.name===d.autoName) d.name = auto;
  d.autoName = auto;
}

function findGroup(id){ return getGroups().filter(function(g){ return g.id===id; })[0]; }

function resetGroupFilter(){ state.filters.group = { text:'', tags:[], open:false }; }

var handlers = {
  doLogin: function(){
    var key = (state.keyInput||'').trim();
    if(!key){ setState({error:'ログインキーを入力してください'}); shakeLoginInput(); return; }
    setState({error:null});
    // まず「共有の管理者キー」として試す（Firebase側で検証。合っていれば管理者としてサインインする）。
    // 一致しなければ、生徒キーの一覧と照合する。
    signInWithEmailAndPassword(auth, ADMIN_EMAIL, key).catch(function(){
      if(!VALID_STUDENT_KEYS.has(key)){
        setState({error:'ログインキーが正しくありません。伝えられたキーをそのまま、正確に入力してください。'});
        shakeLoginInput();
        return;
      }
      var student = {type:'student', key:key};
      saveJSON(LS.USER, student);
      subscribeStudentData(key);
      state.examTimer = null; state.examTimerExamId = null;
      setState({user:student, screen:'studentHome', studentTab:'list', error:null, keyInput:''});
    });
    // 管理者キーとして成功した場合はonAuthStateChangedが検知してadminHomeへ遷移する
  },
  showRecover: function(){ setState({screen:'keyRecover', error:null, recoverResult:null}); },
  backToLogin: function(){ setState({screen:'login', recoverResult:null, error:null}); },
  doRecover: function(){
    var email = (state.recoverEmail||'').trim();
    if(!/^[^\s@]+@[^\s@]+\.ed\.jp$/i.test(email)){
      setState({error:'メールアドレスが正しくありません'});
      return;
    }
    var local = email.slice(0, email.indexOf('@'));
    var res = generateKeyFromNumber(local);
    if(!res){ setState({error:'メールアドレスの数字部分を3桁以上、正しく入力してください'}); return; }
    setState({recoverResult:res, error:null});
  },
  useRecoveredKey: function(){
    var student = {type:'student', key: state.recoverResult.text};
    saveJSON(LS.USER, student);
    subscribeStudentData(student.key);
    state.examTimer = null; state.examTimerExamId = null;
    setState({user:student, screen:'studentHome', studentTab:'list', recoverResult:null, recoverEmail:''});
  },
  logout: function(){
    localStorage.removeItem(LS.USER);
    stopAllSubscriptions();
    stopExamTimerTick();
    resetCaches();
    state.examTimer = null; state.examTimerExamId = null;
    state.goal = { show:true, open:false, draft:null, error:null };
    state.group = makeGroupView();
    state.trendSubject = ''; state.examOrigin = 'list';
    if(state.user && state.user.type==='admin'){
      signOut(auth).catch(function(){});
      // signOut後はonAuthStateChangedが検知し、匿名サインインしてログイン画面に戻す
    } else {
      setState({user:null, screen:'login', keyInput:''});
    }
  },
  setStudentTab: function(el){
    // グループタブを開いたままもう一度押すと一覧に戻る。他のタブから戻るときは、開いていた詳細のまま
    if(el.dataset.tab==='group' && state.studentTab==='group') state.group = makeGroupView();
    state.group.cell = null;
    setState({studentTab: el.dataset.tab});
  },
  setAdminTab: function(el){ setState({adminTab: el.dataset.tab}); },
  openExam: function(el){
    var eid = el.dataset.eid;
    var exam = getExams().filter(function(e){ return e.id===eid; })[0];
    if(!exam) return;
    var saved = getDrafts()[state.user.key+'__'+eid];
    dropStaleMarks(state.user.key, eid, getSubs());
    var answers = {};
    allQuestionsOf(exam).forEach(function(q){ answers[q.id] = (saved && saved[q.id]!=null) ? saved[q.id] : null; });
    // 同じ模試に戻ってきた場合はこれまでの経過時間・ラップを引き継いで再開し、
    // 別の模試を開いた場合はタイマーを新しく作り直す。いずれも自動的にスタートする。
    if(!state.examTimer || state.examTimerExamId!==eid){
      state.examTimer = makeBlankExamTimer();
      state.examTimerExamId = eid;
    }
    state.examTimer.running = true;
    state.examTimer.startedAt = Date.now();
    state.examOrigin = state.studentTab==='group' ? 'group' : 'list';
    setState({screen:'examAnswer', currentExamId:eid, currentAnswers:answers});
  },
  leaveAnswerScreen: function(){
    if(state.examTimer && state.examTimer.running){
      state.examTimer.accumulatedMs = examTimerElapsedMs();
      state.examTimer.running = false; state.examTimer.startedAt = null;
    }
    stopExamTimerTick();
    setState({screen:'studentHome', studentTab:state.examOrigin, currentExamId:null, currentAnswers:null});
  },
  toggleExamTimer: function(){
    var t = state.examTimer;
    if(!t) return;
    if(t.running){
      t.accumulatedMs = examTimerElapsedMs();
      t.running = false; t.startedAt = null;
      stopExamTimerTick();
    } else {
      t.running = true; t.startedAt = Date.now();
    }
    render();
  },
  recordExamLap: function(el){
    var t = state.examTimer;
    if(!t) return;
    var secId = el.dataset.secid;
    t.laps = t.laps.filter(function(l){ return l.sectionId!==secId; });
    var totalNow = examTimerElapsedMs();
    var prevTotal = t.laps.reduce(function(sum,l){ return sum+l.lapMs; }, 0);
    var exam = getExams().filter(function(e){ return e.id===state.currentExamId; })[0];
    var sec = exam ? (exam.sections||[]).filter(function(s){ return s.id===secId; })[0] : null;
    t.laps.push({ sectionId:secId, sectionTitle: sec ? sec.title : '', lapMs: Math.max(0,totalNow-prevTotal), totalMs: totalNow });
    render();
  },
  pickAnswer: function(el){
    var qid = el.dataset.qid, num = Number(el.dataset.num);
    if(state.currentAnswers[qid]===num){ state.currentAnswers[qid]=null; } else { state.currentAnswers[qid]=num; }
    render();
  },
  toggleStar: function(el){ toggleFlag(state.user.key, state.currentExamId, 'star', el.dataset.qid); render(); },
  toggleAsk: function(el){ toggleFlag(state.user.key, state.currentExamId, 'ask', el.dataset.qid); render(); },
  closeMarkHint: function(){ setHintSeen(); render(); },
  saveDraft: function(){
    var drafts = getDrafts();
    drafts[state.user.key+'__'+state.currentExamId] = state.currentAnswers;
    saveDrafts(drafts);
    showToast('保存しました');
  },
  confirmSubmit: function(){
    var exam = getExams().filter(function(e){ return e.id===state.currentExamId; })[0];
    var qs = allQuestionsOf(exam);
    var unanswered = qs.filter(function(q){ return state.currentAnswers[q.id]==null; }).length;
    openConfirm({
      message:'回答を採点しますか？採点後は回答を変更できません。',
      warn: unanswered>0 ? ('未回答の問題が'+unanswered+'問あります。') : null,
      confirmLabel:'採点する',
      onConfirm: doSubmitAnswer
    });
  },
  copyResultText: function(){ exportResult(false); },
  copyResultForAi: function(){ exportResult(true); },
  backFromResult: function(){ setState({screen:'studentHome', studentTab: state.resultOrigin, currentSubmission:null}); },
  viewPastResult: function(el){
    var sub = getSubs().filter(function(s){ return s.id===el.dataset.sid; })[0];
    if(!sub || !state.user || sub.studentKey!==state.user.key){ showToast('この結果を開けませんでした'); return; }
    setState({screen:'examResult', currentSubmission:sub, resultOrigin:'past'});
  },
  deletePastResult: function(el){
    var sid = el.dataset.sid;
    openConfirm({ message:'この結果を削除しますか？', danger:true, confirmLabel:'削除する', onConfirm:function(){
      saveSubs(getSubs().filter(function(s){ return s.id!==sid; }));
      render();
    }});
  },
  newExam: function(){ setState({screen:'examEdit', editingExam: startEditing(makeBlankExam())}); },
  editExam: function(el){
    var exam = getExams().filter(function(e){ return e.id===el.dataset.eid; })[0];
    if(!exam) return;
    setState({screen:'examEdit', editingExam: startEditing(exam)});
  },
  cancelEdit: function(){
    function leave(){ setState({screen:'adminHome', adminTab:'exams', editingExam:null}); }
    if(!hasUnsavedEdits()){ leave(); return; }
    openConfirm({ message:'保存していない変更があります。破棄して戻りますか？', danger:true, confirmLabel:'破棄して戻る', onConfirm:leave });
  },
  toggleFold: function(el){ toggleFold(el.dataset.kind, Number(el.dataset.i)); render(); },
  cycleStatus: function(el){
    var exams = getExams();
    var ex = exams.filter(function(e){ return e.id===el.dataset.eid; })[0];
    if(!ex) return;
    var order=['draft','published','hidden'];
    ex.status = order[(order.indexOf(ex.status)+1)%order.length];
    saveExams(exams);
    render();
  },
  deleteExam: function(el){
    var eid = el.dataset.eid;
    openConfirm({ message:'この模試を削除しますか？関連する提出結果・途中保存もすべて削除されます。', danger:true, confirmLabel:'削除する', onConfirm:function(){
      saveExams(getExams().filter(function(e){ return e.id!==eid; }));
      saveSubs(getSubs().filter(function(s){ return s.examId!==eid; }));
      deleteDraftsForExam(eid);
      render();
    }});
  },
  addSection: function(){
    var sec = {id:uid('sec'), title:'', questions:[], bulkText:''};
    state.editingExam.sections.push(sec);
    openFold(sec);
    render();
  },
  removeSection: function(el){ state.editingExam.sections.splice(Number(el.dataset.si),1); render(); },
  addQuestion: function(el){
    var si = Number(el.dataset.si);
    var sec = state.editingExam.sections[si];
    sec.questions.push({ id:uid('q'), no:String(sec.questions.length+1), choices:null, type:'normal', points:1, answer:null, candidatesText:'', groupId:'' });
    render();
  },
  removeQuestion: function(el){
    var si = Number(el.dataset.si), qi = Number(el.dataset.qi);
    state.editingExam.sections[si].questions.splice(qi,1);
    render();
  },
  addGroup: function(){
    state.editingExam.groups = state.editingExam.groups || [];
    var g = {groupId:'', points:0, mode:'combo', combosText:['']};
    state.editingExam.groups.push(g);
    openFold(g);
    render();
  },
  removeGroup: function(el){ state.editingExam.groups.splice(Number(el.dataset.gi),1); render(); },
  addCombo: function(el){ state.editingExam.groups[Number(el.dataset.gi)].combosText.push(''); render(); },
  removeCombo: function(el){
    var gi = Number(el.dataset.gi), ci = Number(el.dataset.ci);
    state.editingExam.groups[gi].combosText.splice(ci,1);
    render();
  },
  addCondGroup: function(){
    state.editingExam.conditionalGroups = state.editingExam.conditionalGroups || [];
    var cg = {
      id:uid('cg'), label:'', sectionId:'', mode:'and', points:0, allowDuplicates:false,
      andTargets:[{no:'', allowedText:''}],
      triggerNo:'', matchMode:'multi', branches:[{whenText:'', targetsText:'', allowedText:''}]
    };
    state.editingExam.conditionalGroups.push(cg);
    openFold(cg);
    render();
  },
  removeCondGroup: function(el){ state.editingExam.conditionalGroups.splice(Number(el.dataset.ci),1); render(); },
  addCondTarget: function(el){ state.editingExam.conditionalGroups[Number(el.dataset.ci)].andTargets.push({no:'', allowedText:''}); render(); },
  removeCondTarget: function(el){
    var cg = state.editingExam.conditionalGroups[Number(el.dataset.ci)];
    cg.andTargets.splice(Number(el.dataset.ti),1);
    render();
  },
  addCondBranch: function(el){ state.editingExam.conditionalGroups[Number(el.dataset.ci)].branches.push({whenText:'', targetsText:'', allowedText:''}); render(); },
  removeCondBranch: function(el){
    var cg = state.editingExam.conditionalGroups[Number(el.dataset.ci)];
    cg.branches.splice(Number(el.dataset.bi),1);
    render();
  },
  applyWholeBulk: function(){
    var rows = parseWholeBulkRows(state.editingExam.wholeBulkText);
    if(rows.length===0){ showToast('貼り付けたデータから大問・番号・解答を読み取れませんでした'); return; }
    var sectionOrder = [];
    var sectionMap = {};
    rows.forEach(function(r){
      if(!sectionMap[r.section]){
        sectionMap[r.section] = { id:uid('sec'), title:r.section, questions:[], bulkText:'' };
        sectionOrder.push(r.section);
      }
      sectionMap[r.section].questions.push({ id:uid('q'), no:r.no, choices:r.choices, type:'normal', points:r.points, answer:choiceLabel(r.answer), candidatesText:'', groupId:'' });
    });
    var newSections = sectionOrder.map(function(name){ return sectionMap[name]; });
    openConfirm({
      message: '「'+sectionOrder.join('」「')+'」の'+newSections.length+'個の大問、計'+rows.length+'問を作成します。現在登録されているすべての大問は置き換えられます。',
      warn:'この操作は取り消せません。',
      confirmLabel:'作成する',
      danger:true,
      onConfirm:function(){
        state.editingExam.sections = newSections;
        render();
      }
    });
  },
  applyBulk: function(el){
    var si = Number(el.dataset.si);
    var sec = state.editingExam.sections[si];
    var rows = parseBulkRows(sec.bulkText);
    if(rows.length===0){ showToast('貼り付けたデータから番号・解答を読み取れませんでした'); return; }
    openConfirm({
      message: rows.length+'件のデータをこの大問に反映します。現在のこの大問の問題リストは置き換えられます。',
      warn: '一問ずつ編集した内容は上書きされます。よろしいですか？',
      confirmLabel:'反映する',
      danger:true,
      onConfirm:function(){
        sec.questions = rows.map(function(r){
          return { id:uid('q'), no:r.no, choices:null, type:'normal', points:r.points, answer:choiceLabel(r.answer), candidatesText:'', groupId:'' };
        });
        render();
      }
    });
  },
  saveExam: function(){ saveExamAction(); },
  togglePromptView: function(){ state.editingExam.promptOpen = !state.editingExam.promptOpen; render(); },
  copyAiPrompt: function(){
    var text = buildAiPrompt(state.editingExam);
    function done(){ showToast('プロンプトをコピーしました'); }
    function fallback(){
      var ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      try{ document.execCommand('copy'); done(); }
      catch(e){ showToast('コピーできませんでした。「プロンプトを表示」から手動でコピーしてください'); }
      document.body.removeChild(ta);
    }
    if(navigator.clipboard && navigator.clipboard.writeText){ navigator.clipboard.writeText(text).then(done, fallback); }
    else fallback();
  },
  clearImportReport: function(){ state.editingExam.importReport = null; render(); },
  applyJsonImport: function(){
    var ex = state.editingExam;
    ex.importErrors = null;
    var txt = extractJsonText(ex.jsonText);
    if(txt==null){ ex.importErrors = ['JSONが見つかりません。AIの出力（{ から } まで）を貼り付けてください']; render(); return; }
    var raw;
    try{ raw = JSON.parse(txt); }
    catch(e){ ex.importErrors = ['JSONの形式が正しくありません：'+e.message]; render(); return; }
    var parsed = jsonToExam(raw);
    if(parsed.errors.length){ ex.importErrors = parsed.errors; render(); return; }
    var cand = buildImportCandidate(parsed, ex);
    // 保存時と同じ検証（条件付き配点の対象問題が実在するか等）にかける。模試名が空でも取り込みは止めない
    var chk = buildFinalExam(Object.assign({}, cand, { name:(cand.name||'').trim() || '（仮）', subject:(cand.subject||'').trim() || '（仮）' }));
    if(chk.error){ ex.importErrors = [chk.error]; render(); return; }
    var sm = computePointsSummary(cand);
    var nQ = 0;
    cand.sections.forEach(function(s){ nQ += s.questions.length; });
    var warns = [];
    var exp = ex.expectedTotal;
    if(exp!=='' && exp!=null && !isNaN(Number(exp)) && Number(exp)!==sm.total){ warns.push('想定満点 '+Number(exp)+'点と合いません（読み取った満点: '+sm.total+'点）。'); }
    var nWarn = parsed.warnings.length + sm.warnings.length;
    if(nWarn>0) warns.push('確認事項が'+nWarn+'件あります（読み込み後に表示されます）。');
    openConfirm({
      message:'大問'+cand.sections.length+'個・計'+nQ+'問を読み込みます（満点 '+sm.total+'点）。現在の大問・完全解答グループ・条件付き配点はすべて置き換えられます。',
      warn: warns.length ? warns.join('') : null,
      confirmLabel:'読み込む',
      danger:true,
      onConfirm:function(){
        var cur = state.editingExam;
        cur.sections = cand.sections;
        cur.groups = cand.groups;
        cur.conditionalGroups = cand.conditionalGroups;
        if(SUBJECTS.indexOf(parsed.exam.subject)!==-1) cur.subject = parsed.exam.subject;
        cur.jsonText = '';
        cur.importErrors = null;
        cur.importReport = { notes:parsed.notes, warnings:parsed.warnings };
        render();
        showToast('読み込みました。内容を確認して保存してください');
      }
    });
  },
  bulkDeleteYear: function(){
    var yearsAvail = [];
    getExams().forEach(function(e){ if(e.year!=null && yearsAvail.indexOf(e.year)===-1) yearsAvail.push(e.year); });
    var y = state.adminDeleteYear!=null ? Number(state.adminDeleteYear) : yearsAvail[0];
    if(y==null) return;
    openConfirm({ message:gakunendoLabel(y)+'の模試の回答データ（提出結果・途中保存）を一括削除しますか？模試自体は残ります。この操作は取り消せません。', danger:true, confirmLabel:'削除する', onConfirm:function(){
      var exams = getExams();
      var removedIds = exams.filter(function(e){ return e.year===y; }).map(function(e){ return e.id; });
      saveSubs(getSubs().filter(function(s){ return removedIds.indexOf(s.examId)===-1; }));
      removedIds.forEach(function(eid){ deleteDraftsForExam(eid); });
      setState({adminDeleteYear:null});
    }});
  },
  setTrendMode: function(el){ var m = el.dataset.mode; setState({trendMode: (m==='dashboard' || m==='heatmap') ? m : 'chart'}); },
  applyHeat: function(){
    if(heatFilterIsEmpty()) return;
    var f = state.filters.heat;
    state.heat.applied = { text:(f.text||'').trim(), tags:(f.tags||[]).slice() };
    render();
  },
  applyDash: function(){
    if(dashFilterIsEmpty()) return;
    var f = state.filters.dash;
    state.dash.applied = { text:(f.text||'').trim(), tags:(f.tags||[]).slice() };
    render();
  },
  toggleGoalEditor: function(){
    var g = state.goal;
    g.open = !g.open; g.draft = null; g.error = null;
    render();
  },
  // data-id があれば編集、なければ追加
  editGoal: function(el){
    var line = getGoalLines().filter(function(l){ return l.id===el.dataset.id; })[0];
    state.goal.draft = line ? { id:line.id, subject:line.subject, tags:line.tags.slice(), groupId:line.groupId, name:line.name, rate:line.rate }
      : { id:null, subject:'', tags:[], groupId:'', name:'', rate:'' };
    state.goal.draft.autoName = goalAutoName(state.goal.draft);
    state.goal.error = null;
    render();
  },
  cancelGoal: function(){ state.goal.draft = null; state.goal.error = null; render(); },
  saveGoal: function(){
    var d = state.goal.draft;
    if(!d || getSettingsStatus()!=='ready') return;
    var name = String(d.name||'').trim() || goalAutoName(d);
    var rate = d.rate;
    if(!name){ state.goal.error = '名前を入力してください'; render(); return; }
    if(rate==='' || !(rate>=0 && rate<=100)){ state.goal.error = '%は0〜100の数値で入力してください'; render(); return; }
    // グループ用のラインは教科・タグを持たない。削除済みのグループは指定なしに戻す
    var groupId = getGroups().some(function(g){ return g.id===d.groupId; }) ? d.groupId : '';
    var line = { id: d.id || uid('goal'), subject: groupId ? '' : d.subject, tags: groupId ? [] : d.tags.slice(), groupId: groupId, name: name, rate: rate };
    var lines = getGoalLines().slice();
    var i = lines.map(function(l){ return l.id; }).indexOf(line.id);
    if(i===-1) lines.push(line); else lines[i] = line;
    state.goal.draft = null; state.goal.error = null;
    saveGoalLines(state.user.key, lines);
    render();
  },
  deleteGoal: function(el){
    var id = el.dataset.id;
    openConfirm({ message:'この目標ラインを削除しますか？', danger:true, confirmLabel:'削除する', onConfirm:function(){
      if(state.goal.draft && state.goal.draft.id===id) state.goal.draft = null;
      saveGoalLines(state.user.key, getGoalLines().filter(function(l){ return l.id!==id; }));
      render();
    }});
  },
  toggleGoalTag: function(el){
    var d = state.goal.draft;
    if(!d) return;
    var i = d.tags.indexOf(el.dataset.tag);
    if(i===-1) d.tags.push(el.dataset.tag); else d.tags.splice(i,1);
    applyGoalAutoName(d);
    render();
  },
  setTrendSubject: function(el){ setState({trendSubject: el.dataset.subject}); },
  // ---- グループ ----
  openGroup: function(el){
    state.group = Object.assign(makeGroupView(), { view:'detail', id:el.dataset.id });
    render();
  },
  backToGroups: function(){ state.group = makeGroupView(); render(); },
  newGroup: function(){
    state.group = Object.assign(makeGroupView(), { view:'new', draft:{ id:null, name:'', examIds:[] } });
    resetGroupFilter();
    render();
  },
  toggleGroupEditor: function(){
    var v = state.group;
    var g = findGroup(v.id);
    v.draft = (v.draft || !g) ? null : { id:g.id, name:g.name, examIds:g.examIds.slice() };
    v.error = null;
    resetGroupFilter();
    render();
  },
  // チェックの切り替えは、件数の表示だけ書き換える（一覧のスクロール位置を保つため）
  toggleGroupExam: function(el){
    var ids = state.group.draft.examIds, i = ids.indexOf(el.dataset.eid);
    if(el.checked && i===-1) ids.push(el.dataset.eid);
    else if(!el.checked && i!==-1) ids.splice(i,1);
    var count = document.getElementById('groupPickCount');
    if(count) count.textContent = selectedCountText();
  },
  cancelGroup: function(){
    if(state.group.view==='new') state.group = makeGroupView();
    else { state.group.draft = null; state.group.error = null; }
    render();
  },
  saveGroup: function(){
    var d = state.group.draft;
    if(!d || getSettingsStatus()!=='ready') return;
    var name = String(d.name||'').trim();
    if(!name){ state.group.error = 'グループ名を入力してください'; render(); return; }
    var list = getGroups().slice();
    var old = findGroup(d.id);
    var group = { id: d.id || uid('grp'), name:name, examIds:d.examIds.slice(), setOverrides: old ? old.setOverrides : {} };
    if(old) list[list.indexOf(old)] = group; else list.push(group);
    state.group = Object.assign(makeGroupView(), { view:'detail', id:group.id });
    saveGroups(state.user.key, list);
    showToast('保存しました');
  },
  deleteGroup: function(){
    var g = findGroup(state.group.id);
    if(!g) return;
    var n = getGoalLines().filter(function(l){ return l.groupId===g.id; }).length;
    openConfirm({ message:'グループ「'+g.name+'」を削除しますか？', warn:(n ? 'このグループ用の目標ライン'+n+'本も削除します。' : '')+'提出した結果は消えません。', danger:true, confirmLabel:'削除する', onConfirm:function(){
      state.group = makeGroupView();
      if(state.goal.draft && state.goal.draft.groupId===g.id) state.goal.draft = null;
      saveGroups(state.user.key, getGroups().filter(function(x){ return x.id!==g.id; }), getGoalLines().filter(function(l){ return l.groupId!==g.id; }));
      render();
    }});
  },
  openSetPicker: function(el){ state.group.cell = el.dataset.sid; render(); },
  closeSetPicker: function(){ state.group.cell = null; render(); },
  // data-set が空なら「自動に戻す」
  moveToSet: function(el){
    var g = findGroup(state.group.id);
    var subs = myAllSubs();
    var sub = subs.filter(function(s){ return s.id===state.group.cell; })[0];
    state.group.cell = null;
    if(!g || !sub || getSettingsStatus()!=='ready'){ render(); return; }
    var examSubs = subs.filter(function(s){ return s.examId===sub.examId; });
    var next = Object.assign({}, g, { setOverrides: withOverride(g.setOverrides, examSubs, sub.id, el.dataset.set ? Number(el.dataset.set) : null) });
    saveGroups(state.user.key, getGroups().map(function(x){ return x.id===g.id ? next : x; }));
    render();
  },
  pickSetPoint: function(el, e){
    var hit = setNoAt(e.clientX - el.getBoundingClientRect().left);
    if(!hit) return;
    state.group.point = hit.no;
    drawGroupChart();
  },
  toggleFilterPanel: function(el){
    var f = state.filters[el.dataset.scope];
    if(!f) return;
    f.open = !f.open;
    render();
  },
  toggleFilterTag: function(el){
    var f = state.filters[el.dataset.scope];
    if(!f) return;
    var tag = el.dataset.tag;
    var cur = (f.tags||[]).slice();
    var i = cur.indexOf(tag);
    if(i===-1) cur.push(tag); else cur.splice(i,1);
    f.tags = cur;
    if('page' in f) f.page = 1;
    render();
  },
  setListPage: function(el){
    var f = state.filters[el.dataset.scope];
    if(!f) return;
    f.page = Number(el.dataset.page)||1;
    render();
    window.scrollTo(0,0);
  },
  // つづき行の［破棄］。確認のあと、提出処理と同じ手順で途中保存を消す
  discardDraft: function(el){
    var eid = el.dataset.eid;
    openConfirm({ message:'途中保存を削除しますか？この操作は取り消せません。', danger:true, confirmLabel:'削除する', onConfirm:function(){
      var drafts = getDrafts(); delete drafts[state.user.key+'__'+eid]; saveDrafts(drafts);
      clearMarks(state.user.key, eid);
      render();
    }});
  },
  openHelp: function(){ setState({help:{topic:helpTopic()}}); },
  helpGo: function(el){ setState({help:{topic:el.dataset.topic}}); },
  closeHelp: function(){ setState({help:null}); },
  clearFilterTags: function(el){
    var f = state.filters[el.dataset.scope];
    if(!f) return;
    f.tags = [];
    if('page' in f) f.page = 1;
    render();
  },
  closeModal: function(){ setState({modal:null}); },
  modalConfirm: function(){
    var m = state.modal;
    setState({modal:null});
    if(m && m.onConfirm) m.onConfirm();
  }
};

// ---- event wiring ----
var appEl = document.getElementById('app');

appEl.addEventListener('click', function(e){
  var el = e.target.closest('[data-action]');
  if(!el) return;
  var fn = handlers[el.dataset.action];
  if(fn) fn(el, e);
});

// 選択肢の長押し・右クリックで斜線。画面全体は描き直さず、その選択肢の見た目だけを変える
initLongPress(appEl, function(qid, value){
  if(!state.user || state.user.type!=='student' || state.screen!=='examAnswer') return;
  var on = toggleStrike(state.user.key, state.currentExamId, qid, value);
  var el = appEl.querySelector('.bubble[data-qid="'+qid+'"][data-num="'+value+'"]');
  if(el) el.classList.toggle('struck', on);
});

function onFieldChange(e){
  var el = e.target.closest('[data-field]');
  if(!el) return;
  var val = el.value;
  if(el.type==='checkbox'){ val = el.checked; }
  else if(el.type==='number'){ val = val===''? '' : Number(val); }
  setDeep(state, el.dataset.field, val);
}

appEl.addEventListener('input', function(e){
  onFieldChange(e);
  updatePointsSummary();
  updateFoldLabels();
  var el = e.target.closest('[data-field]');
  // 検索欄の入力中は、フォーカスを保つため、一覧やグラフの部分だけを更新する
  if(el && el.dataset.filterInput && state.user){
    var scope = el.dataset.scope;
    if(scope==='trend'){ drawTrendChart(); }
    else if(scope==='dash'){ refreshDashControls(); }
    else if(scope==='heat'){ refreshHeatControls(); }
    else if(scope==='group'){
      var pick = document.getElementById('groupPickBody');
      if(pick) pick.innerHTML = renderGroupPickBody();
    }
    else {
      var f2 = state.filters[scope];
      if(f2 && 'page' in f2) f2.page = 1;
      var bodyId = scope==='past' ? 'pastListBody' : scope==='admin' ? 'adminListBody' : 'examListBody';
      var body = document.getElementById(bodyId);
      if(body) body.innerHTML = scope==='past' ? renderPastListBody() : scope==='admin' ? renderAdminListBody() : renderExamListBody();
    }
  }
});

appEl.addEventListener('change', function(e){
  onFieldChange(e);
  updatePointsSummary();
  updateFoldLabels();
  var el = e.target.closest('[data-field][data-rerender="true"]');
  if(el){
    // 並び順・チェックの変更では1ページ目に戻す
    var m = /^filters\.(exam|admin)\.(sort|draftOnly|unattemptedOnly)$/.exec(el.dataset.field||'');
    if(m) state.filters[m[1]].page = 1;
    var d = state.goal.draft;
    if(d && /^goal\.draft\.(subject|groupId)$/.test(el.dataset.field||'')) applyGoalAutoName(d);
    render();
  }
});

render();

// ---- 認証ブートストラップ ----
// Firebaseの認証状態が確定するたびに呼ばれる。管理者はメール/パスワードでの実サインイン、
// 生徒は匿名サインイン＋端末に記憶したキーで判定する。
onAuthStateChanged(auth, function(user){
  if(!user){
    stopAllSubscriptions();
    resetCaches();
    var savedUser = loadJSON(LS.USER, null);
    var expectingRestore = !!(savedUser && savedUser.type==='student' && VALID_STUDENT_KEYS.has(savedUser.key));
    state.user = null;
    if(!expectingRestore && state.screen!=='keyRecover'){
      state.screen = 'login';
    }
    render();
    signInAnonymously(auth).catch(function(err){ console.error(err); showToast('サーバーへの接続に失敗しました'); });
    return;
  }
  if(user.isAnonymous===false){
    // メール/パスワードでの実サインイン＝管理者
    var admin = {type:'admin'};
    saveJSON(LS.USER, admin);
    subscribeAdminData();
    setState({user:admin, screen:'adminHome', adminTab:'exams', error:null});
  } else {
    // 匿名サインイン。端末に記憶済みの生徒キーがあれば自動的に復帰する
    var saved = loadJSON(LS.USER, null);
    if(saved && saved.type==='student' && VALID_STUDENT_KEYS.has(saved.key)){
      subscribeStudentData(saved.key);
      setState({user:saved, screen:'studentHome', studentTab:'list'});
    } else {
      if(state.screen==='loading') state.screen = 'login';
      render();
    }
  }
});
