// 解答画面の印：斜線（選択肢の消去）・☆（戻って解きたい）・？（分からない）。
// 解いている間は端末（localStorage）にだけ保存する。提出データに残すのは ？ だけ（app.js の doSubmitAnswer）。
// ほかのファイルを読み込まない、独立した部品。

var PREFIX = 'mejirushi_marks_';
var HINT_KEY = 'mejirushi_mark_hint_seen';
var LONG_PRESS_MS = 500;
var MOVE_LIMIT_PX = 10;

// localStorage に書けなかった分だけメモリに持つ（null は「消した」）
var memory = {};
var hintSeenInMemory = false;

function keyOf(studentKey, examId){ return PREFIX+studentKey+'__'+examId; }

function read(key){
  if(Object.prototype.hasOwnProperty.call(memory, key)) return memory[key];
  try{ return JSON.parse(localStorage.getItem(key)); }catch(e){ return null; }
}

function write(key, value){
  try{
    if(value) localStorage.setItem(key, JSON.stringify(value)); else localStorage.removeItem(key);
    delete memory[key];
  }catch(e){ memory[key] = value; }
}

export function getMarks(studentKey, examId){
  var m = read(keyOf(studentKey, examId)) || {};
  return { v:1, updatedAt:m.updatedAt||0, strike:m.strike||{}, star:m.star||{}, ask:m.ask||{} };
}

function save(studentKey, examId, m){
  var empty = !Object.keys(m.strike).length && !Object.keys(m.star).length && !Object.keys(m.ask).length;
  m.updatedAt = Date.now();
  write(keyOf(studentKey, examId), empty ? null : m);
}

// 切り替えたあと斜線があるかどうかを返す
export function toggleStrike(studentKey, examId, qid, value){
  var m = getMarks(studentKey, examId);
  var list = (m.strike[qid]||[]).slice();
  var i = list.indexOf(value);
  if(i===-1) list.push(value); else list.splice(i,1);
  if(list.length) m.strike[qid] = list; else delete m.strike[qid];
  save(studentKey, examId, m);
  return i===-1;
}

// kind は 'star' | 'ask'
export function toggleFlag(studentKey, examId, kind, qid){
  var m = getMarks(studentKey, examId);
  if(m[kind][qid]) delete m[kind][qid]; else m[kind][qid] = true;
  save(studentKey, examId, m);
}

export function clearMarks(studentKey, examId){ write(keyOf(studentKey, examId), null); }

// 印を付けたあとにこの模試が提出されていたら（別の端末で提出した場合）、古い印を捨てる
export function dropStaleMarks(studentKey, examId, subs){
  var updatedAt = getMarks(studentKey, examId).updatedAt;
  if(!updatedAt) return;
  var newer = subs.some(function(s){ return s.studentKey===studentKey && s.examId===examId && s.submittedAt>updatedAt; });
  if(newer) clearMarks(studentKey, examId);
}

// 解答画面に出す問題番号。登録した番号(no)を優先し、空のときだけ通し番号
export function shownQuestionNo(q, serial){
  return (q.no!=null && String(q.no).trim()!=='') ? String(q.no).trim() : String(serial);
}

// ？を付けた問題を、模試の並び順で [{id, no}] にする
export function unsureList(exam, marks){
  var serial = 0, out = [];
  (exam.sections||[]).forEach(function(sec){
    (sec.questions||[]).forEach(function(q){
      serial++;
      if(marks.ask[q.id]) out.push({ id:q.id, no:shownQuestionNo(q, serial) });
    });
  });
  return out;
}

export function isHintSeen(){
  if(hintSeenInMemory) return true;
  try{ return localStorage.getItem(HINT_KEY)==='1'; }catch(e){ return false; }
}

export function setHintSeen(){
  hintSeenInMemory = true;
  try{ localStorage.setItem(HINT_KEY, '1'); }catch(e){}
}

// 選択肢の長押し・右クリックを onStrike(qid, 値) にする。root は描き直されない要素（#app）
export function initLongPress(root, onStrike){
  var press = null;      // 長押しの判定中
  var suppress = false;  // 長押しのあとに来るクリックは、マークにしない
  var mouseLike = true;  // 直前の操作がマウス・右ボタンか（タッチの contextmenu と区別する）

  function bubbleOf(e){ return e.target.closest ? e.target.closest('.bubble[data-qid]') : null; }
  function cancel(){ if(press){ clearTimeout(press.timer); press = null; } }
  function fire(){
    var p = press;
    cancel();
    suppress = true;
    onStrike(p.qid, p.value);
  }

  root.addEventListener('pointerdown', function(e){
    cancel();
    suppress = false;
    mouseLike = e.pointerType==='mouse' || e.button===2 || !!e.ctrlKey;
    var el = bubbleOf(e);
    if(!el || !e.isPrimary || e.button!==0 || e.ctrlKey) return;
    press = { x:e.clientX, y:e.clientY, qid:el.dataset.qid, value:Number(el.dataset.num), timer:setTimeout(fire, LONG_PRESS_MS) };
  });
  root.addEventListener('pointermove', function(e){
    if(press && Math.hypot(e.clientX-press.x, e.clientY-press.y)>MOVE_LIMIT_PX) cancel();
  });
  root.addEventListener('pointerup', cancel);
  root.addEventListener('pointercancel', cancel);
  window.addEventListener('scroll', cancel, { capture:true, passive:true });

  root.addEventListener('contextmenu', function(e){
    var el = bubbleOf(e);
    if(!el) return;
    e.preventDefault();
    // Android は長押しの途中で contextmenu が来るので、その場で確定する（二重に切り替えない）
    if(press){ fire(); return; }
    if(mouseLike) onStrike(el.dataset.qid, Number(el.dataset.num));
  });

  // 捕捉段階で止めて、app.js のクリック処理（マーク）に渡さない。キーボード操作（detail が 0）は通す
  root.addEventListener('click', function(e){
    if(!suppress || e.detail===0 || !bubbleOf(e)) return;
    suppress = false;
    e.preventDefault();
    e.stopPropagation();
  }, true);
}
