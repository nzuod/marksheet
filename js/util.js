export var LS = { USER:'msct_user_v1' }; // 「今どのキーでログイン中か」だけを端末に記憶する（データ本体はFirestore）

// 管理者用の固定メールアドレス。Firebaseコンソールの Authentication でこのメールアドレスの
// ユーザーを1人作成し、そのときのパスワードが「共有の管理者キー」になる（複数人で共同管理できる）。
// 元のアプリのように文字列そのものをソースに書かないので、キーはソースを見ても分からない。
export var ADMIN_EMAIL = 'admin@marksheet.local';

var COLORS = ['あおくて','みどりいろで','あかくて'];

var ADJECTIVES = ['ちいさい','まぶしい','しずかな','かわいい','するどい','かたい','あぶない','ぶきような','とうめいな','いけてる','えらい','まじめな'];

var ANIMALS = ['ぞう','きりん','ぱんだ','さい','いたち','ぺんぎん','ごりら','いるか','ふくろう','くらげ','きつつき','はむすたー'];

// 有効な生徒用ログインキー（色3種 × 形容詞12種 × 動物12種 = 144*3通り）を全列挙しておき、
// それ以外の文字列ではログインできないようにする。
export var VALID_STUDENT_KEYS = new Set();

for(var _c=0;_c<COLORS.length;_c++){
  for(var _a=0;_a<ADJECTIVES.length;_a++){
    for(var _n=0;_n<ANIMALS.length;_n++){
      VALID_STUDENT_KEYS.add(COLORS[_c]+ADJECTIVES[_a]+ANIMALS[_n]);
    }
  }
}

export function loadJSON(key, fallback){
  try{ var raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : fallback; }
  catch(e){ return fallback; }
}

export function saveJSON(key, val){
  try{ localStorage.setItem(key, JSON.stringify(val)); return true; }
  catch(e){ return false; }
}

export function uid(prefix){ return (prefix||'id')+'_'+Date.now().toString(36)+'_'+Math.random().toString(36).slice(2,8); }

export function esc(s){
  return String(s==null?'':s).replace(/[&<>"']/g, function(c){
    return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];
  });
}

export function formatDate(ts){
  var d = new Date(ts);
  function p(n){ return String(n).padStart(2,'0'); }
  return d.getFullYear()+'/'+p(d.getMonth()+1)+'/'+p(d.getDate())+' '+p(d.getHours())+':'+p(d.getMinutes());
}

// ミリ秒を HH:MM:SS に整形する（解答タイマー・ラップ表示用）
export function formatDuration(ms){
  var totalSec = Math.max(0, Math.floor((ms||0)/1000));
  var h = Math.floor(totalSec/3600), m = Math.floor((totalSec%3600)/60), s = totalSec%60;
  function p(n){ return String(n).padStart(2,'0'); }
  return p(h)+':'+p(m)+':'+p(s);
}

export function shortDate(ts){
  var d = new Date(ts);
  return (d.getMonth()+1)+'/'+d.getDate();
}

// ---- 教科ごとのマークシート ----
// マークの内部値: 0〜9 は数字そのまま、a〜f は 10〜15、「ー」（マイナス）は -1。
export var SUBJECTS = ['英語','国語','社会','数学','理科','情報'];

var SHEETS = {
  '数学':   [-1,0,1,2,3,4,5,6,7,8,9],
  '英語':   [1,2,3,4,5,6,7,8,9],
  '国語':   [1,2,3,4,5,6,7,8,9],
  '社会':   [1,2,3,4,5,6,7,8,9],
  '英国社': [1,2,3,4,5,6,7,8,9], // 旧形式の模試用
  '理科':   [1,2,3,4,5,6,7,8,9,0,10,11],
  '情報':   [0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15]
};

var SHEET_DEFAULT = [1,2,3,4,5,6,7,8,9,0]; // 教科未設定・旧形式の模試用

export function sheetFor(subject){
  var key = String(subject==null?'':subject).trim();
  return Object.prototype.hasOwnProperty.call(SHEETS, key) ? SHEETS[key] : SHEET_DEFAULT;
}

export function choiceLabel(v){
  if(v==null || v==='') return '';
  v = Number(v);
  if(v===-1) return 'ー';
  if(v>=10) return String.fromCharCode(87+v);
  return String(v);
}

// 入力された1文字（全角可）をマークの内部値にする。読み取れなければ null
export function parseMark(t){
  var s = String(t==null?'':t).replace(/[０-９Ａ-Ｚａ-ｚ]/g, function(c){ return String.fromCharCode(c.charCodeAt(0)-0xFEE0); }).trim().toLowerCase();
  if(/^[\-−‐ーｰ―－]$/.test(s)) return -1;
  if(/^[0-9]$/.test(s)) return Number(s);
  if(s==='10') return 0; // 旧形式（10番目＝0）の入力
  if(/^[a-f]$/.test(s)) return s.charCodeAt(0)-87;
  return null;
}

// 学年度は2月始まり〜翌年1月終わり（例: 2026年度＝2026年2月〜2027年1月）。1月中は前年の学年度として扱う。
export function gakunendoYear(d){
  d = d || new Date();
  var m = d.getMonth()+1;
  return m===1 ? (d.getFullYear()-1) : d.getFullYear();
}

export function gakunendoLabel(y){
  return y+'年度（'+y+'年2月～'+(Number(y)+1)+'年1月）';
}

export function generateKeyFromNumber(numStr){
  var digits = (numStr||'').replace(/[^0-9]/g,'');
  if(digits.length < 3) return null;
  var first2 = parseInt(digits.slice(0,2),10);
  var rest = parseInt(digits.slice(2),10) || 0;
  var colorIdx = first2 % 3;
  var val = rest % 144;
  var adjIdx = Math.floor(val/12);
  var aniIdx = val % 12;
  return {
    text: COLORS[colorIdx]+ADJECTIVES[adjIdx]+ANIMALS[aniIdx],
    colorIdx: colorIdx, color: COLORS[colorIdx], adjective: ADJECTIVES[adjIdx], animal: ANIMALS[aniIdx]
  };
}
