import { doSubmitAnswer } from "./app.js";
import { showToast, state } from "./state.js";
import { getExams } from "./store.js";
import { formatDuration } from "./util.js";

// ---- 解答タイマー（模試を開くと自動スタートし、大問ごとにラップを記録する） ----
export function makeBlankExamTimer(){
  return { running:false, startedAt:null, accumulatedMs:0, laps:[] };
}

export function examTimerElapsedMs(){
  var t = state.examTimer;
  if(!t) return 0;
  return (t.accumulatedMs||0) + (t.running && t.startedAt ? (Date.now()-t.startedAt) : 0);
}

// 試験時間（ミリ秒）。未設定・0 のときは 0（＝カウントダウンなし）
export function examTimeLimitMsOf(exam){
  var m = exam ? Number(exam.timeLimitMin) : 0;
  return (m>0) ? Math.round(m*60000) : 0;
}

function currentExamTimeLimitMs(){
  var exam = getExams().filter(function(e){ return e.id===state.currentExamId; })[0];
  return examTimeLimitMsOf(exam);
}

var examTimerInterval = null;

var autoSubmitting = false;

function updateExamTimerDisplay(){
  var el = document.getElementById('examTimerClock');
  if(!el) return false;
  var elapsed = examTimerElapsedMs();
  el.textContent = formatDuration(elapsed);
  var lim = currentExamTimeLimitMs();
  var rem = document.getElementById('examTimerRemain');
  if(rem && lim){
    var left = Math.max(0, lim - elapsed);
    // 表示は切り上げ（残り0.4秒でも「00:00:01」。00:00:00 になった瞬間に採点される）
    rem.textContent = formatDuration(Math.ceil(left/1000)*1000);
    rem.classList.toggle('low', left <= 5*60000);
  }
  return true;
}

// 試験時間が過ぎていたら自動で採点する。採点したときは true
function checkExamTimeUp(){
  if(autoSubmitting) return false;
  if(!state.examTimer || state.screen!=='examAnswer' || !state.currentAnswers) return false;
  var lim = currentExamTimeLimitMs();
  if(!lim || examTimerElapsedMs() < lim) return false;
  autoSubmitting = true;
  try{
    state.modal = null; // 「採点しますか？」の確認が開いていても閉じる
    doSubmitAnswer(true);
    showToast('試験時間が終了したため、自動で採点しました', 4000);
  } finally { autoSubmitting = false; }
  return true;
}

export function ensureExamTimerTick(){
  if(examTimerInterval) return;
  examTimerInterval = setInterval(function(){
    if(!updateExamTimerDisplay()){ clearInterval(examTimerInterval); examTimerInterval=null; return; }
    checkExamTimeUp();
  }, 1000);
}

export function stopExamTimerTick(){
  if(examTimerInterval){ clearInterval(examTimerInterval); examTimerInterval=null; }
}
