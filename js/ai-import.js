import { loadExamForEdit } from "./render-admin.js";
import { normalizeDigits, parseNoList } from "./scoring.js";
import { SUBJECTS, esc, parseMark, uid } from "./util.js";

// ================= AI（JSON）取り込み =================
// AIが出力したJSONを、編集画面の形式に変換して読み込む。内部ID（大問・問題・条件付き配点）はここで自動採番する。
function aiToInt(v){
  if(typeof v==='number' && isFinite(v) && Math.floor(v)===v) return v;
  if(typeof v==='string'){ var t = normalizeDigits(v).trim(); if(/^-?\d+$/.test(t)) return Number(t); }
  return null;
}

function aiMark(v){
  if(typeof v==='number'){
    if(!isFinite(v) || Math.floor(v)!==v) return null;
    if(v===-1) return -1;
    if(v>=0 && v<=9) return v;
    if(v===10) return 0;
    return null;
  }
  if(typeof v==='string') return parseMark(v);
  return null;
}

// 配列または "1,4" のような文字列を、マークの値の配列にする。不正な値があれば null
function aiValueList(v){
  var arr;
  if(Array.isArray(v)) arr = v;
  else if(typeof v==='string' || typeof v==='number') arr = parseNoList(String(v));
  else return null;
  var out = [];
  for(var i=0;i<arr.length;i++){
    var n = aiMark(arr[i]);
    if(n==null) return null;
    out.push(n);
  }
  return out;
}

function aiNoList(v){
  var arr;
  if(Array.isArray(v)) arr = v;
  else if(v==null) return [];
  else arr = parseNoList(String(v));
  return arr.map(function(x){ return normalizeDigits(String(x)).trim(); }).filter(function(x){ return x!==''; });
}

// AIの返答から JSON 部分だけを取り出す（```json で囲まれていても、前後に文章があってもよい）
export function extractJsonText(text){
  var t = String(text||'').trim();
  var fence = t.match(/```(?:json|JSON)?\s*([\s\S]*?)```/);
  if(fence) t = fence[1].trim();
  var a = t.indexOf('{'), b = t.lastIndexOf('}');
  if(a===-1 || b<a) return null;
  return t.slice(a, b+1);
}

// 戻り値: { exam, errors, warnings, notes }。errors があれば取り込めない。warnings は取り込めるが要確認。
export function jsonToExam(raw){
  var errors = [], warnings = [];
  if(!raw || typeof raw!=='object' || Array.isArray(raw)){
    return { errors:['JSONの一番外側がオブジェクト { } になっていません'], warnings:[], notes:[] };
  }
  function clean(list){ return list.map(function(t){ return String(t).trim(); }).filter(function(t){ return t!==''; }); }
  // 模試名・タグはJSONから設定しない（手入力のまま）。JSONに含まれていても無視する
  var exam = {
    subject: String(raw.subject==null?'':raw.subject).trim(),
    sections: [], groups: [], conditionalGroups: []
  };
  var notes = Array.isArray(raw.notes) ? clean(raw.notes) : (typeof raw.notes==='string' ? clean([raw.notes]) : []);

  if(!Array.isArray(raw.sections) || raw.sections.length===0){
    errors.push('sections（大問の配列）がありません');
  }
  var typeMap = { normal:'normal', multi:'multi', complete:'complete', '通常':'normal', '複数':'multi', '複数回答':'multi', '完全':'complete', '完全解答':'complete' };
  var seenNo = {};
  var allQ = [];
  (Array.isArray(raw.sections) ? raw.sections : []).forEach(function(sec, si){
    var title = String(sec && sec.title!=null ? sec.title : '').trim();
    var label = title || ('第'+(si+1)+'問');
    var outSec = { id:uid('sec'), title:title, questions:[] };
    if(!sec || !Array.isArray(sec.questions) || sec.questions.length===0){
      errors.push(label+'：questions（問題の配列）がありません');
      return;
    }
    sec.questions.forEach(function(q, qi){
      if(!q || typeof q!=='object'){ errors.push(label+' '+(qi+1)+'番目：問題がオブジェクトになっていません'); return; }
      var no = q.no!=null ? normalizeDigits(String(q.no)).trim() : '';
      var where = label+' '+(qi+1)+'番目'+(no ? '（問'+no+'）' : '');
      if(no===''){ errors.push(where+'：no（問題番号）がありません'); return; }
      if(seenNo[no]) warnings.push('問題番号「'+no+'」が重複しています（条件付き配点の対象指定は先に登録された問題を指します）');
      seenNo[no] = true;
      var type = typeMap[q.type==null ? 'normal' : String(q.type).trim().toLowerCase()];
      if(!type){ errors.push(where+'：type は "normal" / "multi" / "complete" のいずれかにしてください'); return; }
      var choices = null;
      if(q.choices!=null && q.choices!==''){
        var c = aiToInt(q.choices);
        if(c==null || c<2 || c>10) warnings.push(where+'：choices（選択肢数）が不正なため、既定の選択肢数を使います');
        else choices = c;
      }
      var pts = 0;
      if(type!=='complete'){
        var pNum = (q.points==null || q.points==='') ? NaN : Number(normalizeDigits(String(q.points)));
        if(isNaN(pNum)) warnings.push(where+'：points（配点）が読み取れなかったため0点にしました');
        else pts = pNum;
      } else if(q.points!=null && q.points!=='' && Number(q.points)){
        warnings.push(where+'：完全解答の問題自身の points は使われないため0にしました（配点は groups 側に書きます）');
      }
      var item = { id:uid('q'), no:no, choices:choices, type:type, points:pts };
      var gid = String(q.groupId==null ? '' : q.groupId).trim();
      if(type==='multi'){
        var cands = aiValueList(q.candidates);
        if(cands==null || cands.length===0){
          warnings.push(where+'：candidates（正解候補）が読み取れませんでした');
          cands = [];
        }
        item.candidates = cands;
        item.groupId = gid;
      } else {
        var ans = null;
        if(q.answer!=null && q.answer!==''){
          ans = aiMark(q.answer);
          if(ans==null){ warnings.push(where+'：answer が読み取れないマークです'); }
        }
        if(ans==null && type==='normal') warnings.push(where+'：answer（正解）が空です');
        item.answer = ans;
        if(type==='complete') item.groupId = gid;
      }
      outSec.questions.push(item);
      allQ.push({ item:item, where:where });
    });
    exam.sections.push(outSec);
  });

  // 完全解答グループ
  var seenGid = {};
  (Array.isArray(raw.groups) ? raw.groups : []).forEach(function(g, gi){
    if(!g || typeof g!=='object'){ errors.push('groups '+(gi+1)+'番目：オブジェクトになっていません'); return; }
    var gid = String(g.groupId==null ? '' : g.groupId).trim();
    if(gid===''){ errors.push('groups '+(gi+1)+'番目：groupId がありません'); return; }
    if(seenGid[gid]) warnings.push('グループID「'+gid+'」が重複して定義されています');
    seenGid[gid] = true;
    var mode = 'combo';
    if(g.mode!=null && g.mode!==''){
      var m = String(g.mode).trim().toLowerCase();
      if(m==='individual') mode = 'individual';
      else if(m!=='combo') warnings.push('グループ「'+gid+'」：mode は "combo" か "individual" にしてください（combo として読み込みました）');
    }
    var pNum = (g.points==null || g.points==='') ? NaN : Number(normalizeDigits(String(g.points)));
    if(isNaN(pNum)){ warnings.push('グループ「'+gid+'」：points（配点）が読み取れなかったため0点にしました'); pNum = 0; }
    var combos = [];
    if(mode==='combo'){
      (Array.isArray(g.combos) ? g.combos : []).forEach(function(c){
        var arr = aiValueList(c);
        if(arr==null || arr.length===0) errors.push('グループ「'+gid+'」：combos に読み取れない組み合わせがあります');
        else combos.push(arr);
      });
      if(combos.length===0) warnings.push('グループ「'+gid+'」：combos（正解の組み合わせ）が空です。このままでは誰も正解になりません');
    }
    exam.groups.push({ groupId:gid, points:pNum, mode:mode, combos:combos });
  });

  // 問題とグループの突き合わせ
  var groupById = {};
  exam.groups.forEach(function(g){ groupById[g.groupId] = g; });
  var completeCount = {};
  allQ.forEach(function(e){
    if(e.item.type==='complete' && e.item.groupId) completeCount[e.item.groupId] = (completeCount[e.item.groupId]||0)+1;
  });
  exam.groups.forEach(function(g){
    var n = completeCount[g.groupId]||0;
    if(g.mode==='combo' && n){
      g.combos.forEach(function(c){
        if(c.length!==n) warnings.push('グループ「'+g.groupId+'」：組み合わせ ['+c.join(',')+'] の個数が、このグループの問題数（'+n+'）と合いません');
      });
    }
  });
  allQ.forEach(function(e){
    var g = e.item.type==='complete' ? groupById[e.item.groupId] : null;
    if(g && g.mode==='individual' && e.item.answer==null) warnings.push(e.where+'：個別正解モードのグループですが answer が空です');
  });
  var multiGroups = {};
  allQ.forEach(function(e){
    if(e.item.type==='multi' && e.item.groupId){
      var mg = multiGroups[e.item.groupId] = multiGroups[e.item.groupId] || { n:0, maxCands:0 };
      mg.n++;
      mg.maxCands = Math.max(mg.maxCands, (e.item.candidates||[]).length);
    }
  });
  Object.keys(multiGroups).forEach(function(gid){
    if(multiGroups[gid].maxCands < multiGroups[gid].n) warnings.push('複数回答グループ「'+gid+'」：問題数（'+multiGroups[gid].n+'）より正解候補が少なく、全問正解にはなりません');
  });

  // 条件付き配点グループ（対象問題が実在するかは、あとで保存時と同じ検証にかける）
  (Array.isArray(raw.conditionalGroups) ? raw.conditionalGroups : []).forEach(function(cg, ci){
    var name = '条件付き配点'+(ci+1);
    if(!cg || typeof cg!=='object'){ errors.push(name+'：オブジェクトになっていません'); return; }
    var mode = cg.mode==null || cg.mode==='' ? 'and' : String(cg.mode).trim().toLowerCase();
    if(mode!=='and' && mode!=='branch'){ errors.push(name+'：mode は "and" か "branch" にしてください'); return; }
    var pNum = (cg.points==null || cg.points==='') ? NaN : Number(normalizeDigits(String(cg.points)));
    if(isNaN(pNum)){ warnings.push(name+'：points（配点）が読み取れなかったため0点にしました'); pNum = 0; }
    var sid = '';
    if(cg.sectionTitle!=null && String(cg.sectionTitle).trim()!==''){
      var st = String(cg.sectionTitle).trim();
      var hit = exam.sections.filter(function(s){ return s.title===st; })[0];
      if(hit) sid = hit.id;
      else warnings.push(name+'：sectionTitle「'+st+'」に一致する大問がないため、計上先は自動で決めます');
    }
    var out = { id:uid('cg'), label:String(cg.label==null ? '' : cg.label).trim(), sectionId:sid, mode:mode, points:pNum };
    if(mode==='and'){
      if(!Array.isArray(cg.targets) || cg.targets.length===0){ errors.push(name+'：targets（対象問題の配列）がありません'); return; }
      var bad = false, targets = [];
      cg.targets.forEach(function(t){
        var no = aiNoList(t && t.no)[0];
        var allowed = aiValueList(t && t.allowed);
        if(!no || !allowed || allowed.length===0){ bad = true; return; }
        targets.push({ no:no, allowed:allowed });
      });
      if(bad){ errors.push(name+'：targets の no / allowed が読み取れない行があります'); return; }
      out.targets = targets;
      out.allowDuplicates = !!cg.allowDuplicates;
    } else {
      var trig = aiNoList(cg.triggerNo)[0];
      if(!trig){ errors.push(name+'：triggerNo（トリガー問題番号）がありません'); return; }
      out.triggerNo = trig;
      out.matchMode = String(cg.matchMode||'').trim().toLowerCase()==='complete' ? 'complete' : 'multi';
      if(!Array.isArray(cg.branches) || cg.branches.length===0){ errors.push(name+'：branches（分岐の配列）がありません'); return; }
      var badB = false, branches = [];
      cg.branches.forEach(function(b){
        var w = aiMark(b && b.when);
        var tg = aiNoList(b && b.targets);
        var al = aiValueList(b && b.allowed);
        if(w==null || tg.length===0 || !al || al.length===0){ badB = true; return; }
        branches.push({ when:w, targets:tg, allowed:al });
      });
      if(badB){ errors.push(name+'：branches の when / targets / allowed が読み取れない分岐があります'); return; }
      out.branches = branches;
    }
    exam.conditionalGroups.push(out);
  });

  return { exam:exam, errors:errors, warnings:warnings, notes:notes };
}

// 取り込み結果を、いま編集中の模試に重ねた「編集画面用の模試」にして返す（まだ適用はしない）
export function buildImportCandidate(parsed, cur){
  var curTags = (cur.tagsText||'').split(/[,、]/).map(function(t){ return t.trim(); }).filter(function(t){ return t!==''; });
  var base = {
    id: cur.id,
    name: (cur.name||'').trim(),
    subject: (SUBJECTS.indexOf(parsed.exam.subject)!==-1 ? parsed.exam.subject : (cur.subject||'').trim()),
    tags: curTags,
    problemUrl: cur.problemUrl||'', explanationUrl: cur.explanationUrl||'',
    year: cur.year, status: cur.status||'draft',
    sections: parsed.exam.sections, groups: parsed.exam.groups, conditionalGroups: parsed.exam.conditionalGroups
  };
  return loadExamForEdit(base);
}

// AIに渡すプロンプト。アプリの採点ルールをそのまま説明してある。
export function buildAiPrompt(exam){
  var subj = SUBJECTS.join(' / ');
  return [
    'あなたはマークシート模試の採点データを作るアシスタントです。',
    '添付した画像（正解一覧・配点表・採点基準・解答上の注意書きなど）を読み取り、下記の仕様に従ったJSONを1つだけ出力してください。',
    '',
    '【出力ルール】',
    '- 出力はJSONのみ（```json のコードブロックで囲んでよい）。前置きや解説の文章は書かない。',
    '- 読み取れない・判断に迷う箇所は推測で埋めず、その値を null にして、理由を notes に書く。',
    '- マークの値は、解答用紙に印字されている文字をそのまま文字列で書く（例: "3"、"0"、"a"、"ー"）。数学のマイナス欄は "ー"、英字は小文字 "a"〜"f"。answer・candidates・combos・allowed・when すべて同じ。',
    '- no（問題番号）は文字列。模試全体で重複させない。大問ごとに1から振り直されている場合は通し番号にして、その旨を notes に書く。',
    '- groupId は半角英数字の任意の文字列（例: g21, m9）。同じ組の問題には同じIDを付け、組ごとに違うIDにする。',
    '',
    '【全体の形】',
    '{',
    '  "subject": "'+subj+' のいずれか（判断できなければ空文字）",',
    '  "sections": [ { "title": "第1問", "questions": [ 問題, ... ] } ],',
    '  "groups": [ 完全解答グループ, ... ],',
    '  "conditionalGroups": [ 条件付き配点グループ, ... ],',
    '  "notes": ["人が確認すべき点（なければ空配列）"]',
    '}',
    '',
    '【問題の種類 type】',
    '1) normal（通常）: 1問ごとに正解が1つ。',
    '   {"no":"1","type":"normal","answer":3,"points":2,"choices":4}',
    '2) multi（複数回答）: 「解答の順序は問わない」「正解が複数あり、どれを選んでもよい」問題。各問は candidates（正解になりうる値）のどれかを選べば正解で、各問に個別に points を付ける。',
    '   同じ選択肢を2問で使い回せない場合（例: 「問9と問10は①③を順不同で」）は、該当する問に同じ groupId を付ける。groupId を付けなければ各問は独立に採点される。',
    '   {"no":"9","type":"multi","candidates":[1,3],"groupId":"m9","points":3}',
    '3) complete（完全解答）: 複数の解答欄がすべて合って初めて得点になる問題。points は問題側ではなく groups 側に書く（問題側は 0 にする）。同じ組の問題には同じ groupId を付ける。',
    '   {"no":"21","type":"complete","groupId":"g21","points":0}',
    '',
    'choices は基本的に null でよい。教科ごとのマーク欄（数学: ー,0〜9 ／ 英語・国語・社会: 1〜9 ／ 理科: 1〜9,0,a,b ／ 情報: 0〜9,a〜f）がアプリ側で自動的に使われる。マーク欄がそれより少ない問題だけ、先頭から数えた個数を書く。',
    '',
    '【完全解答グループ groups】',
    '- 組み合わせが順不同で判定される場合は mode を "combo" にして、正解の組み合わせを combos に書く。並べ替えは自動で同一視されるので、並び替えを全部書く必要はない。別の組み合わせも正解になる場合だけ複数書く。',
    '  {"groupId":"g21","points":4,"mode":"combo","combos":[[1,4]]}',
    '- 各欄に固有の正解があり、全問正解でまとめて配点される場合は mode を "individual" にして、そのグループの各問題（type が complete）に answer を書く。',
    '  {"groupId":"g23","points":4,"mode":"individual"}',
    '',
    '【条件付き配点グループ conditionalGroups】',
    '個別の問題とは別に、条件を満たしたときだけ加点するボーナス配点。「〇〇のとき△△なら加点」「ア・イが両方正解のときのみ加点」のような記載があるときだけ作る。なければ空配列。',
    '共通項目: label（名称）, points（配点）, 任意で sectionTitle（加点を計上する大問のタイトル。省略すると最初の対象問題がある大問）。',
    '(a) mode "and": 対象の問ごとに許容値を指定し、すべてが許容値に入れば加点する。',
    '  {"label":"問21・22","points":2,"mode":"and","targets":[{"no":"21","allowed":[1,4]},{"no":"22","allowed":[1,4]}],"allowDuplicates":false}',
    '  allowDuplicates が false のとき、許容値が同じ問どうしが同じ値を選ぶと不可になる。',
    '(b) mode "branch": トリガー問題の答えによって、判定する問と許容値が切り替わる。',
    '  {"label":"問28分岐","points":3,"mode":"branch","triggerNo":"28","matchMode":"multi","branches":[{"when":1,"targets":["29","30"],"allowed":[1,3]},{"when":2,"targets":["29"],"allowed":[4]}]}',
    '  matchMode "multi": 各対象問が許容値のいずれかで、同じ値の重複は不可。',
    '  matchMode "complete": 対象問の答えが、順不同で許容値と過不足なく一致する（許容値の個数＝対象問の数）。',
    '',
    '【出力前のチェック】',
    '- 配点の合計（normal と multi の points ＋ groups の points ＋ conditionalGroups の points）を計算し、画像に満点の記載があれば一致を確認する。合わなければ notes に書く。',
    '- type や groupId の判断に迷った問題は、問題番号と理由を notes に書く。'
  ].join('\n');
}

export function renderJsonImportBox(exam){
  var errs = (exam.importErrors||[]).map(function(m){ return '<p class="error">'+esc(m)+'</p>'; }).join('');
  var rep = exam.importReport, repHtml = '';
  if(rep){
    var items = (rep.notes||[]).map(function(n){ return '<div class="pts-warn">AIからの確認事項：'+esc(n)+'</div>'; })
      .concat((rep.warnings||[]).map(function(w){ return '<div class="pts-warn">'+esc(w)+'</div>'; }));
    repHtml = '<div class="pts-box" style="margin:12px 0 0"><h3>読み込み結果</h3>'
      + (items.length ? items.join('') : '<div class="pts-ok">読み込みました。確認事項はありません</div>')
      + '<p class="hint" style="margin:8px 0 0">この下の「配点の確認」で満点と大問別の配点も確認してください。直したい箇所は、下の編集欄でそのまま修正できます。</p>'
      + '<button class="btn-link" data-action="clearImportReport">この表示を閉じる</button></div>';
  }
  return ''
    + '<div class="bulk-paste-whole">'
    + '<h3 class="section-title">AIで作ったJSONから一括作成</h3>'
    + '<p class="hint">スクショと下のプロンプトをAIに渡し、返ってきたJSONをここに貼り付けます。大問・問題・完全解答グループ・条件付き配点までまとめて読み込めます（今の大問・グループ・条件付き配点はすべて置き換わります）。模試名とタグは読み込まれないので、上の欄に入力してください。</p>'
    + '<div class="row"><button class="btn btn-secondary" data-action="copyAiPrompt">プロンプトをコピー</button>'
    + '<button class="btn-link" data-action="togglePromptView">'+(exam.promptOpen ? 'プロンプトを隠す' : 'プロンプトを表示')+'</button></div>'
    + (exam.promptOpen ? '<textarea readonly rows="12">'+esc(buildAiPrompt(exam))+'</textarea>' : '')
    + '<label>AIが返したJSON<textarea rows="8" data-field="editingExam.jsonText" placeholder="{ &quot;sections&quot;: ... }">'+esc(exam.jsonText||'')+'</textarea></label>'
    + '<label>想定満点（任意。入力すると「配点の確認」で照合します）<input type="number" data-field="editingExam.expectedTotal" value="'+(exam.expectedTotal==null ? '' : esc(exam.expectedTotal))+'" placeholder="例: 200"></label>'
    + errs
    + '<button class="btn btn-primary btn-block" data-action="applyJsonImport">JSONを読み込む</button>'
    + repHtml
    + '</div>';
}
