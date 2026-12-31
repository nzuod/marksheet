import { collection, deleteDoc, doc, getDocs, onSnapshot, query, setDoc, where, writeBatch } from "https://www.gstatic.com/firebasejs/10.13.1/firebase-firestore.js";
import { db } from "./firebase.js";
import { render } from "./app.js";
import { showToast } from "./state.js";

// ---- data store helpers（Firestoreをローカルにミラーしておき、既存コードからは今までどおり同期関数として使う） ----
var examsCache = [];

var subsCache = [];

var draftsCache = {}; // key: studentKey+'__'+examId -> answers

var unsubscribers = [];

// 生徒ごとの設定（目標ラインとグループ。1ドキュメント studentSettings/{生徒キー}）。status は 'loading' | 'ready' | 'error'
var goalLines = [];
var groups = [];
var settingsStatus = 'loading';

// 第3弾の形式（tag が1つだけ）のラインは、読み込み時に tags の形へ直す。次に保存したときに新しい形式で書かれる
function normalizeGoalLine(l){
  return { id:l.id, name:l.name, rate:l.rate, subject:l.subject||'',
    tags: Array.isArray(l.tags) ? l.tags.slice() : (l.tag ? [l.tag] : []), groupId:l.groupId||'' };
}

function normalizeGroup(g){
  return { id:g.id, name:g.name||'', examIds:(g.examIds||[]).slice(), setOverrides:Object.assign({}, g.setOverrides) };
}

// 変更のあったドキュメントだけをFirestoreに書き込むため、「最後にFirestoreと一致していた内容」をIDごとに文字列で控えておく。
// Firestoreはマップのキー順を保持しないので、キーを並べ替えた文字列で比べる。
var synced = { exams:{}, subs:{}, drafts:{} };

function stableJson(v){
  return JSON.stringify(v, function(k, val){
    if(val && typeof val==='object' && !Array.isArray(val)){
      var o = {};
      Object.keys(val).sort().forEach(function(kk){ o[kk] = val[kk]; });
      return o;
    }
    return val;
  });
}

function rememberExams(){ synced.exams = {}; examsCache.forEach(function(e){ synced.exams[e.id] = stableJson(examToStore(e)); }); }

function rememberSubs(){ synced.subs = {}; subsCache.forEach(function(x){ synced.subs[x.id] = stableJson(x); }); }

// Firestoreは「配列の中の配列」を保存できない。完全解答の組み合わせ(combos)は
// 画面内では [[1,4],[4,1]] の二重配列で扱うため、保存時は ["1,4","4,1"] の文字列配列に変換し、読み込み時に戻す。
function examToStore(e){
  var c = JSON.parse(JSON.stringify(e));
  (c.groups||[]).forEach(function(g){
    g.combos = (g.combos||[]).map(function(a){ return Array.isArray(a) ? a.join(',') : String(a); });
  });
  return c;
}

function examFromStore(d){
  (d.groups||[]).forEach(function(g){
    g.combos = (g.combos||[]).map(function(c){
      if(Array.isArray(c)) return c;
      return String(c).split(',').map(function(x){ return x.trim(); }).filter(function(x){ return x!==''; }).map(Number);
    });
  });
  return d;
}

export function stopAllSubscriptions(){
  unsubscribers.forEach(function(fn){ try{ fn(); }catch(e){} });
  unsubscribers = [];
  synced = { exams:{}, subs:{}, drafts:{} };
}

// 管理者: 模試は全件、提出結果は全件購読する（データ管理・使用量表示のため）。下書きは生徒のプライバシーに配慮し購読しない。
export function subscribeAdminData(){
  stopAllSubscriptions();
  unsubscribers.push(onSnapshot(collection(db,'exams'), function(snap){
    examsCache = snap.docs.map(function(d){ return examFromStore(d.data()); });
    rememberExams();
    render();
  }, function(err){ console.error(err); showToast('模試データの取得に失敗しました'); }));
  unsubscribers.push(onSnapshot(collection(db,'submissions'), function(snap){
    subsCache = snap.docs.map(function(d){ return d.data(); });
    rememberSubs();
    render();
  }, function(err){ console.error(err); showToast('提出データの取得に失敗しました'); }));
}

// 生徒: 公開中の模試・自分の提出結果・自分の下書きだけを購読する
export function subscribeStudentData(key){
  stopAllSubscriptions();
  unsubscribers.push(onSnapshot(query(collection(db,'exams'), where('status','==','published')), function(snap){
    examsCache = snap.docs.map(function(d){ return examFromStore(d.data()); });
    rememberExams();
    render();
  }, function(err){ console.error(err); showToast('模試データの取得に失敗しました'); }));
  unsubscribers.push(onSnapshot(query(collection(db,'submissions'), where('studentKey','==',key)), function(snap){
    subsCache = snap.docs.map(function(d){ return d.data(); });
    rememberSubs();
    render();
  }, function(err){ console.error(err); showToast('提出データの取得に失敗しました'); }));
  unsubscribers.push(onSnapshot(query(collection(db,'drafts'), where('studentKey','==',key)), function(snap){
    var next = {};
    snap.docs.forEach(function(d){ var v=d.data(); next[v.studentKey+'__'+v.examId] = v.answers; });
    draftsCache = next;
    synced.drafts = {};
    Object.keys(next).forEach(function(k){ synced.drafts[k] = stableJson(next[k]); });
    render();
  }, function(err){ console.error(err); showToast('途中保存データの取得に失敗しました'); }));
  goalLines = []; groups = []; settingsStatus = 'loading';
  unsubscribers.push(onSnapshot(doc(db,'studentSettings',key), { includeMetadataChanges:true }, function(snap){
    // 通信できず手元にも無いだけの「存在しない」は確定扱いにしない（空の状態で上書き保存しないため）
    if(!snap.exists() && snap.metadata.fromCache) return;
    var data = snap.exists() ? snap.data() : {};
    var nextLines = (data.goalLines||[]).map(normalizeGoalLine);
    var nextGroups = (data.groups||[]).map(normalizeGroup);
    if(settingsStatus==='ready' && stableJson([nextLines, nextGroups])===stableJson([goalLines, groups])) return;
    goalLines = nextLines; groups = nextGroups; settingsStatus = 'ready';
    render();
  }, function(err){ console.error(err); settingsStatus = 'error'; render(); }));
}

export function getGoalLines(){ return goalLines; }

export function getGroups(){ return groups; }

export function getSettingsStatus(){ return settingsStatus; }

// 同じドキュメントに複数の項目が同居するので、渡した項目だけを置き換える（mergeFields）。
// 丸ごと上書きすると、片方の保存でもう片方が消える
function saveSettings(studentKey, patch, failMessage){
  var data = Object.assign({ studentKey:studentKey, updatedAt:Date.now() }, patch);
  setDoc(doc(db,'studentSettings',studentKey), data, { mergeFields:Object.keys(data) })
    .catch(function(err){ console.error(err); showToast(failMessage); });
}

export function saveGoalLines(studentKey, lines){
  goalLines = lines;
  saveSettings(studentKey, { goalLines:lines }, '目標ラインの保存に失敗しました');
}

// lines を渡すと目標ラインも同時に保存する（グループ削除で、そのグループ用のラインも消すとき）
export function saveGroups(studentKey, list, lines){
  groups = list;
  var patch = { groups:list };
  if(lines){ goalLines = lines; patch.goalLines = lines; }
  saveSettings(studentKey, patch, 'グループの保存に失敗しました');
}

export function getExams(){ return examsCache; }

export function saveExams(list){
  var prevIds = examsCache.map(function(e){ return e.id; });
  var nextIds = list.map(function(e){ return e.id; });
  examsCache = list; // 楽観的にローカルへ反映（少し遅れてonSnapshotが確定値で上書きする）
  // 内容が変わった模試だけを書き込む（全件を毎回書き直すと、その数だけ書き込み回数が増えるため）
  list.forEach(function(e){
    var p;
    try{
      var data = examToStore(e);
      var str = stableJson(data);
      if(synced.exams[e.id]===str) return;
      synced.exams[e.id] = str;
      p = setDoc(doc(db,'exams',e.id), data);
    }
    catch(err){ p = Promise.reject(err); }
    p.catch(function(err){ delete synced.exams[e.id]; console.error(err); showToast('模試の保存に失敗しました'); });
  });
  prevIds.filter(function(id){ return nextIds.indexOf(id)===-1; }).forEach(function(id){
    delete synced.exams[id];
    deleteDoc(doc(db,'exams',id)).catch(function(err){ console.error(err); });
  });
}

export function getSubs(){ return subsCache; }

export function saveSubs(list){
  var prevIds = subsCache.map(function(x){ return x.id; });
  var nextIds = list.map(function(x){ return x.id; });
  subsCache = list;
  list.forEach(function(x){
    var str = stableJson(x);
    if(synced.subs[x.id]===str) return;
    synced.subs[x.id] = str;
    writeSub(x).catch(function(err){ delete synced.subs[x.id]; console.error(err); showToast('提出結果の保存に失敗しました'); });
  });
  prevIds.filter(function(id){ return nextIds.indexOf(id)===-1; }).forEach(function(id){
    delete synced.subs[id];
    deleteDoc(doc(db,'submissions',id)).catch(function(err){ console.error(err); });
  });
}

// ？の印(unsure)が付いた提出がセキュリティルールで弾かれた場合は、unsure を外して保存し直す（提出の保存を優先する）
function writeSub(x){
  var ref = doc(db,'submissions',x.id);
  return setDoc(ref, x).catch(function(err){
    if(!x.unsure || !err || err.code!=='permission-denied') throw err;
    var plain = Object.assign({}, x);
    delete plain.unsure;
    return setDoc(ref, plain).then(function(){
      console.warn('unsure を外して保存しました', err);
      showToast('結果は保存しました（？の印は保存できませんでした）', 4000);
    });
  });
}

export function getDrafts(){ return draftsCache; }

export function saveDrafts(obj){
  var nextKeys = Object.keys(obj);
  draftsCache = obj;
  nextKeys.forEach(function(k){
    var str = stableJson(obj[k]);
    if(synced.drafts[k]===str) return;
    synced.drafts[k] = str;
    var idx = k.indexOf('__');
    var studentKey = k.slice(0,idx), examId = k.slice(idx+2);
    setDoc(doc(db,'drafts',k), {studentKey:studentKey, examId:examId, answers:obj[k], updatedAt:Date.now()})
      .catch(function(err){ delete synced.drafts[k]; console.error(err); });
  });
  // 削除の判定は「Firestoreにある控え」と比べる。
  // （getDrafts()は手元のキャッシュそのものを返すので、呼び出し側で delete した後だと、キャッシュ同士の比較では消えたことに気づけない）
  Object.keys(synced.drafts).filter(function(k){ return nextKeys.indexOf(k)===-1; }).forEach(function(k){
    delete synced.drafts[k];
    deleteDoc(doc(db,'drafts',k)).catch(function(err){ console.error(err); });
  });
}

// 模試削除時、他の生徒の下書きも含めて確実に削除する（管理者は下書きを購読していないため直接クエリで削除する）
export function deleteDraftsForExam(examId){
  return getDocs(query(collection(db,'drafts'), where('examId','==',examId))).then(function(snap){
    if(snap.empty) return;
    var batch = writeBatch(db);
    snap.docs.forEach(function(d){ batch.delete(d.ref); });
    return batch.commit();
  }).catch(function(err){ console.error(err); });
}

// ログアウト・認証切れのときに、メモリ上のキャッシュを空に戻す（他モジュールから再代入できないため関数にした）
export function resetCaches(){
  examsCache = []; subsCache = []; draftsCache = {};
  goalLines = []; groups = []; settingsStatus = 'loading';
}
