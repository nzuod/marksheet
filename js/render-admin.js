import { helpButton } from "./help.js";
import { renderJsonImportBox } from "./ai-import.js";
import { allQuestionsOf, renderPointsBarText, renderPointsSummaryHtml } from "./points.js";
import { findQuestionByNo, parseNoList, parseValueList } from "./scoring.js";
import { state } from "./state.js";
import { getExams, getSubs } from "./store.js";
import { renderAdminUsage, usageEstimate } from "./usage.js";
import { SUBJECTS, choiceLabel, esc, gakunendoLabel, gakunendoYear, parseMark, sheetFor, uid } from "./util.js";

export function makeBlankExam(){
  return { id:uid('exam'), name:'', subject:'', problemUrl:'', explanationUrl:'', year:gakunendoYear(new Date()), status:'draft', timeLimitMin:null, sections:[], groups:[], conditionalGroups:[], tags:[] };
}

export function loadExamForEdit(exam){
  var clone = JSON.parse(JSON.stringify(exam));
  clone.groups = (clone.groups||[]).map(function(g){
    return { groupId:g.groupId, points:g.points, mode: g.mode==='individual' ? 'individual' : 'combo', combosText:(g.combos||[]).map(function(c){ return c.map(choiceLabel).join(','); }) };
  });
  clone.conditionalGroups = (clone.conditionalGroups||[]).map(function(cg){
    var isBranch = cg.mode==='branch';
    return {
      id: cg.id || uid('cg'), label: cg.label||'', sectionId: cg.sectionId||'', mode: isBranch ? 'branch' : 'and', points: cg.points,
      allowDuplicates: !!cg.allowDuplicates,
      andTargets: isBranch ? [{no:'', allowedText:''}] : (cg.targets||[]).map(function(t){ return { no:String(t.no), allowedText:(t.allowed||[]).map(choiceLabel).join(',') }; }),
      triggerNo: cg.triggerNo!=null ? String(cg.triggerNo) : '',
      matchMode: cg.matchMode==='complete' ? 'complete' : 'multi',
      branches: isBranch ? (cg.branches||[]).map(function(b){
        return { whenText:choiceLabel(b.when), targetsText:(b.targets||[]).join(','), allowedText:(b.allowed||[]).map(choiceLabel).join(',') };
      }) : [{ whenText:'', targetsText:'', allowedText:'' }]
    };
  });
  clone.sections = (clone.sections||[]).map(function(sec){
    return {
      id:sec.id, title:sec.title, bulkText:'',
      questions:(sec.questions||[]).map(function(q){
        return {
          id:q.id, no:q.no, choices:(q.choices==null?null:q.choices), type:q.type||'normal', points:q.points,
          answer: q.answer!=null ? choiceLabel(q.answer) : '',
          candidatesText: (q.candidates||[]).map(choiceLabel).join(','),
          groupId: q.groupId || ''
        };
      })
    };
  });
  if(clone.groups==null) clone.groups = [];
  if(clone.problemUrl==null) clone.problemUrl = '';
  if(clone.explanationUrl==null) clone.explanationUrl = '';
  clone.tagsText = (clone.tags||[]).join('、');
  if(clone.timeLimitMin==null) clone.timeLimitMin = '';
  clone.wholeBulkText = '';
  return clone;
}

export function parseWholeBulkRows(text){
  return (text||'').split(/\r?\n/).map(function(line){
    var trimmed = line.replace(/\r$/,'').trim();
    if(!trimmed) return null;
    var parts = trimmed.split(/\t/);
    if(parts.length<4){ parts = trimmed.split(/,/); }
    if(parts.length<4) return null;
    var section = parts[0].trim();
    var no = parts[1].trim();
    var answer = parts[2].trim();
    var pointsRaw = parts[3].trim();
    var choicesRaw = parts[4]!=null ? parts[4].trim() : '';
    if(!section) return null;
    var mark = parseMark(answer);
    if(!/^\d+$/.test(no) || mark==null) return null;
    var points = (pointsRaw==='' || isNaN(Number(pointsRaw))) ? 1 : Number(pointsRaw);
    var choices = (choicesRaw!=='' && /^\d+$/.test(choicesRaw)) ? Number(choicesRaw) : null;
    return { section:section, no:no, answer:mark, points:points, choices:choices };
  }).filter(function(r){ return r!=null; });
}

export function parseBulkRows(text){
  return (text||'').split(/\r?\n/).map(function(line){
    var trimmed = line.trim();
    if(!trimmed) return null;
    var parts = trimmed.split(/\t/);
    if(parts.length<2){ parts = trimmed.split(/[,\s]+/); }
    if(parts.length<2) return null;
    var no = parts[0].trim();
    var answer = parts[1].trim();
    var pointsRaw = parts[2]!=null ? parts[2].trim() : '';
    var mark = parseMark(answer);
    if(!/^\d+$/.test(no) || mark==null) return null;
    var points = (pointsRaw==='' || isNaN(Number(pointsRaw))) ? 1 : Number(pointsRaw);
    return { no:no, answer:mark, points:points };
  }).filter(function(r){ return r!=null; });
}

function renderAdminData(){
  return renderAdminUsage() + '<div class="section-divider"></div>' + renderAdminDelete();
}

// ---- render: admin ----
export function renderAdminHome(){
  var tab = state.adminTab||'exams';
  var usageLevel = usageEstimate().level;
  var usageDot = usageLevel==='ok' ? '' : '<span class="tab-dot '+usageLevel+'"></span>';
  return ''
    + '<div class="topbar"><div class="user-badge">管理者</div><h1>管理画面</h1><div class="topbar-right"><button class="btn-link" data-action="logout">ログアウト</button>'+helpButton()+'</div></div>'
    + '<div class="tabs">'
    + '<button class="tab '+(tab==='exams'?'active':'')+'" data-action="setAdminTab" data-tab="exams">模試管理</button>'
    + '<button class="tab '+(tab==='stats'?'active':'')+'" data-action="setAdminTab" data-tab="stats">統計</button>'
    + '<button class="tab '+(tab==='delete'?'active':'')+'" data-action="setAdminTab" data-tab="delete">データ管理'+usageDot+'</button>'
    + '</div>'
    + (tab==='exams' ? renderAdminExamList() : tab==='stats' ? renderAdminStats() : renderAdminData());
}

function renderAdminExamList(){
  var exams = getExams();
  var statusLabel = {draft:'下書き', published:'公開', hidden:'非公開'};
  var listHtml = exams.length===0
    ? '<p class="empty">まだ模試が登録されていません。</p>'
    : exams.map(function(e){
      var tagsHtml = (e.tags||[]).map(function(t){ return '<span class="tag-chip">'+esc(t)+'</span>'; }).join('');
      return '<div class="exam-item admin">'
        + '<div class="exam-item-main"><div class="exam-item-name">'+esc(e.name)+' <span class="pill pill-'+e.status+'">'+statusLabel[e.status]+'</span></div>'
        + '<div class="exam-item-meta">'+esc(e.subject)+' ・ '+esc(e.year||'')+'</div>'
        + (tagsHtml ? '<div>'+tagsHtml+'</div>' : '')
        + '</div>'
        + '<div class="exam-item-actions">'
        + '<button class="btn-link" data-action="editExam" data-eid="'+e.id+'">編集</button>'
        + '<button class="btn-link" data-action="cycleStatus" data-eid="'+e.id+'">状態変更</button>'
        + '<button class="btn-link danger" data-action="deleteExam" data-eid="'+e.id+'">削除</button>'
        + '</div></div>';
    }).join('');
  return '<button class="btn btn-primary" data-action="newExam">＋ 新規模試を作成</button><div class="exam-list admin">'+listHtml+'</div>';
}

function renderAdminStats(){
  var exams = getExams();
  if(exams.length===0) return '<p class="empty">模試が登録されていません。</p>';
  var examId = state.adminStatsExamId || exams[0].id;
  var options = exams.map(function(e){ return '<option value="'+e.id+'" '+(e.id===examId?'selected':'')+'>'+esc(e.name)+'</option>'; }).join('');
  var exam = exams.filter(function(e){ return e.id===examId; })[0];
  var subs = getSubs().filter(function(s){ return s.examId===examId; });
  var qs = allQuestionsOf(exam);
  var groupSeen = {};
  var rows = [];
  qs.forEach(function(q){
    var label, key;
    if(q.type==='complete'){
      if(groupSeen[q.groupId]) return;
      groupSeen[q.groupId] = true;
      label = 'グループ: '+q.groupId;
      key = q.id;
    } else {
      label = '問'+q.no;
      key = q.id;
    }
    var correct=0, incorrect=0, blank=0;
    subs.forEach(function(s){
      var r = s.perQuestion[key];
      if(!r) return;
      if(r.correct===true) correct++; else if(r.correct===false) incorrect++; else blank++;
    });
    rows.push({label:label, correct:correct, incorrect:incorrect, blank:blank, n:subs.length});
  });
  var rowsHtml = rows.map(function(r){
    var n = r.n||0;
    function pct(v){ return n>0 ? Math.round(v/n*1000)/10 : 0; }
    return '<div class="stat-row"><span class="stat-label">'+esc(r.label)+'</span><span>正解 '+pct(r.correct)+'%</span><span>不正解 '+pct(r.incorrect)+'%</span><span>未回答 '+pct(r.blank)+'%</span></div>';
  }).join('');
  return ''
    + '<label>模試を選択<select data-field="adminStatsExamId" data-rerender="true">'+options+'</select></label>'
    + '<p class="hint">提出件数: '+subs.length+'件（選択肢ごとの回答内訳は表示しません）</p>'
    + '<div class="stat-table">'+(rowsHtml || '<p class="empty">まだ提出データがありません。</p>')+'</div>';
}

function renderAdminDelete(){
  var exams = getExams();
  var years = [];
  exams.forEach(function(e){ if(e.year!=null && years.indexOf(e.year)===-1) years.push(e.year); });
  if(years.length===0) return '<p class="empty">削除対象となる学年度データがありません。</p>';
  var y = state.adminDeleteYear!=null ? Number(state.adminDeleteYear) : years[0];
  var options = years.map(function(yy){ return '<option value="'+esc(yy)+'" '+(yy===y?'selected':'')+'>'+esc(gakunendoLabel(yy))+'</option>'; }).join('');
  var count = exams.filter(function(e){ return e.year===y; }).length;
  return ''
    + '<label>学年度を選択<select data-field="adminDeleteYear" data-rerender="true">'+options+'</select></label>'
    + '<p class="hint">'+esc(gakunendoLabel(y))+'の模試 '+count+'件と、その提出結果・途中保存データがすべて削除されます。</p>'
    + '<button class="btn btn-danger" data-action="bulkDeleteYear">この学年度のデータを一括削除</button>';
}

// ---- render: exam editor ----
export function renderExamEdit(){
  var exam = state.editingExam;
  var sectionsHtml = (exam.sections||[]).map(function(sec, si){ return renderSectionEditor(sec, si, exam.groups); }).join('') || '<p class="hint">まだ大問がありません。</p>';
  var groupsHtml = (exam.groups||[]).map(function(g, gi){ return renderGroupEditor(g, gi); }).join('');
  var cgHtml = (exam.conditionalGroups||[]).map(function(cg, ci){ return renderCondGroupEditor(cg, ci); }).join('');
  return ''
    + '<div class="topbar"><button class="btn-link" data-action="cancelEdit">← 戻る</button><h1>模試の編集</h1><div class="topbar-right"><button class="btn btn-primary" data-action="saveExam">保存</button>'+helpButton()+'</div></div>'
    + '<label>模試名<input data-field="editingExam.name" value="'+esc(exam.name)+'" placeholder="例: 第1回 全統マーク模試・国語"></label>'
    + renderSubjectField(exam)
    + '<label>試験時間（分・任意）<input type="number" min="1" step="1" inputmode="numeric" data-field="editingExam.timeLimitMin" value="'+(exam.timeLimitMin==null ? '' : esc(exam.timeLimitMin))+'" placeholder="例: 80"></label>'
    + '<p class="hint">入力すると、解答画面に「経過」と並んで「残り」が表示され、時間になると自動で採点されます（一時停止中はどちらも止まります）。空欄ならカウントアップのみです。</p>'
    + '<label>タグ（成績推移で絞り込みに使います）<input type="text" data-field="editingExam.tagsText" value="'+esc(exam.tagsText||'')+'" placeholder="例: 第2回, 国語, リスニング"></label>'
    + '<p class="hint">タグはカンマまたは読点で区切ります。生徒が提出した結果にもこのタグが引き継がれます。</p>'
    + '<p class="hint">学年度: '+esc(gakunendoLabel(exam.year))+'（作成日から自動判定・変更不可。管理画面の「データ管理」タブで学年度ごとまとめて削除できます）</p>'
    + '<label>問題URL（任意。入力すると解答画面に「問題」というリンクが表示されます）<input type="text" data-field="editingExam.problemUrl" value="'+esc(exam.problemUrl||'')+'" placeholder="例: https://example.com/mondai"></label>'
    + '<label>解説URL（任意。入力すると結果画面に「解説」というリンクが表示されます）<input type="text" data-field="editingExam.explanationUrl" value="'+esc(exam.explanationUrl||'')+'" placeholder="例: https://example.com/kaisetsu"></label>'
    
    + renderJsonImportBox(exam)
    + '<div class="pts-box" id="pointsSummary">'+renderPointsSummaryHtml(exam)+'</div>'
    + '<h2>大問</h2>'
    + renderWholeBulkBox(exam)
    + sectionsHtml
    + '<button class="btn btn-secondary" data-action="addSection">＋ 大問を追加</button>'
    + '<h2>完全解答グループ</h2>'
    + '<p class="hint">「完全解答」タイプの問題は、ここでグループIDごとに採点方法を設定してください。<br>'
    + '「順不同の組み合わせ」モードでは正解の組み合わせを登録します（並び順は問いません。例: 2,6 と登録すれば 6,2 と答えても正解、4,6,9 と登録すればその並び替えもすべて正解になります）。<br>'
    + '「全問正解でまとめて配点」モードでは、各問題は自分自身の正解を持ち（問題側の「正解」欄に入力）、グループ内の全問に正解した場合だけ、このグループの配点がまとめて加算されます（部分点なし。例: 問21〜24を同じグループIDにして配点4にすれば、4問すべて正解したときだけ4点）。</p>'
    + groupsHtml
    + '<button class="btn btn-secondary" data-action="addGroup">＋ グループを追加</button>'
    + '<h2>条件付き配点グループ</h2>'
    + '<p class="hint">各問の個別配点とは別に、条件を満たしたときだけ合計点・満点へ加算されるボーナス配点です（上の完全解答グループと同様、対象問題自体の採点には影響しません）。対象問題は「問題番号」の文字列一致で指定します。<br>'
    + '<b>AND条件</b>: 対象の問題ごとに許容する解答値を指定し、全問が許容値に入ったときだけ加点します。<br>'
    + '<b>トリガー分岐</b>: トリガー問題の解答値ごとに、判定する対象問題と許容値が切り替わります。トリガーの値に合う分岐がなければ加点なしです。</p>'
    + cgHtml
    + '<button class="btn btn-secondary" data-action="addCondGroup">＋ 条件付き配点グループを追加</button>'
    + '<div class="pts-bar" id="ptsBar">'+esc(renderPointsBarText(exam))+'</div>';
}

function renderSubjectField(exam){
  var cur = (exam.subject||'').trim();
  var opts = '<option value="" '+(cur===''?'selected':'')+'>選択してください</option>'
    + SUBJECTS.map(function(sj){ return '<option value="'+esc(sj)+'" '+(cur===sj?'selected':'')+'>'+esc(sj)+'</option>'; }).join('');
  if(cur && SUBJECTS.indexOf(cur)===-1) opts += '<option value="'+esc(cur)+'" selected>'+esc(cur)+'（旧形式・1〜0）</option>';
  return '<label>教科<select data-field="editingExam.subject" data-rerender="true">'+opts+'</select></label>'
    + '<p class="hint">この教科のマークシート: '+esc(sheetFor(cur).map(choiceLabel).join(' '))+'</p>';
}

function renderCondGroupEditor(cg, ci){
  var base = 'editingExam.conditionalGroups.'+ci;
  var isBranch = cg.mode==='branch';
  var body;
  if(!isBranch){
    var rows = (cg.andTargets||[]).map(function(t, ti){
      return '<div class="row"><input type="text" style="width:5em" placeholder="問題番号" data-field="'+base+'.andTargets.'+ti+'.no" value="'+esc(t.no)+'">'
        + '<input type="text" placeholder="許容値 例: 1,4" data-field="'+base+'.andTargets.'+ti+'.allowedText" value="'+esc(t.allowedText)+'">'
        + '<button class="btn-link danger" data-action="removeCondTarget" data-ci="'+ci+'" data-ti="'+ti+'">×</button></div>';
    }).join('');
    body = '<p class="hint">対象問題と、その問題で許容する解答値（カンマ区切り）を指定します。1問でも許容値の外、または未回答なら加点されません（未回答を含む場合は結果画面で「―」表示）。</p>'
      + '<div class="cg-sub">' + rows
      + '<button class="btn-link" data-action="addCondTarget" data-ci="'+ci+'">＋ 対象問題を追加</button></div>'
      + '<label class="check"><input type="checkbox" data-field="'+base+'.allowDuplicates" '+(cg.allowDuplicates?'checked':'')+'>同じ値の重複を許可する</label>'
      + '<p class="hint">オフの場合、許容値の集合が同じ問題どうし（例: 問21と問22がどちらも {1,4}）が同じ値を選ぶと不可になります。許容値が異なる問題（例: {4} の問23）とは重複しても構いません。</p>';
  } else {
    var brs = (cg.branches||[]).map(function(b, bi){
      return '<div class="cg-sub">'
        + '<div class="row"><input type="text" style="width:6em" placeholder="トリガー値" data-field="'+base+'.branches.'+bi+'.whenText" value="'+esc(b.whenText)+'">'
        + '<span class="hint">のとき</span>'
        + '<button class="btn-link danger" style="margin-left:auto" data-action="removeCondBranch" data-ci="'+ci+'" data-bi="'+bi+'">削除</button></div>'
        + '<label>対象問題番号（カンマ区切り 例: 29,30）<input type="text" data-field="'+base+'.branches.'+bi+'.targetsText" value="'+esc(b.targetsText)+'"></label>'
        + '<label>許容値（カンマ区切り 例: 1,3）<input type="text" data-field="'+base+'.branches.'+bi+'.allowedText" value="'+esc(b.allowedText)+'"></label>'
        + '</div>';
    }).join('');
    body = '<div class="row"><label style="flex:1;margin:0">トリガー問題番号<input type="text" data-field="'+base+'.triggerNo" value="'+esc(cg.triggerNo)+'" placeholder="例: 28"></label></div>'
      + '<label>判定方法<select data-field="'+base+'.matchMode" data-rerender="true">'
      + '<option value="multi" '+(cg.matchMode!=='complete'?'selected':'')+'>複数回答式（各問が許容値のいずれか・同じ値の重複不可）</option>'
      + '<option value="complete" '+(cg.matchMode==='complete'?'selected':'')+'>完全解答式（対象問題の解答が順不同で許容値と過不足なく一致）</option>'
      + '</select></label>'
      + '<p class="hint">'+(cg.matchMode==='complete'
          ? '許容値の個数は対象問題の数と同じにしてください（例: 対象2問・許容値 1,3 → 2問で1と3を1つずつ使えば正解）。'
          : '例: 対象2問・許容値 1,3 → 各問が1か3のどちらかで、2問が同じ値でなければ正解。対象1問・許容値1個なら「その問題の答え＝許容値」という意味になります。')+'</p>'
      + brs
      + '<button class="btn-link" data-action="addCondBranch" data-ci="'+ci+'">＋ 分岐を追加</button>';
  }
  return ''
    + '<div class="group-editor">'
    + '<div class="row"><input data-field="'+base+'.label" value="'+esc(cg.label||'')+'" placeholder="名称（任意。結果画面に表示）">'
    + '<input type="number" style="width:6em" data-field="'+base+'.points" value="'+(cg.points==null?'':cg.points)+'" placeholder="配点">'
    + '<button class="btn-link danger" data-action="removeCondGroup" data-ci="'+ci+'">削除</button></div>'
    + '<label>配点を計上する大問<select data-field="'+base+'.sectionId" data-rerender="true">'
    + '<option value="" '+(!cg.sectionId?'selected':'')+'>自動（最初の対象問題がある大問）</option>'
    + (state.editingExam.sections||[]).map(function(sec, si){
        return '<option value="'+esc(sec.id)+'" '+(cg.sectionId===sec.id?'selected':'')+'>'+esc((sec.title||'').trim() || ('第'+(si+1)+'問'))+'</option>';
      }).join('')
    + '</select></label>'
    + '<label>モード<select data-field="'+base+'.mode" data-rerender="true">'
    + '<option value="and" '+(!isBranch?'selected':'')+'>AND条件（分岐なし）</option>'
    + '<option value="branch" '+(isBranch?'selected':'')+'>トリガー問題による分岐</option>'
    + '</select></label>'
    + body
    + '</div>';
}

function renderWholeBulkBox(exam){
  return ''
    + '<div class="bulk-paste-whole">'
    + '<label>大問名もまとめて一括作成（「大問名・番号・解答・配点・選択肢数」の5列。表計算ソフトからのコピペでOK。選択肢数の列は空欄でも構いません（空欄は教科のマーク欄をすべて使用）。反映すると今登録されているすべての大問が置き換わります）'
    + '<textarea rows="6" data-field="editingExam.wholeBulkText" placeholder="第1問\t1\t1\t4\t4\n第1問\t2\t2\t4\t4\n第2問\t9\t2\t3\t5">'+esc(exam.wholeBulkText||'')+'</textarea>'
    + '</label>'
    + '<button class="btn btn-secondary" data-action="applyWholeBulk">大問ごとまとめて作成</button>'
    + '</div>';
}

function renderSectionEditor(sec, si, groups){
  var rows = (sec.questions||[]).map(function(q, qi){ return renderQuestionRow(si, q, qi, groups); }).join('');
  return ''
    + '<div class="section-editor">'
    + '<div class="row"><input data-field="editingExam.sections.'+si+'.title" value="'+esc(sec.title)+'" placeholder="大問タイトル 例: 第1問">'
    + '<button class="btn-link danger" data-action="removeSection" data-si="'+si+'">削除</button></div>'
    + '<p class="hint">複数回答にグループIDを設定すると、同じグループ内で同じ選択肢を2回正解として使うことはできなくなります（未設定ならこれまでどおり1問ずつ独立して採点します）。</p>'
    + '<div class="table-scroll"><table class="q-table"><thead><tr><th>番号</th><th>選択肢数（空欄=全部）</th><th>種別</th><th>正解/候補/グループID</th><th>配点</th><th></th></tr></thead>'
    + '<tbody>'+rows+'</tbody></table></div>'
    + '<button class="btn btn-secondary" data-action="addQuestion" data-si="'+si+'">＋ 問題を追加</button>'
    + '<div class="bulk-paste">'
    + '<label>解答をまとめて貼り付け（1行に「番号　解答　配点」。表計算ソフトからのコピペにも対応。反映するとこの大問の問題リスト全体が置き換わります）'
    + '<textarea rows="4" data-field="editingExam.sections.'+si+'.bulkText" placeholder="1\t1\t4\n2\t2\t4\n3\t4\t3">'+esc(sec.bulkText||'')+'</textarea>'
    + '</label>'
    + '<button class="btn btn-secondary" data-action="applyBulk" data-si="'+si+'">この大問に反映</button>'
    + '</div>'
    + '</div>';
}

function renderQuestionRow(si, q, qi, groups){
  var answerCell;
  var prefix = 'editingExam.sections.'+si+'.questions.'+qi;
  if(q.type==='multi'){
    answerCell = '<input type="text" placeholder="候補 例: 1,4" data-field="'+prefix+'.candidatesText" value="'+esc(q.candidatesText||'')+'">'
      + '<input type="text" style="margin-top:4px" placeholder="グループID(任意・重複防止)" data-field="'+prefix+'.groupId" value="'+esc(q.groupId||'')+'">';
  } else if(q.type==='complete'){
    var grp = (groups||[]).filter(function(g){ return g.groupId===q.groupId; })[0];
    var grpMode = grp && grp.mode==='individual' ? 'individual' : 'combo';
    answerCell = '<input type="text" placeholder="グループID" data-field="'+prefix+'.groupId" value="'+esc(q.groupId||'')+'">';
    if(grpMode==='individual'){
      answerCell += '<input type="text" style="margin-top:4px" placeholder="この問題自身の正解" data-field="'+prefix+'.answer" value="'+(q.answer==null?'':esc(q.answer))+'">';
    }
  } else {
    answerCell = '<input type="text" style="width:4.2em" placeholder="例: 3 a ー" data-field="'+prefix+'.answer" value="'+(q.answer==null?'':esc(q.answer))+'">';
  }
  return ''
    + '<tr>'
    + '<td><input type="text" style="width:3.2em" data-field="'+prefix+'.no" value="'+esc(q.no)+'"></td>'
    + '<td><input type="number" style="width:4.2em" placeholder="全部" data-field="'+prefix+'.choices" value="'+(q.choices==null?'':q.choices)+'"></td>'
    + '<td><select data-field="'+prefix+'.type" data-rerender="true">'
    + '<option value="normal" '+(q.type==='normal'?'selected':'')+'>通常</option>'
    + '<option value="multi" '+(q.type==='multi'?'selected':'')+'>複数回答</option>'
    + '<option value="complete" '+(q.type==='complete'?'selected':'')+'>完全解答</option>'
    + '</select></td>'
    + '<td>'+answerCell+'</td>'
    + '<td><input type="number" style="width:4.2em" data-field="'+prefix+'.points" value="'+q.points+'"></td>'
    + '<td><button class="btn-link danger" data-action="removeQuestion" data-si="'+si+'" data-qi="'+qi+'">×</button></td>'
    + '</tr>';
}

function renderGroupEditor(g, gi){
  var mode = g.mode==='individual' ? 'individual' : 'combo';
  var bodyHtml;
  if(mode==='individual'){
    bodyHtml = '<p class="hint">このグループIDを設定した各問題の「正解」欄に、その問題自身の正解番号を入力してください。グループ内の全問に正解した場合だけ、上の配点が加算されます（部分点なし）。</p>';
  } else {
    var combos = (g.combosText||[]).map(function(c, ci){
      return '<div class="row"><input type="text" data-field="editingExam.groups.'+gi+'.combosText.'+ci+'" value="'+esc(c)+'" placeholder="例: 1,4">'
        + '<button class="btn-link danger" data-action="removeCombo" data-gi="'+gi+'" data-ci="'+ci+'">×</button></div>';
    }).join('');
    bodyHtml = combos
      + '<button class="btn-link" data-action="addCombo" data-gi="'+gi+'">＋ 正解パターンを追加</button>';
  }
  return ''
    + '<div class="group-editor">'
    + '<div class="row"><input data-field="editingExam.groups.'+gi+'.groupId" value="'+esc(g.groupId)+'" placeholder="グループID">'
    + '<input type="number" style="width:6em" data-field="editingExam.groups.'+gi+'.points" value="'+g.points+'" placeholder="配点">'
    + '<button class="btn-link danger" data-action="removeGroup" data-gi="'+gi+'">削除</button></div>'
    + '<label>採点方法<select data-field="editingExam.groups.'+gi+'.mode" data-rerender="true">'
    + '<option value="combo" '+(mode==='combo'?'selected':'')+'>順不同の組み合わせが一致すれば正解</option>'
    + '<option value="individual" '+(mode==='individual'?'selected':'')+'>各問が個別の正解を持ち、全問正解でまとめて配点</option>'
    + '</select></label>'
    + bodyHtml
    + '</div>';
}

// 保存用の模試データを組み立てて検証する。戻り値: { exam } または { error }
export function buildFinalExam(src){
  if(!src.name || !src.name.trim()){ return { error:'模試名を入力してください' }; }
  if(!src.subject || !String(src.subject).trim()){ return { error:'教科を選択してください' }; }
  var limRaw = src.timeLimitMin;
  var timeLimitMin = null;
  if(limRaw!=='' && limRaw!=null){
    timeLimitMin = Number(limRaw);
    if(!isFinite(timeLimitMin) || timeLimitMin<=0 || Math.floor(timeLimitMin)!==timeLimitMin){ return { error:'試験時間は1以上の整数（分）で入力してください' }; }
  }
  var finalized = {
    id: src.id,
    name: src.name.trim(),
    subject: (src.subject||'').trim(),
    tags: (src.tagsText||'').split(/[,、]/).map(function(t){ return t.trim(); }).filter(function(t){ return t!==''; }),
    problemUrl: (src.problemUrl||'').trim(),
    explanationUrl: (src.explanationUrl||'').trim(),
    timeLimitMin: timeLimitMin,
    year: src.year,
    status: src.status||'draft',
    
    sections: (src.sections||[]).map(function(sec){
      return {
        id: sec.id,
        title: (sec.title||'').trim(),
        questions: (sec.questions||[]).map(function(q){
          var base = {
            id:q.id, no:(q.no==null?'':String(q.no)),
            choices: (q.choices===''||q.choices==null) ? null : Number(q.choices),
            type: q.type||'normal',
            points: Number(q.points)||0
          };
          if(base.type==='multi'){
            base.candidates = parseValueList(q.candidatesText);
            base.groupId = (q.groupId||'').trim();
          } else {
            base.answer = parseMark(q.answer);
            if(base.type==='complete'){ base.groupId = (q.groupId||'').trim(); }
          }
          return base;
        })
      };
    }),
    groups: (src.groups||[]).map(function(g){
      var mode = g.mode==='individual' ? 'individual' : 'combo';
      return {
        groupId: (g.groupId||'').trim(),
        points: Number(g.points)||0,
        mode: mode,
        combos: mode==='combo' ? (g.combosText||[]).map(function(t){
          return parseValueList(t);
        }).filter(function(arr){ return arr.length>0; }) : []
      };
    }).filter(function(g){ return g.groupId; })
  };
  // 条件付き配点グループ
  var allQs = [];
  finalized.sections.forEach(function(sec){ sec.questions.forEach(function(q){ allQs.push(q); }); });
  var cgError = null;
  function noExists(no){ return !!findQuestionByNo(allQs, no); }
  finalized.conditionalGroups = [];
  (src.conditionalGroups||[]).forEach(function(cg, idx){
    if(cgError) return;
    var name = '条件付き配点グループ'+(idx+1);
    var pts = Number(cg.points)||0;
    var out = { id: cg.id || uid('cg'), label: (cg.label||'').trim(), sectionId: cg.sectionId||'', mode: cg.mode==='branch' ? 'branch' : 'and', points: pts };
    if(out.mode==='and'){
      var targets = (cg.andTargets||[]).map(function(t){
        return { no: parseNoList(t.no)[0] || '', allowed: parseValueList(t.allowedText) };
      }).filter(function(t){ return t.no!=='' || t.allowed.length>0; });
      if(targets.length===0){ cgError = name+'：対象問題を入力してください'; return; }
      for(var i=0;i<targets.length;i++){
        if(targets[i].no===''){ cgError = name+'：問題番号が空の行があります'; return; }
        if(!noExists(targets[i].no)){ cgError = name+'：問'+targets[i].no+' という問題が見つかりません'; return; }
        if(targets[i].allowed.length===0){ cgError = name+'：問'+targets[i].no+' の許容値を入力してください'; return; }
      }
      out.targets = targets;
      out.allowDuplicates = !!cg.allowDuplicates;
    } else {
      var trig = parseNoList(cg.triggerNo)[0] || '';
      if(trig===''){ cgError = name+'：トリガー問題番号を入力してください'; return; }
      if(!noExists(trig)){ cgError = name+'：トリガー問題 問'+trig+' が見つかりません'; return; }
      out.triggerNo = trig;
      out.matchMode = cg.matchMode==='complete' ? 'complete' : 'multi';
      var seenWhen = {};
      var branches = [];
      for(var bi=0; bi<(cg.branches||[]).length; bi++){
        var b = cg.branches[bi];
        var whenArr = parseValueList(b.whenText);
        var tg = parseNoList(b.targetsText);
        var al = parseValueList(b.allowedText);
        if(whenArr.length===0 && tg.length===0 && al.length===0) continue;
        if(whenArr.length!==1){ cgError = name+'：分岐'+(bi+1)+' のトリガー値は数字1つで入力してください'; return; }
        if(tg.length===0){ cgError = name+'：分岐'+(bi+1)+' の対象問題を入力してください'; return; }
        for(var k=0;k<tg.length;k++){
          if(!noExists(tg[k])){ cgError = name+'：分岐'+(bi+1)+' の問'+tg[k]+' が見つかりません'; return; }
        }
        if(al.length===0){ cgError = name+'：分岐'+(bi+1)+' の許容値を入力してください'; return; }
        if(out.matchMode==='complete' && al.length!==tg.length){ cgError = name+'：分岐'+(bi+1)+' は完全解答式のため、許容値の個数を対象問題の数（'+tg.length+'）に揃えてください'; return; }
        if(seenWhen[whenArr[0]]){ cgError = name+'：トリガー値 '+whenArr[0]+' の分岐が重複しています'; return; }
        seenWhen[whenArr[0]] = true;
        branches.push({ when: whenArr[0], targets: tg, allowed: al });
      }
      if(branches.length===0){ cgError = name+'：分岐を1つ以上入力してください'; return; }
      out.branches = branches;
    }
    finalized.conditionalGroups.push(out);
  });
  if(cgError){ return { error:cgError }; }
  return { exam:finalized };
}
